-- Run in a rollback-only transaction on a populated personal workspace.
\set ON_ERROR_STOP on
begin;
set local statement_timeout='15s';
do $$
declare owner_key uuid; prompt jsonb; again jsonb; item study_form_items%rowtype; attempt int; n int;
begin
 select owner_id into owner_key from personal_todo_workspace limit 1;
 if owner_key is null then raise exception 'Expected a workspace owner';end if;
 -- Use temporary changes only. The owner rows remain unchanged after rollback.
 delete from study_form_items where owner_id=owner_key;
 delete from study_generated where owner_id=owner_key;
 for attempt in 1..3 loop
  prompt:=study_form_draw(owner_key,'fixed');
  if prompt ? 'answer' or not prompt ? 'question' or prompt<>study_form_draw(owner_key,'fixed') then raise exception 'Unstable draw';end if;
  if (select array_agg(tier order by tier) from study_form_items where owner_id=owner_key and day=(now() at time zone 'Asia/Shanghai')::date)<>array[1,1,2,2,2,3,3,3] then raise exception 'Wrong levels';end if;
  for n in 1..8 loop
   prompt:=study_form_draw(owner_key,'fixed');
   select * into strict item from study_form_items where id=(prompt->>'question')::uuid;
   if item.slot<>n or (select count(distinct x) from unnest(item.choices) x)<>4 then raise exception 'Invalid options';end if;
   if study_form_answer(owner_key,item.id,'') is not null then raise exception 'Accepted unknown option';end if;
   if study_form_answer(owner_key,item.id,item.answer) is distinct from item.answer then raise exception 'Wrong score';end if;
   if study_form_answer(owner_key,item.id,(select v from unnest(item.choices)v where v<>item.answer limit 1)) is not null then raise exception 'Second score';end if;
  end loop;
  if not study_form_draw(owner_key,'fixed') ? 'done' then raise exception 'Additional draw';end if;
  update study_form_items set day=day-attempt,answered_at=answered_at-interval '1 day'*attempt where day=(now() at time zone 'Asia/Shanghai')::date and owner_id=owner_key;
 end loop;
 if (select count(distinct word) from study_form_items where owner_id=owner_key)<>24 then raise exception 'Repeated target';end if;
 prompt:=study_form_draw(owner_key,'context');
 if prompt ? 'answer' or not prompt ? 'sentence' then raise exception 'Missing passage';end if;
 perform study_form_answer(owner_key,(prompt->>'question')::uuid,prompt->'choices'->>0);
 again:=study_form_draw(owner_key,'context');
 if again->>'word'=prompt->>'word' or again->>'sentence'=prompt->>'sentence' then raise exception 'Repeated passage';end if;
 update study_form_items set selected=answer,answered_at=now() where owner_id=owner_key and selected is null;
 delete from study_passages;
 if not study_form_draw(owner_key,'context') ? 'empty' then raise exception 'Bank not empty';end if;
 -- Force a small pool. At 20 days a redraw must fail; at 21 it must be a new form.
 insert into study_form_items(owner_id,kind,day,slot,word,choices,answer,selected)
 select owner_key,'fixed',(now() at time zone 'Asia/Shanghai')::date-20,row_number() over(),word,
 array['甲','乙','丙','丁'],'甲','甲' from study_form_pool where owner_id=owner_key;
 if not study_form_draw(owner_key,'fixed') ? 'empty' then raise exception 'Early reuse';end if;
 update study_form_items set day=day-1 where owner_id=owner_key and day=(now() at time zone 'Asia/Shanghai')::date-20;
 if not study_form_draw(owner_key,'fixed') ? 'question' then raise exception 'No rotation';end if;
 update study_form_items set day=day-40,answered_at=answered_at-interval '40 days' where owner_id=owner_key;
 insert into study_generated(owner_id,word,sentence,answer,distractors)
 select owner_key,word,'Although the original plan had been approved by the entire committee, the unexpected discovery forced the researchers to reconsider how the concept of '||word||' could be applied to projects in other regions.','甲',array['乙','丙','丁']
 from study_form_items where owner_id=owner_key and kind='context' limit 1;
 prompt:=study_form_draw(owner_key,'context');
 if not prompt ? 'sentence' or prompt->>'sentence' not like 'Although the original%' then raise exception 'No new AI context';end if;
 perform study_form_answer(owner_key,(prompt->>'question')::uuid,'甲');
 update study_form_items set day=day-80,answered_at=answered_at-interval '80 days' where owner_id=owner_key;
 if not study_form_draw(owner_key,'context') ? 'empty' then raise exception 'Reused sentence';end if;
 update study_form_pool set difficulty=8 where owner_id=owner_key;
 if not study_form_draw(owner_key,'fixed') ? 'empty' then raise exception 'Relaxed quotas';end if;
end $$;
rollback;
