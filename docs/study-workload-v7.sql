begin;
create or replace function public.study_learning_day_v7(t timestamptz) returns date
language sql immutable strict set search_path=pg_catalog as $$
 select ((t at time zone 'Asia/Shanghai') - case when t>=timestamptz '2026-12-07 00:00:00+08' then interval '1 hour' else interval '0' end)::date
$$;
create or replace function public.study_day_start_v7(d date) returns timestamptz
language sql immutable strict set search_path=pg_catalog as $$
 select (d::timestamp + case when d>=date '2026-12-07' then interval '1 hour' else interval '0' end) at time zone 'Asia/Shanghai'
$$;
alter table public.study_policy add column if not exists workload_since date not null default (study_learning_day_v7(now()));
alter table public.study_days add column if not exists workload jsonb;
alter table public.study_days add column if not exists opened boolean not null default false;
alter table public.study_days add column if not exists checkin_protected boolean not null default false;

create or replace function public.study_start_day_workload_v7(p_user uuid,p_ids jsonb,p_settings jsonb,p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  d date := study_learning_day_v7(p_at);
  day_start timestamptz := study_day_start_v7(d);
  day_end timestamptz := study_day_start_v7((d+1));
  plan study_days%rowtype;
  introduced jsonb; reviewed jsonb; continued jsonb; initial_steps jsonb;
  ids jsonb; candidates jsonb; allowance int; remaining int;
  due_count int; overdue boolean; natural_mode boolean; locked boolean; goal int; fresh_left int;
  admitted jsonb; workload_now jsonb; stored jsonb;
  include_anki boolean := coalesce((p_settings->>'includeAnki')::boolean,false);
begin
  perform pg_advisory_xact_lock(hashtextextended('study:'||p_user,0));
  if jsonb_typeof(p_ids)<>'array' or jsonb_array_length(p_ids)>50000 then raise exception 'invalid study plan';end if;
  select * into plan from study_days where user_id=p_user and day=d for update;
  if d=study_learning_day_v7(now()) then
    select settings into stored from study_settings where user_id=p_user;
    if stored->>'workloadVersion'='1' then p_settings:=p_settings||stored; end if;
  elsif plan.workload is not null then p_settings:=plan.settings;
  end if;
  include_anki:=coalesce((p_settings->>'includeAnki')::boolean,false);
  allowance:=greatest(30,least(300,coalesce((p_settings->>'reviewsPerDay')::int,80)))+
    case when p_settings->>'reviewExtraDay'=d::text then greatest(0,least(300,coalesce((p_settings->>'reviewExtraCount')::int,0))) else 0 end;

  select
    coalesce(jsonb_agg(distinct card_id order by card_id) filter (where (previous->>'state')::int=0),'[]'),
    coalesce(jsonb_agg(distinct card_id order by card_id) filter (where (previous->>'state')::int=2),'[]'),
    coalesce(jsonb_agg(distinct card_id order by card_id) filter (where (previous->>'state')::int in (1,3)),'[]'),
    coalesce(jsonb_agg(distinct card_id order by card_id) filter (where (previous->>'state')::int=1),'[]')
  into introduced, reviewed, continued, initial_steps from study_reviews
  where user_id=p_user and reviewed_at>=day_start and reviewed_at<day_end;

  select coalesce(jsonb_agg(id order by id),'[]') into reviewed
  from jsonb_array_elements_text(reviewed) x(id) where not introduced ? id;
  -- Count each distinct due old word once, including words already answered today.
  with due_words as (
    select c.id,(c.memory->>'due')::timestamptz due from study_cards c
    where c.user_id=p_user and not c.suspended and (not c.anki_pending or include_anki)
      and c.memory->>'state'='2' and (c.memory->>'due')::timestamptz<day_end
      and not introduced ? c.id and not continued ? c.id
    union all
    select r.card_id,(r.previous->>'due')::timestamptz from study_reviews r
    where r.user_id=p_user and r.reviewed_at>=day_start and r.reviewed_at<day_end and r.previous->>'state'='2' and not introduced ? r.card_id
  ) select count(distinct id),coalesce(bool_or(due<day_start),false) into due_count,overdue from due_words;
  due_count:=greatest(due_count,coalesce((plan.workload->>'due')::int,0));
  overdue:=overdue or coalesce((plan.workload->>'hadOverdue')::boolean,false);
  natural_mode:=coalesce((plan.workload->>'natural')::boolean,false) or
    exists(select 1 from study_days where user_id=p_user and day<d and workload->>'natural'='true')
    or (not overdue and due_count<coalesce((p_settings->>'naturalBelow')::int,50));
  locked:=not natural_mode or due_count>=greatest(50,coalesce((p_settings->>'blockNewAt')::int,60));
  goal:=case when plan.checkin_protected then coalesce((plan.workload->>'rewardTarget')::int,30)
    when natural_mode then due_count else greatest(30,coalesce((p_settings->>'reviewsPerDay')::int,80)) end;
  workload_now:=jsonb_build_object('natural',natural_mode,'due',due_count,'hadOverdue',overdue,'newLocked',locked,'rewardTarget',goal);
  if natural_mode then allowance:=due_count;end if;
  select greatest(0,coalesce((p_settings->>'newPerDay')::int,10)-count(distinct card_id)) into fresh_left
    from study_reviews where user_id=p_user and not undone and reviewed_at>=day_start and reviewed_at<day_end and previous->>'state'='0';
  select coalesce(jsonb_agg(id),'[]') into admitted from (
    select c.id from study_cards c where c.user_id=p_user and not c.suspended and (not c.anki_pending or include_anki)
      and c.memory->>'state'='0' and p_ids ? c.id order by c.created_at,c.id limit (case when locked then 0 else fresh_left end)
  ) available;
  remaining:=greatest(0,allowance-jsonb_array_length(reviewed));
  candidates:=case when plan.settings->>'reviewBudgetVersion'='1' then plan.card_ids else '[]'::jsonb end || p_ids;
  select coalesce(jsonb_agg(c.id order by c.id),'[]') into ids from study_cards c
  where c.user_id=p_user and reviewed ? c.id and not c.suspended and (not c.anki_pending or include_anki);
  select ids||coalesce(jsonb_agg(id order by ord),'[]') into ids from (
    select c.id,min(x.ord) ord from jsonb_array_elements_text(candidates) with ordinality x(id,ord)
    join study_cards c on c.user_id=p_user and c.id=x.id
    where not c.suspended and (not c.anki_pending or include_anki)
      and (c.memory->>'state')::int=2 and (c.memory->>'due')::timestamptz<day_end and not introduced ? c.id and not reviewed ? c.id and not continued ? c.id
    group by c.id order by min(x.ord) limit remaining
  ) chosen;

  -- Read current memory under the same lock so a concurrent answer cannot lose a short step.
  select ids||coalesce(jsonb_agg(c.id order by c.created_at,c.id),'[]') into ids from study_cards c
  where c.user_id=p_user and not c.suspended and (not c.anki_pending or include_anki) and not reviewed ? c.id
    and (admitted ? c.id or (c.memory->>'state'<>'0' and (introduced ? c.id or continued ? c.id or c.memory->>'state' in ('1','3'))));

  -- Preserve first-graduation rewards for initial learning, including across days.
  select coalesce(jsonb_agg(c.id order by c.id),'[]') into initial_steps from study_cards c
  where c.user_id=p_user and ids ? c.id
    and (coalesce(plan.new_ids,'[]') ? c.id or introduced ? c.id or initial_steps ? c.id or (c.memory->>'state')::int in (0,1));
  insert into study_days(user_id,day,card_ids,new_ids,workload,settings)
  values(p_user,d,ids,initial_steps,workload_now,p_settings||'{"flexibleNew":true,"learningQueue":4,"reviewBudgetVersion":1}')
  on conflict(user_id,day) do update set card_ids=excluded.card_ids,new_ids=excluded.new_ids,workload=excluded.workload,settings=excluded.settings;
  perform public.study_settle_checkin(p_user,d);
  select * into plan from study_days where user_id=p_user and day=d;
  return to_jsonb(plan);
end $$;
create or replace function public.study_settle_checkin(p_user uuid,p_day date) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
 target int; visited boolean; protected_day boolean; first_day date; eligible boolean; counted integer; existing boolean; enabled boolean; latest_day date; current_run integer; longest integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('study:'||p_user,0));
 select review_checkin_since,coalesce((policy->>'rewardsEnabled')::boolean,true) into first_day,enabled from study_policy where id;
 if p_day<first_day or p_day>study_learning_day_v7(now()) then return '{"complete":false}'; end if;
 select review_checkin, coalesce((workload->>'rewardTarget')::int,30), opened, checkin_protected into existing,target,visited,protected_day from study_days where user_id=p_user and day=p_day;
 if not found then return '{"complete":false}'; end if;
 select count(*) into counted from (
   select card_id from study_reviews where user_id=p_user and not undone
    and reviewed_at>=study_day_start_v7(p_day)
    and reviewed_at<study_day_start_v7((p_day+1))
   group by card_id having bool_or(previous->>'state'='2') and not bool_or(previous->>'state'='0')
 ) distinct_reviews;
 eligible:=protected_day or (target>0 and counted>=target) or (target=0 and visited);
 if eligible=existing then return jsonb_build_object('complete',eligible,'reviewed',counted); end if;
 update study_days set review_checkin=eligible,completed_at=case when eligible then coalesce(completed_at,now()) else null end,
   streak=0 where user_id=p_user and day=p_day;
 -- Offline days may arrive out of order. Recompute connected runs from durable qualified dates.
 with dates as (
   select day, day-(row_number() over(order by day))::integer as island from study_days
    where user_id=p_user and (review_checkin or (day<first_day and completed_at is not null and streak>0))
 ), runs as (
   select day,(row_number() over(partition by island order by day))::integer as length from dates
 )
 update study_days d set streak=runs.length from runs
   where d.user_id=p_user and d.day=runs.day and d.day>=first_day and d.streak<>runs.length;
 select day,streak into latest_day,current_run from study_days where user_id=p_user and completed_at is not null and streak>0 order by day desc limit 1;
 select coalesce(max(streak),0) into longest from study_days where user_id=p_user and completed_at is not null;
 insert into study_streaks(user_id,current,best,last_day) values(p_user,coalesce(current_run,0),longest,latest_day)
 on conflict(user_id) do update set current=excluded.current,best=excluded.best,last_day=excluded.last_day;
 if eligible and enabled then
  insert into study_vouchers(user_id,milestone,unit,earned_day)
  select p_user,m.days,m.unit,min(d.day) from study_days d
  join (values(2,1),(3,1),(7,1),(21,1),(30,1),(60,1),(180,1),(180,2),(365,1)) m(days,unit) on d.streak>=m.days
  where d.user_id=p_user and d.review_checkin group by m.days,m.unit on conflict do nothing;
 end if;
 return jsonb_build_object('complete',eligible,'reviewed',counted,'streak',coalesce(current_run,0));
