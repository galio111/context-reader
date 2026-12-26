\set ON_ERROR_STOP on
begin;
set local statement_timeout='90s';
do $$
declare o uuid; i int; d date:=(now() at time zone 'Asia/Shanghai')::date; q jsonb;
begin
select owner_id into strict o from personal_todo_workspace limit 1;
if exists(select 1 from study_form_items where owner_id=o) then raise exception 'Live session';end if;
q:=study_form_draw(o,'context');
if not exists(select 1 from study_generated where sentence=q->>'sentence' and owner_id=o) or q ? 'answer' then raise exception 'AI priority';end if;
raise notice 'AI first, % words',cardinality(regexp_split_to_array(q->>'sentence','\s+'));
for i in 1..65 loop
q:=study_form_draw(o,'fixed');
if not q ? 'question' then raise exception 'Missing day %',i;end if;
if exists(select 1 from study_form_items a join study_form_items b using(owner_id,word)
 where a.owner_id=o and a.day=d and b.day<d and (d-b.day<21 or (select count(*) from unnest(a.choices) c where c=any(b.choices))>1 and b.day=(select max(day) from study_form_items where owner_id=o and word=a.word and day<d))) then raise exception 'Reused too soon or same distractors day %',i;end if;
-- Move each simulated day individually to avoid transient collisions in unique indexes.
for j in reverse i..1 loop
 update study_form_items set day=day-1 where owner_id=o and kind='fixed' and day=d-j+1;
end loop;
end loop;
raise notice '65 days % draws % distinct', (select count(*) from study_form_items where owner_id=o and kind='fixed'), (select count(distinct word) from study_form_items where owner_id=o and kind='fixed');
end $$;
rollback;
