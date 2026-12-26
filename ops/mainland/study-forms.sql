\set ON_ERROR_STOP on
begin;
create table if not exists public.study_form_pool(
 owner_id uuid not null, word text not null, difficulty numeric not null, primary key(owner_id,word));
create table if not exists public.study_prior_targets(owner_id uuid not null,word text not null,primary key(owner_id,word));
alter table public.study_prior_targets enable row level security;
revoke all on public.study_prior_targets from public,anon,authenticated;
grant select on public.study_prior_targets to service_role;
-- Prior versions stored sentence fingerprints, not the tested lemma.
insert into public.study_prior_targets(owner_id,word)
select distinct u.user_id,lower(trim(u.payload->'dictionaryResult'->>'lemma'))
from public.user_data_objects u
cross join lateral jsonb_array_elements(u.payload->'dictionaryResult'->'senses') sense
cross join lateral jsonb_array_elements(case when jsonb_typeof(sense->'additionalExamples')='array' then sense->'additionalExamples' else '[]'::jsonb end) e
join public.study_checks prev on prev.owner_id=u.user_id and prev.kind='context'
 and prev.question=encode(sha256(convert_to(lower(trim(e->>'exampleEnglish')),'UTF8')),'hex')
where u.kind='vocabulary' and u.deleted_at is null and u.payload->'dictionaryResult'->>'lemma' is not null
on conflict do nothing;
create table if not exists public.study_form_items(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null,
 kind text not null check (kind in ('fixed','context')), day date not null, slot integer not null,
 word text not null, tier int, pos text, sentence text, answer text not null, choices text[] not null,
 selected text, answered_at timestamptz,
 unique(owner_id,kind,day,slot),unique(owner_id,sentence),
 check(array_length(choices,1)=4 and answer=any(choices) and (selected is null or selected=any(choices))));
create table if not exists public.study_passages(
 word text primary key,sentence text unique not null,answer text not null, distractors text[] not null,
 check(cardinality(regexp_split_to_array(trim(sentence),'\s+')) between 24 and 45 and cardinality(distractors)=3));
alter table public.study_form_pool enable row level security;
alter table public.study_form_items enable row level security;
alter table public.study_passages enable row level security;
revoke all on public.study_form_pool,public.study_form_items,public.study_passages from public,anon,authenticated;
grant select,insert on public.study_form_pool,public.study_form_items to service_role;
grant update(selected,answered_at) on public.study_form_items to service_role;
grant select on public.study_passages to service_role;

-- Reuse a lemma only after a cooldown. Sentences stay unique for life.
alter table public.study_form_items drop constraint if exists study_form_items_owner_id_word_key;
create unique index if not exists study_word_day on public.study_form_items(owner_id,word,day);
create table if not exists public.study_generated(
 owner_id uuid not null,word text not null,sentence text not null,answer text not null,
 distractors text[] not null,created_at timestamptz not null default now(),
 primary key(owner_id,sentence),
 check(word~'^[a-z]+$' and cardinality(distractors)=3 and
 cardinality(regexp_split_to_array(trim(sentence),'\s+')) between 32 and 45));
create unique index if not exists study_generated_normalized on public.study_generated(owner_id,lower(regexp_replace(sentence,'[^a-zA-Z]','','g')));
create table if not exists public.study_generation_budget(
 owner_id uuid not null, day date not null, batches int not null,primary key(owner_id,day));
alter table public.study_generated enable row level security;
alter table public.study_generation_budget enable row level security;
revoke all on public.study_generated,public.study_generation_budget from public,anon,authenticated;
grant select on public.study_generated to service_role;

create or replace function public.study_recent_words(p_owner uuid)
returns table(word text,reviewed timestamptz) language sql stable security invoker set search_path=pg_catalog,public as $$
 select lower(trim(u.payload->'dictionaryResult'->>'lemma')),max((c.memory->>'last_review')::timestamptz)
 from public.study_cards c join public.user_data_objects u on u.user_id=c.user_id and u.object_key=c.entry_id
 where c.user_id=p_owner and not c.suspended and (c.memory->>'reps')::int>0 and u.kind='vocabulary' and u.deleted_at is null
 and u.payload->'dictionaryResult'->>'direction'='en_to_cn' and coalesce(u.payload->>'entryKind','')<>'sentence'
 and lower(trim(u.payload->'dictionaryResult'->>'lemma'))~'^[a-z]{2,30}$'
 group by 1
