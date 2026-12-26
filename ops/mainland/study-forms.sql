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
     and not exists(select 1 from public.study_generated g where g.owner_id=p_owner and g.word=e.word and g.created_at>now()-interval '7 days')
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
   from public.study_form_items where owner_id=p_owner and selected is not null group by 1,2
 )
 select jsonb_build_object('today',public.study_learning_day_v7(now()),'nextDayAt',public.study_day_start_v7(public.study_learning_day_v7(now())+1),'days',(select coalesce(jsonb_agg(scores),'[]') from scores),
  'ready', (select jsonb_build_object('ai',count(created_at),'total',count(*)) from public.study_ready(p_owner)),
  'legacy',(select count(*) from public.study_checks where owner_id=p_owner))
$$;
revoke all on function public.study_form_report(uuid),public.study_form_draw(uuid,text),public.study_form_answer(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.study_form_report(uuid),public.study_form_draw(uuid,text),public.study_form_answer(uuid,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
