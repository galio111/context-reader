\set ON_ERROR_STOP on
begin;
create table if not exists public.personal_journal_files (
 owner_id uuid not null references public.personal_todo_workspace(owner_id),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'), mime text not null, content bytea not null,
 primary key(owner_id,digest)
);
create table if not exists public.personal_journal_days (
 owner_id uuid not null references public.personal_todo_workspace(owner_id), day date not null,
 revision integer not null default 1, original text, blocks jsonb not null default '[]',
 edits jsonb not null default '{}', note text not null default '', primary key(owner_id,day),
 foreign key(owner_id,original) references public.personal_journal_files(owner_id,digest)
);
alter table public.personal_journal_files enable row level security;
alter table public.personal_journal_days enable row level security;
revoke all on public.personal_journal_days, public.personal_journal_files from public,anon,authenticated;
grant select,insert on public.personal_journal_files to service_role;
grant select,insert,update on public.personal_journal_days to service_role;
create or replace function public.ingest_personal_journal(payload jsonb) returns boolean
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare owner uuid; item jsonb; bytes bytea; changed integer;
begin
 select owner_id into strict owner from public.personal_todo_workspace where singleton and public.personal_todo_owner_active(owner_id);
 for item in select * from jsonb_array_elements(payload->'files') loop
   bytes := decode(item->>'data','base64');
   if encode(sha256(bytes),'hex') is distinct from item->>'digest' then raise exception 'invalid file digest'; end if;
   insert into public.personal_journal_files values(owner,item->>'digest',item->>'mime',bytes) on conflict do nothing;
 end loop;
 insert into public.personal_journal_days as d (owner_id,day,original,blocks)
 values(owner,(payload->>'day')::date,payload->>'original',payload->'blocks')
 on conflict(owner_id,day) do update set revision=d.revision+1,original=excluded.original,blocks=excluded.blocks
 where (excluded.original,excluded.blocks) is distinct from (d.original,d.blocks);
 get diagnostics changed = row_count;
 return changed>0;
end;
$$;
create or replace function public.save_personal_journal(p_owner uuid,p_day date,p_revision integer,p_edits jsonb,p_note text)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare saved integer;
begin
 if not public.personal_todo_owner_active(p_owner) then return null; end if;
 if p_revision=0 then
   insert into public.personal_journal_days(owner_id,day,edits,note) values(p_owner,p_day,p_edits,p_note)
   on conflict do nothing returning revision into saved;
 else
   update public.personal_journal_days set edits=p_edits,note=p_note,revision=revision+1
   where owner_id=p_owner and day=p_day and revision=p_revision returning revision into saved;
 end if;
 return saved;
end;
$$;
revoke all on function public.ingest_personal_journal(jsonb),public.save_personal_journal(uuid,date,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.ingest_personal_journal(jsonb),public.save_personal_journal(uuid,date,integer,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