$$;

create or replace function public.study_ready(p_owner uuid)
returns table(word text,sentence text,answer text,distractors text[],created_at timestamptz)
language sql stable security invoker set search_path=pg_catalog,public as $$
 with bank as (
  select g.word,g.sentence,g.answer,g.distractors,g.created_at from public.study_generated g where owner_id=p_owner
  union all select p.*,null::timestamptz from public.study_passages p
 ), unused as (
  select b.* from bank b join public.study_recent_words(p_owner) l using(word)
  where not exists(select 1 from public.study_form_items f where f.owner_id=p_owner and f.sentence=b.sentence)
  and not exists(select 1 from public.study_form_items f where f.owner_id=p_owner and f.word=b.word and greatest(f.day,public.study_learning_day_v7(f.answered_at)) >
      public.study_learning_day_v7(now())-30)
  and not exists(select 1 from public.study_prior_targets t where t.owner_id=p_owner and t.word=b.word)
 )
 select distinct on (b.word) b.* from unused b where not exists(
  select 1 from public.user_data_objects u where u.user_id=p_owner and u.kind='vocabulary' and u.deleted_at is null
  and lower(trim(u.payload->'dictionaryResult'->>'lemma'))=b.word and position(lower(b.sentence) in lower(u.payload::text))>0)
 order by b.word,b.created_at desc nulls last
$$;
revoke all on function public.study_recent_words(uuid),public.study_ready(uuid) from public,anon,authenticated;
grant execute on function public.study_recent_words(uuid),public.study_ready(uuid) to service_role;

create table if not exists public.study_readings(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null,word text not null,
 sentence text not null, prompt text not null, meaning text not null,
 translation text not null, reasoning text not null,
 created_at timestamptz not null default now(), opened_at timestamptz, revealed_at timestamptz,
 assisted boolean not null default false, grade int check(grade between 1 and 4), graded_at timestamptz,
 check(word~'^[a-z]+$' and cardinality(regexp_split_to_array(trim(sentence),'\s+')) between 36 and 45),
 check((grade is null)=(graded_at is null) and (grade is null or revealed_at is not null)));
create unique index if not exists study_reading_sentence on public.study_readings(owner_id,lower(regexp_replace(sentence,'[^a-zA-Z]','','g')));
create unique index if not exists study_reading_pending on public.study_readings(owner_id) where opened_at is not null and grade is null;
create unique index if not exists study_reading_word on public.study_readings(owner_id,word) where grade is null;
alter table public.study_readings enable row level security;
revoke all on public.study_readings from public,anon,authenticated;
grant select,update(opened_at,revealed_at,assisted,grade,graded_at) on public.study_readings to service_role;
create or replace function public.study_read_available(p_owner uuid)
returns table(id uuid,created_at timestamptz)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select r.id,r.created_at from public.study_readings r join public.study_recent_words(p_owner) l using(word)
 where r.owner_id=p_owner and r.opened_at is null
 and not exists(select 1 from public.study_form_items f where f.owner_id=p_owner and
 (f.sentence=r.sentence or (f.word=r.word and greatest(f.day,public.study_learning_day_v7(f.answered_at))>public.study_learning_day_v7(now())-30)))
 and not exists(select 1 from public.study_readings prev where prev.owner_id=p_owner and prev.word=r.word
 and public.study_learning_day_v7(prev.graded_at)>public.study_learning_day_v7(now())-30)
 and not exists(select 1 from public.user_data_objects u where u.user_id=p_owner and u.kind='vocabulary'
 and u.deleted_at is null and lower(trim(u.payload->'dictionaryResult'->>'lemma'))=r.word
 and position(lower(r.sentence) in lower(u.payload::text))>0)
$$;

-- An extra recall, never an FSRS event. Do not touch existing cards or daily plans.
create table if not exists public.study_rechecks(
 owner_id uuid not null,source_id uuid primary key,word text not null,meaning text not null,
 added_at timestamptz not null default now(),reviewed_at timestamptz,remembered boolean);
alter table public.study_rechecks enable row level security;
revoke all on public.study_rechecks from public,anon,authenticated;
grant select,insert,update(reviewed_at,remembered) on public.study_rechecks to service_role;

