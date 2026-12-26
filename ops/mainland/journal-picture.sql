\set ON_ERROR_STOP on
begin;
create or replace function public.insert_journal_picture(p_owner uuid,p_day text,p_revision integer,
 p_picture text,p_word text,p_blocks jsonb,p_note text)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare pic bytea:=decode(p_picture,'base64'); word bytea:=decode(p_word,'base64');
 new_original text:=encode(sha256(word),'hex'); current_revision integer;
begin
 if not public.personal_todo_owner_active(p_owner) then return null; end if;
 if p_day='experiment' then
   insert into public.personal_experiment_log(owner_id) select p_owner where p_revision=0 on conflict do nothing;
   select revision into current_revision from public.personal_experiment_log where owner_id=p_owner for update;
 else
   insert into public.personal_journal_days(owner_id,day,revision) select p_owner,p_day::date,0 where p_revision=0 on conflict do nothing;
   select revision into current_revision from public.personal_journal_days where owner_id=p_owner and day=p_day::date for update;
 end if;
 if current_revision is distinct from p_revision then return null; end if;
 insert into public.personal_journal_files(owner_id,digest,mime,content) values
 (p_owner,new_original,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',word)
 on conflict do nothing;
 if pic is not null then
 insert into public.personal_journal_files(owner_id,digest,mime,content) values
 (p_owner,encode(sha256(pic),'hex'),case when get_byte(pic,0)=255 then 'image/jpeg' else 'image/png' end,pic)
 on conflict do nothing;
 end if;
 if p_day='experiment' then
   update public.personal_experiment_log set word_digest=coalesce(word_digest,case when not web_original then original end),
     web_original=true,original=new_original,
     blocks=p_blocks,note=p_note,revision=revision+1,word_pending=true where owner_id=p_owner;
 else
   update public.personal_journal_days set word_digest=coalesce(word_digest,case when not web_original then original end),
     web_original=true,original=new_original,
     blocks=p_blocks,note=p_note,revision=revision+1,word_pending=true where owner_id=p_owner and day=p_day::date;
 end if;
 return current_revision+1;
end; $$;
revoke all on function public.insert_journal_picture(uuid,text,integer,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.insert_journal_picture(uuid,text,integer,text,text,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