end $$;


create or replace function public.study_open_day_v7(p_user uuid,p_day date) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('study:'||p_user,0));
 update study_days set opened=true where user_id=p_user and day=p_day and not opened;
 return study_settle_checkin(p_user,p_day);
end $$;

create or replace function public.study_local_event_workload_v7(p_user uuid,p_event jsonb,p_version bigint,p_memory jsonb,p_settings jsonb,p_ids jsonb,p_algorithm text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare at_time timestamptz:=(p_event->>'at')::timestamptz; d date:=study_learning_day_v7(at_time);
 prior study_local_events%rowtype; plan jsonb; outcome jsonb; eid uuid:=(p_event->>'id')::uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('study:'||p_user,0));
 select * into prior from study_local_events where user_id=p_user and id=eid;
 if found then
   if prior.event<>p_event then raise exception 'event id reused';end if;
   return prior.outcome||'{"duplicate":true}';
 end if;
 if exists(select 1 from study_policy where id and d<workload_since) and p_event->>'kind'<>'visit' then
   return study_local_event_day_v4(p_user,p_event,p_version,p_memory,p_settings,p_ids,p_algorithm);
 end if;
 if p_event->>'kind' in ('review','visit') then
   plan:=study_start_day_workload_v7(p_user,p_ids,p_settings,at_time);
   if p_event->>'kind'='visit' then
     perform study_open_day_v7(p_user,d);
     outcome:='{"saved":true}';
   elsif not ((plan->'card_ids') ? (p_event->>'cardId')) and exists(
     select 1 from study_cards where user_id=p_user and id=p_event->>'cardId' and not suspended and
       memory->>'state' in ('0','2') and study_ready_day_v4(memory,at_time))
   then outcome:='{"blocked":true}';
   end if;
   if outcome is not null then
     insert into study_local_events(user_id,id,event,outcome) values(p_user,eid,p_event,outcome);
     return outcome;
   end if;
 end if;
 outcome:=study_local_event_day_v4(p_user,p_event,p_version,p_memory,p_settings,p_ids,p_algorithm);
 if not (outcome ? 'retry') and (nullif(p_settings->>'pausedUntil','')::timestamptz is null or (p_settings->>'pausedUntil')::timestamptz<=at_time) then
   perform study_start_day_workload_v7(p_user,p_ids,p_settings,at_time);
 end if;
 return outcome;