create or replace function public.study_recheck_next(p_owner uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 with d as (select public.study_learning_day_v7(now()) today)
 select jsonb_build_object('id',q.source_id,'word',q.word,'meaning',q.meaning)
 from public.study_rechecks q cross join d
 where q.owner_id=p_owner and q.reviewed_at is null and q.added_at between now()-interval '7 days' and now()-interval '12 hours'
 and public.study_learning_day_v7(q.added_at)<today
 and (select count(*) from public.study_rechecks z where z.owner_id=p_owner and public.study_learning_day_v7(z.reviewed_at)=today)<3
 and exists(select 1 from public.study_recent_words(p_owner) w where w.word=q.word and w.reviewed<q.added_at)
 and not exists(
  select 1 from public.study_cards c join public.user_data_objects u on c.user_id=u.user_id and u.object_key=c.entry_id
  where c.user_id=p_owner and not c.suspended and u.deleted_at is null and lower(trim(u.payload->'dictionaryResult'->>'lemma'))=q.word
    and (c.memory->>'due')::timestamptz<public.study_day_start_v7(today+1))
 order by q.added_at,q.source_id limit 1
$$;
create or replace function public.study_form_recheck(p_owner uuid,p_id uuid,p_known boolean)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if not public.personal_todo_owner_active(p_owner) then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,172));
 update public.study_rechecks set remembered=p_known,reviewed_at=now()
 where owner_id=p_owner and source_id=p_id and reviewed_at is null and p_id::text=public.study_recheck_next(p_owner)->>'id';
 return found;
end $$;
revoke all on function public.study_recheck_next(uuid),public.study_form_recheck(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.study_recheck_next(uuid),public.study_form_recheck(uuid,uuid,boolean) to service_role;

drop function if exists public.study_form_read(uuid,text,uuid,int,boolean);
create or replace function public.study_form_read(p_owner uuid,p_action text,p_id uuid default null,p_grade int default null,p_help boolean default false,p_forgot boolean default false)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare r public.study_readings%rowtype;
begin
 if not public.personal_todo_owner_active(p_owner) then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,172));
 if p_action='draw' then
  select * into r from public.study_readings where owner_id=p_owner and opened_at is not null and grade is null;
  if r.id is null then
   update public.study_readings set opened_at=now() where owner_id=p_owner and id=(
    select a.id from public.study_read_available(p_owner) a order by a.created_at desc,random() limit 1)
   returning * into r;
  end if;
  if r.id is null then return jsonb_build_object('empty',true);end if;
 elsif p_action='help' then
  update public.study_readings set assisted=true where owner_id=p_owner and id=p_id and opened_at is not null
    and grade is null and revealed_at is null returning * into r;
 elsif p_action='reveal' then
  update public.study_readings set revealed_at=coalesce(revealed_at,now()),assisted=assisted or p_help
    where owner_id=p_owner and id=p_id and opened_at is not null and grade is null returning * into r;
 elsif p_action='grade' and p_grade between 1 and 4 then
  update public.study_readings set grade=p_grade,graded_at=now(),assisted=assisted or p_help
    where owner_id=p_owner and id=p_id and grade is null and revealed_at is not null returning * into r;
  if r.id is not null and p_forgot then
   insert into public.study_rechecks(owner_id,source_id,word,meaning) values(p_owner,r.id,r.word,r.meaning) on conflict do nothing;
  end if;
  if r.id is null then
   select * into r from public.study_readings where owner_id=p_owner and id=p_id and grade=p_grade;
  end if;
 end if;
 if r.id is null then return null;end if;
 return jsonb_build_object('question',r.id,'kind','context','sentence',r.sentence,'word',r.word,
 'prompt',r.prompt,'assisted',r.assisted,'grade',r.grade,'choices','[]'::jsonb,'slot',1)
 ||case when r.revealed_at is null then '{}'::jsonb else
 jsonb_build_object('reference',jsonb_build_object('translation',r.translation,'meaning',r.meaning,'reasoning',r.reasoning)) end;
end $$;
revoke all on function public.study_read_available(uuid),public.study_form_read(uuid,text,uuid,int,boolean,boolean) from public,anon,authenticated;
grant execute on function public.study_read_available(uuid),public.study_form_read(uuid,text,uuid,int,boolean,boolean) to service_role;

