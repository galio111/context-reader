-- Run on an isolated schema restore with the workload migration installed.
begin;
do $$
declare
 u uuid:=gen_random_uuid(); natural_user uuid:=gen_random_uuid(); d date:=(now() at time zone 'Asia/Shanghai')::date;
 at_time timestamptz:=d::timestamp at time zone 'Asia/Shanghai'+interval '1 hour';
 cfg jsonb:='{"workloadVersion":1,"reviewBudgetVersion":1,"reviewsPerDay":80,"newPerDay":2,"naturalBelow":50,"blockNewAt":60,"learningOrder":"mixed","reviewsPerNew":3}';
 result jsonb; ids jsonb; ev jsonb; item text; mem jsonb; fresh jsonb;
begin
 assert study_learning_day_v7('2026-12-07 00:59:59+08')=date '2026-12-06';
 assert study_learning_day_v7('2026-12-07 01:00:00+08')=date '2026-12-07';
 assert study_day_start_v7(date '2026-12-07')='2026-12-07 01:00:00+08'::timestamptz;
 assert current_database() like 'context_reader_study_%','isolated database required';
 insert into quota_plans(id,display_name) values('free','Free') on conflict do nothing;
 insert into auth.users(id) values(u),(natural_user);
 insert into study_policy(id,policy) values(true,'{"rewardsEnabled":true}') on conflict(id) do nothing;
 update study_policy set review_checkin_since=d-7,workload_since=d-7 where id;
 insert into study_settings(user_id,settings) values(u,cfg),(natural_user,cfg);
 mem:=jsonb_build_object('state',2,'due',at_time,'last_review',at_time-interval '2 days','reps',2);
 fresh:=jsonb_build_object('state',0,'due',at_time);
 insert into study_cards(user_id,id,entry_id,mode,memory) select u,i::text,'w'||i,'basic_en_to_cn',case when i<=65 then mem else fresh end from generate_series(1,69) i;
 select jsonb_agg(id order by id) into ids from study_cards where user_id=u;
 result:=study_start_day_workload_v7(u,ids,cfg,at_time);
 assert result->'workload' @> '{"due":65,"newLocked":true,"natural":false,"rewardTarget":80}' and jsonb_array_length(result->'card_ids')=65;
 ev:=jsonb_build_object('kind','review','id',gen_random_uuid(),'at',at_time,'cardId','66','answer','remembered','activeMs',1000);
 assert study_local_event_workload_v7(u,ev,0,mem,cfg,ids,'test')->>'blocked'='true';
 assert study_local_event_workload_v7(u,ev,0,mem,cfg,ids,'test')->>'duplicate'='true';
 for item in select jsonb_array_elements_text(result->'card_ids') loop
  ev:=ev||jsonb_build_object('id',gen_random_uuid(),'cardId',item);
  perform study_local_event_workload_v7(u,ev,0,mem||jsonb_build_object('due',at_time+interval '10 days'),cfg,ids,'test');
 end loop;
 result:=study_start_day_workload_v7(u,ids,cfg,at_time);
 assert (result->'workload'->>'due')::int=65 and not (result->>'review_checkin')::boolean;
 assert not ((result->'card_ids') ? '66'),'finishing 65 never unlocks a new word';
 update study_settings set settings=cfg||'{"reviewsPerDay":65}' where user_id=u;
 result:=study_start_day_workload_v7(u,ids,cfg,at_time);
 assert (result->>'review_checkin')::boolean,'goal changes resettle immediately';
 update study_days set checkin_protected=true,workload=workload||'{"rewardTarget":30}' where user_id=u and day=d;
 update study_settings set settings=cfg where user_id=u;
 result:=study_start_day_workload_v7(u,ids,cfg,at_time);
 assert (result->>'review_checkin')::boolean and result->'workload'->>'rewardTarget'='30';
 -- A genuine open on a zero-load day, followed by an uncapped high-load day.
 result:=study_start_day_workload_v7(natural_user,'[]',cfg,at_time-interval '1 day');
 assert result->'workload' @> '{"natural":true,"due":0,"newLocked":false,"rewardTarget":0}' and not (result->>'review_checkin')::boolean;
 ev:=jsonb_build_object('kind','visit','id',gen_random_uuid(),'at',at_time-interval '1 day');
 perform study_local_event_workload_v7(natural_user,ev,0,null,cfg,'[]','test');
 assert (select opened and review_checkin from study_days where user_id=natural_user and day=d-1);
 insert into study_cards(user_id,id,entry_id,mode,memory)
 select natural_user,i::text,'w'||i,'basic_en_to_cn',case when i<=59 then mem else fresh end from generate_series(1,350) i;
 select jsonb_agg(id order by id) into ids from study_cards where user_id=natural_user;
 result:=study_start_day_workload_v7(natural_user,ids,cfg,at_time);
 assert result->'workload' @> '{"due":59,"natural":true,"newLocked":false,"rewardTarget":59}' and jsonb_array_length(result->'card_ids')=61;
 update study_cards set memory=mem where user_id=natural_user and id='60';
 result:=study_start_day_workload_v7(natural_user,ids,cfg,at_time);
 assert result->'workload' @> '{"due":60,"natural":true,"newLocked":true,"rewardTarget":60}' and jsonb_array_length(result->'card_ids')=60;
 update study_cards set memory=mem where user_id=natural_user;
 result:=study_start_day_workload_v7(natural_user,ids,cfg,at_time);
 assert jsonb_array_length(result->'card_ids')=350,'natural demand has no daily cap';
 assert not has_function_privilege('authenticated','study_open_day_v7(uuid,date)','execute');
end $$;
rollback;