end $$;
create or replace function public.study_present_workload_v7(p_user uuid,p_card text,p_version bigint)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c study_cards%rowtype; d date:=study_learning_day_v7(now());
  plan study_days%rowtype; last_new timestamptz; passed int; token uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('study:'||p_user,0));
 select * into c from study_cards where user_id=p_user and id=p_card;
 select * into plan from study_days where user_id=p_user and day=d;
 if c.memory->>'state' is distinct from '0' or plan.settings->>'learningOrder' is distinct from 'mixed' then
   return study_present_day_v4(p_user,p_card,p_version);
 end if;
 if c.version<>p_version or c.suspended or not coalesce(plan.card_ids ? p_card,false)
   or coalesce((plan.workload->>'newLocked')::boolean,true) or not study_ready_day_v4(c.memory,now())
   or (c.anki_pending and not coalesce((plan.settings->>'includeAnki')::boolean,false))
   or exists(select 1 from study_settings where user_id=p_user and nullif(settings->>'pausedUntil','')::timestamptz>now())
 then return '{"notPlanned":true}';end if;
 select max(reviewed_at) into last_new from study_reviews where user_id=p_user and not undone and previous->>'state'='0'
   and reviewed_at>=study_day_start_v7(d);
 select count(distinct r.card_id) into passed from study_reviews r where r.user_id=p_user and not r.undone
   and r.reviewed_at>=study_day_start_v7(d) and (last_new is null or r.reviewed_at>last_new)
   and r.next->>'state'='2' and (r.next->>'due')::timestamptz>=study_day_start_v7((d+1))
   and exists(select 1 from study_reviews old where old.user_id=p_user and old.card_id=r.card_id and not old.undone
     and old.previous->>'state'='2' and old.reviewed_at>=study_day_start_v7(d))
   and not plan.new_ids ? r.card_id;
 if passed<coalesce((plan.settings->>'reviewsPerNew')::int,3) then return study_present_day_v4(p_user,p_card,p_version);end if;
 token:=gen_random_uuid();
 update study_cards set presentation_id=token,shown_at=now() where user_id=p_user and id=p_card;
 return jsonb_build_object('token',token,'shownAt',now());
