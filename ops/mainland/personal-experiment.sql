\set ON_ERROR_STOP on
begin;
create table if not exists public.personal_experiment_log(
 owner_id uuid primary key references public.personal_todo_workspace(owner_id),revision integer not null default 0,
 original text, blocks jsonb not null default '[]', edits jsonb not null default '{}', note text not null default '',
 word_digest text, word_pending boolean not null default false,
 foreign key(owner_id,original) references public.personal_journal_files(owner_id,digest)
);
alter table public.personal_experiment_log add column if not exists web_original boolean not null default false;
alter table public.personal_experiment_log enable row level security;
revoke all on public.personal_experiment_log from public,anon,authenticated;
grant select,insert,update on public.personal_experiment_log to service_role;
create or replace function public.save_personal_experiment(p_owner uuid,p_revision integer,p_edits jsonb,p_note text)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare saved integer;
begin
 if not public.personal_todo_owner_active(p_owner) then return null; end if;
 insert into public.personal_experiment_log(owner_id) values(p_owner) on conflict do nothing;
 update public.personal_experiment_log set edits=p_edits,note=p_note,revision=revision+1,word_pending=true
 where owner_id=p_owner and revision=p_revision returning revision into saved;
 return saved;
end; $$;
create or replace function public.sync_personal_experiment_word(msg jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare owner uuid; d public.personal_experiment_log%rowtype; expected text; item jsonb; bytes bytea;
begin
 select owner_id into strict owner from public.personal_todo_workspace where singleton and public.personal_todo_owner_active(owner_id);
 if msg->>'op'='pending' then
   return case when exists(select from public.personal_experiment_log where owner_id=owner and word_pending)
   then '["experiment"]' else '[]' end::jsonb;
 end if;
 if msg->>'day' is distinct from 'experiment' then raise exception 'invalid document'; end if;
 if msg->>'op'='push' then insert into public.personal_experiment_log(owner_id) values(owner) on conflict do nothing; end if;
 select * into d from public.personal_experiment_log where owner_id=owner for update;
 expected:=coalesce(d.word_digest,case when not d.web_original then d.original end);
 case msg->>'op'
 when 'pull' then
   if not coalesce(d.word_pending,false) then return 'null'; end if;
   return jsonb_build_object('day','experiment','revision',d.revision,'base',expected,'original',d.original,
     'source',(select encode(content,'base64') from public.personal_journal_files where owner_id=owner and digest=d.original),
     'blocks',d.blocks,'edits',d.edits,'note',d.note);
 when 'ack' then
   if d.owner_id is null or (msg->>'revision')::integer>d.revision or (expected is distinct from (msg->>'base') and expected is distinct from (msg->>'digest')) then return '"conflict"'; end if;
   update public.personal_experiment_log set word_digest=msg->>'digest',word_pending=word_pending and revision<>(msg->>'revision')::integer where owner_id=owner;
 when 'push' then
   if msg ? 'appendRevision' then
     if not d.word_pending or d.revision is distinct from (msg->>'appendRevision')::integer
        or expected is distinct from (msg->>'base') or expected is null or d.note='' then return '"conflict"'; end if;
     if msg->>'tailKey' is not null and not exists (
       select from jsonb_array_elements(msg->'blocks') b where b->>'id'=msg->>'tailKey' and b->>'kind'='text'
       and length(b->>'text')>0 and starts_with(d.note,b->>'text')
     ) then return '"conflict"'; end if;
   elsif d.word_pending then return '"pending"'; end if;
   if not (msg ? 'appendRevision') and d.original=msg->>'original' and d.edits='{}' and d.note='' then return '"ok"'; end if;
   for item in select * from jsonb_array_elements(msg->'files') loop
     bytes:=decode(item->>'data','base64');
     if encode(sha256(bytes),'hex') is distinct from item->>'digest' then raise exception 'invalid file digest'; end if;
     insert into public.personal_journal_files values(owner,item->>'digest',item->>'mime',bytes) on conflict do nothing;
   end loop;
   update public.personal_experiment_log set original=msg->>'original',word_digest=msg->>'original',blocks=msg->'blocks',
     edits=case when msg ? 'appendRevision' and msg->>'tailKey' is not null then jsonb_build_object(msg->>'tailKey',d.note) else '{}'::jsonb end,
     note=case when msg ? 'appendRevision' and msg->>'tailKey' is null then d.note else '' end,
     word_pending=msg ? 'appendRevision', web_original=false,revision=revision+1 where owner_id=owner;
   if msg ? 'appendRevision' then return '"rebased"'; end if;
 else raise exception 'unknown operation'; end case;
 return '"ok"';
end; $$;
revoke all on function public.sync_personal_experiment_word(jsonb),public.save_personal_experiment(uuid,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.sync_personal_experiment_word(jsonb),public.save_personal_experiment(uuid,integer,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