-- A single canonical lemma per owner. Keep its difficulty at admission even
-- when later FSRS reviews change the card. Recheck eligibility at draw time.
create or replace function public.study_form_draw(p_owner uuid,p_kind text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 d date:=public.study_learning_day_v7(now());
 item public.study_form_items%rowtype;
 n integer;
begin
 if p_kind not in ('context','fixed') or not public.personal_todo_owner_active(p_owner) then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,172));
 select * into item from public.study_form_items
 where owner_id=p_owner and kind=p_kind and (day=d or kind='context') and selected is null order by day,slot limit 1;
 if item.id is null then
  select count(*) into n from public.study_form_items where owner_id=p_owner and kind=p_kind and day=d;
  if p_kind='fixed' and n>=8 then return jsonb_build_object('done',true);end if;
  if p_kind='context' then
   insert into public.study_form_items(owner_id,kind,day,slot,word,sentence,answer,choices)
   select p_owner,'context',d,n+1,p.word,p.sentence,p.answer,
    array(select v from unnest(array_prepend(p.answer,p.distractors)) v order by random())
   from public.study_ready(p_owner) p
   order by p.created_at desc nulls last,random() limit 1 returning * into item;
  else
   insert into public.study_form_pool(owner_id,word,difficulty)
   select p_owner,lower(trim(u.payload->'dictionaryResult'->>'lemma')),avg((c.memory->>'difficulty')::numeric)
    from public.study_cards c join public.user_data_objects u on u.user_id=c.user_id and u.object_key=c.entry_id
    where c.user_id=p_owner and not c.suspended and (c.memory->>'reps')::int>0 and u.kind='vocabulary' and u.deleted_at is null
     and u.payload->'dictionaryResult'->>'direction'='en_to_cn' and (c.memory->>'difficulty')::numeric between 1 and 10
     and lower(trim(u.payload->'dictionaryResult'->>'lemma'))~'^[a-z]+$'
    group by 2 on conflict do nothing;
   with candidates as materialized (
    select lower(trim(u.payload->'dictionaryResult'->>'lemma')) word,c.id,u.payload->'dictionaryResult'->'senses' senses
    from public.study_cards c join public.user_data_objects u on u.user_id=c.user_id and u.object_key=c.entry_id
    where c.user_id=p_owner and not c.suspended and (c.memory->>'reps')::int>0 and u.kind='vocabulary' and u.deleted_at is null
     and (c.memory->>'last_review')::timestamptz<=now()-interval '24 hours'
     and u.payload->'dictionaryResult'->>'direction'='en_to_cn' and coalesce(u.payload->>'entryKind','')<>'sentence'
   ), eligible as materialized (
    select distinct on (c.word) c.word,s->>'meaning' meaning,s->>'partOfSpeech' pos,
     case when p.difficulty<6 then 1 when p.difficulty<9 then 2 else 3 end tier,c.senses
    from candidates c join public.study_form_pool p on p.owner_id=p_owner and p.word=c.word
    cross join lateral jsonb_array_elements(c.senses) with ordinality f(s,ord)
    where s->>'partOfSpeech' in ('noun','verb','adjective') and length(s->>'meaning') between 2 and 22
     and c.word not in ('reluctant','distinguish','subtle','retain','constraint','ambiguous','anticipate','consequence')
     and c.word not in (select t.word from public.study_prior_targets t where t.owner_id=p_owner)
    order by c.word,c.id,ord
   ), ranked as (
    select e.*,row_number() over(partition by tier,pos order by h.last_day nulls first,random()) r
    from eligible e left join (
     select word,max(greatest(day,public.study_learning_day_v7(answered_at))) last_day
     from public.study_form_items where owner_id=p_owner group by word
    ) h using(word)
    where (h.last_day is null or h.last_day<=d-21)
     and not exists(select 1 from public.study_form_items i where i.owner_id=p_owner and i.kind='context' and i.selected is null and i.word=e.word)
     and not exists(select 1 from public.study_readings g where g.owner_id=p_owner and g.word=e.word
       and (public.study_learning_day_v7(g.graded_at)>d-21 or (g.grade is null and (g.opened_at is not null or g.created_at>now()-interval '7 days'))))
   ), targets as materialized (
    select ranked.*,coalesce(previous.choices,array[]::text[]) previous_choices from ranked
    left join lateral (
      select i.choices from public.study_form_items i
      where i.owner_id=p_owner and i.word=ranked.word and i.kind='fixed' order by i.day desc limit 1
    ) previous on true
    where (tier,pos,r) in ((1,'noun',1),(1,'adjective',1),(2,'noun',1),(2,'verb',1),(2,'adjective',1),(3,'noun',1),(3,'noun',2),(3,'verb',1))
   ), built as materialized (
    select t.*,array(select a.meaning from (
      select distinct e.meaning from eligible e where e.pos=t.pos and e.tier=t.tier
      and e.word not in (select word from targets)
      and not (e.meaning=any(t.previous_choices))
      and not exists(select 1 from jsonb_array_elements(t.senses) sense where
        position(e.meaning in (sense->>'meaning'))>0 or position((sense->>'meaning') in e.meaning)>0)
     ) a order by (length(a.meaning)/6=length(t.meaning)/6) desc,random() limit 3) wrong from targets t
   ), ready as (
    select *,row_number() over(order by random()) slot,count(*) over() cnt from built where cardinality(wrong)=3
   )
   insert into public.study_form_items(owner_id,kind,day,slot,word,tier,pos,answer,choices)
   select p_owner,'fixed',d,r.slot,r.word,r.tier,r.pos,r.meaning,
     array(select val from unnest(array_prepend(r.meaning,r.wrong)) val order by random())
    from ready r where cnt=8;
   select * into item from public.study_form_items where owner_id=p_owner and kind='fixed' and day=d and slot=1;
  end if;
 end if;
 if item.id is null then return jsonb_build_object('empty',true);end if;
 return jsonb_build_object('question',item.id,'word',item.word,'sentence',item.sentence,'kind',item.kind,'choices',item.choices,'slot',item.slot,'pos',item.pos);