end $$;
revoke all on function public.study_present_workload_v7(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.study_present_workload_v7(uuid,text,bigint) to service_role;
revoke all on function public.study_start_day_workload_v7(uuid,jsonb,jsonb,timestamptz), public.study_open_day_v7(uuid,date), public.study_local_event_workload_v7(uuid,jsonb,bigint,jsonb,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.study_start_day_workload_v7(uuid,jsonb,jsonb,timestamptz), public.study_open_day_v7(uuid,date), public.study_local_event_workload_v7(uuid,jsonb,bigint,jsonb,jsonb,jsonb,text) to service_role;

create or replace function public.study_ready_day_v4(memory jsonb, at_time timestamptz) returns boolean
language sql immutable set search_path=public as $$
 select case when memory->>'state'='2' then (memory->>'due')::timestamptz<study_day_start_v7(study_learning_day_v7(at_time)+1)
 else (memory->>'due')::timestamptz<=at_time end
$$;
do $clock$
declare fn regprocedure; src text; var text;
begin
 foreach fn in array array[
  'study_checkin_after_answer()'::regprocedure,'study_settle_rewards(uuid)'::regprocedure,
  'study_present_day_v4(uuid,text,bigint)'::regprocedure,
  'study_review_v3(uuid,uuid,text,bigint,uuid,text,integer,integer,jsonb,text,jsonb)'::regprocedure,
  'study_local_event_day_v4(uuid,jsonb,bigint,jsonb,jsonb,jsonb,text)'::regprocedure,
  'study_undo_flexible(uuid,uuid)'::regprocedure,'study_daily_stats_v3(uuid)'::regprocedure
 ] loop
   src:=pg_get_functiondef(fn);
   foreach var in array array['now()','at_time','r.reviewed_at','new.reviewed_at'] loop
     src:=replace(src,'('||var||' at time zone ''Asia/Shanghai'')::date','study_learning_day_v7('||var||')');
   end loop;
   src:=replace(src,'((study_learning_day_v7(now())-364)::timestamp at time zone ''Asia/Shanghai'')','study_day_start_v7(study_learning_day_v7(now())-364)');
   if position('study_learning_day_v7(' in src)=0 then raise exception 'unrecognized study clock in %',fn;end if;
   execute src;
 end loop;
end $clock$;

notify pgrst,'reload schema';
commit;
