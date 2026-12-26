-- Run inside a rollback-only transaction with a prepared test bank.
do $$
declare o uuid; q jsonb; k uuid; r jsonb;
begin
 select owner_id into strict o from personal_todo_workspace limit 1;
 q:=study_form_read(o,'draw');
 if q ? 'reference' or not q ? 'prompt' or q<>study_form_read(o,'draw') then raise exception 'invalid read'; end if;
 k:=(q->>'question')::uuid;
 if study_form_read(o,'grade',k,4) is not null then raise exception 'before reveal';end if;
 perform study_form_read(o,'help',k);
 r:=study_form_read(o,'reveal',k);
 if not r ? 'reference' or not (r->>'assisted')::boolean or study_form_read(o,'draw')<>r then raise exception 'lost help';end if;
 perform study_form_read(o,'grade',k,2,false,true);
 if study_form_read(o,'grade',k,4) is not null or not exists(select 1 from study_rechecks where source_id=k) then raise exception 'grade';end if;
 q:=study_form_read(o,'draw');
 k:=(q->>'question')::uuid;
 perform study_form_read(o,'reveal',k);
 perform study_form_read(o,'grade',k,3);
 if not exists(select 1 from jsonb_array_elements(study_form_report(o)->'days') a where a->>'kind'='context' and a->>'hits'='1' and a->>'total'='1') then raise exception 'mixed grades';end if;
end $$;
reset role;
-- Test only cards not due and not reviewed since the synthetic miss.
insert into study_rechecks(owner_id,source_id,word,meaning,added_at)
select w.owner_id,gen_random_uuid(),l.word,'复核',now()-interval '36 hours' from personal_todo_workspace w
cross join lateral study_recent_words(w.owner_id) l where l.reviewed<now()-interval '48 hours' limit 40;
set local role service_role;
do $$
declare o uuid;k uuid;
begin
 select owner_id into strict o from personal_todo_workspace limit 1;
 for i in 1..3 loop
  k:=(study_recheck_next(o)->>'id')::uuid;
  if k is null or not study_form_recheck(o,k,true) then raise exception 'recheck failed';end if;
 end loop;
 if study_recheck_next(o) is not null then raise exception 'daily cap';end if;
end $$;