end $$;

create or replace function public.study_form_answer(p_owner uuid,p_id uuid,p_choice text)
returns text language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result text;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,172));
 update public.study_form_items set selected=p_choice,answered_at=now()
 where owner_id=p_owner and id=p_id and selected is null and p_choice=any(choices)
  and (kind='context' or day=public.study_learning_day_v7(now()))
 returning answer into result;
 if result is not null and result<>p_choice then
  insert into public.study_rechecks(owner_id,source_id,word,meaning)
   select p_owner,id,word,answer from public.study_form_items where owner_id=p_owner and id=p_id and kind='fixed' on conflict do nothing;
 end if;
 if result is null then
  select answer into result from public.study_form_items where id=p_id and owner_id=p_owner and selected=p_choice;
 end if;
 return result;
end $$;

create or replace function public.study_form_report(p_owner uuid)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 with scores as (
  select day,kind,total,hits from public.study_accuracy(p_owner) where kind in ('daily','delay')
  union all
  select public.study_learning_day_v7(answered_at),kind,count(*),count(*)filter(where selected=answer)
   from public.study_form_items where owner_id=p_owner and selected is not null and kind='fixed' group by 1,2
  union all
  select public.study_learning_day_v7(graded_at),'context',count(*),count(*)filter(where grade>=3)
   from public.study_readings where owner_id=p_owner and grade is not null and not assisted group by 1
 ), levels as (
  select public.study_learning_day_v7(graded_at) as day,assisted,grade,count(*) n from public.study_readings
   where owner_id=p_owner and grade is not null group by 1,2,3
 )
 select jsonb_build_object('today',public.study_learning_day_v7(now()),'nextDayAt',public.study_day_start_v7(public.study_learning_day_v7(now())+1),'days',(select coalesce(jsonb_agg(scores),'[]') from scores),
  'recheck',public.study_recheck_next(p_owner),
  'levels',(select coalesce(jsonb_agg(levels),'[]') from levels),
  'ready', (select jsonb_build_object('ai',count(*),'total',count(*)) from public.study_read_available(p_owner)),
  'legacy',(select count(*) from public.study_checks where owner_id=p_owner)+(select count(*) from public.study_form_items where owner_id=p_owner and kind='context' and selected is not null))
$$;
revoke all on function public.study_form_report(uuid),public.study_form_draw(uuid,text),public.study_form_answer(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.study_form_report(uuid),public.study_form_draw(uuid,text),public.study_form_answer(uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
