\set ON_ERROR_STOP on
begin;

alter table public.personal_journal_days
 add column if not exists word_pending boolean,
 add column if not exists web_original boolean not null default false,
 add column if not exists word_digest text check (word_digest ~ '^[0-9a-f]{64}$');
-- NULL only exists during first installation. Reapplying must not requeue acknowledged days.
update public.personal_journal_days set word_pending = original is null or edits <> '{}'::jsonb or note <> ''
 where word_pending is null;
alter table public.personal_journal_days alter column word_pending set default false,
 alter column word_pending set not null;

create or replace function public.save_personal_journal(p_owner uuid,p_day date,p_revision integer,p_edits jsonb,p_note text)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare saved integer;
begin
 if not public.personal_todo_owner_active(p_owner) then return null; end if;
 if p_revision=0 then
   insert into public.personal_journal_days(owner_id,day,edits,note,word_pending)
   values(p_owner,p_day,p_edits,p_note,true) on conflict do nothing returning revision into saved;
 else
   update public.personal_journal_days set edits=p_edits,note=p_note,revision=revision+1,word_pending=true
   where owner_id=p_owner and day=p_day and revision=p_revision returning revision into saved;
 end if;
 return saved;
end;
$$;

create or replace function public.sync_personal_journal_word(msg jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 owner uuid;
 target date;
 d public.personal_journal_days%rowtype;
 result jsonb;
 expected text;
begin
 select owner_id into strict owner from public.personal_todo_workspace
 where singleton and public.personal_todo_owner_active(owner_id);
 if msg->>'op'='pending' then
   select coalesce(jsonb_agg(day order by day),'[]'::jsonb) into result from public.personal_journal_days
    where owner_id=owner and word_pending;
   return result;
 end if;
 target := (msg->>'day')::date;
 if msg->>'op'='pull' then
   select jsonb_build_object('day',j.day,'revision',j.revision,'base',coalesce(j.word_digest,case when not j.web_original then j.original end),
      'original',j.original,'source',encode(f.content,'base64'),'blocks',j.blocks,'edits',j.edits,'note',j.note)
   into result from public.personal_journal_days j left join public.personal_journal_files f
   on f.owner_id=j.owner_id and f.digest=j.original where j.owner_id=owner and j.day=target and j.word_pending;
   return coalesce(result,'null'::jsonb);
 end if;
 if msg->>'op' in ('push','legacy') then
   -- Claim even a new date before checking the queue. Concurrent first web saves use the same primary key.
   insert into public.personal_journal_days(owner_id,day,revision) values(owner,target,0) on conflict do nothing;
 end if;
 select * into strict d from public.personal_journal_days where owner_id=owner and day=target for update;
 expected := coalesce(d.word_digest,case when not d.web_original then d.original end);
 if msg->>'op'='ack' then
   if (msg->>'digest') !~ '^[0-9a-f]{64}$' or (msg->>'revision')::integer > d.revision then
     raise exception 'invalid receipt';
   end if;
   if expected is distinct from (msg->>'base') and expected is distinct from (msg->>'digest') then
     return '"conflict"';
   end if;
   update public.personal_journal_days set word_digest=msg->>'digest',
     word_pending=word_pending and revision<>(msg->>'revision')::integer where owner_id=owner and day=target;
   return '"ok"';
 elsif msg->>'op' in ('push','legacy') then
   if msg->>'op'='legacy' then
     if d.word_digest is null and not d.web_original then
       -- The old task may still upload until Windows installs the two-way client.
       perform public.ingest_personal_journal(msg);
       return '"ok"';
     end if;
     if expected=msg->>'original' then return '"ok"'; end if;
   end if;
   if msg->>'op'='push' and msg ? 'appendRevision' then
     -- The paired client reconstructed the acknowledged Word and verified its
     -- blocks are an unchanged prefix. Recheck the web side under the row lock.
     if not d.word_pending or d.revision is distinct from (msg->>'appendRevision')::integer
        or expected is null or expected is distinct from (msg->>'base') or d.note=''
        or expected=msg->>'original' then return '"conflict"'; end if;
     if msg->>'tailKey' is not null and not exists (
       select from jsonb_array_elements(msg->'blocks') b where b->>'id'=msg->>'tailKey' and b->>'kind'='text'
       and length(b->>'text')>0 and starts_with(d.note,b->>'text')
     ) then return '"conflict"'; end if;
     perform public.ingest_personal_journal(msg);
     -- The original contains the old continuation. Replace it in place, preserving
     -- subsequent media, and keep delivery pending until the merged Word is installed.
     update public.personal_journal_days set word_digest=msg->>'original',web_original=false,
       edits=case when msg->>'tailKey' is null then '{}'::jsonb else jsonb_build_object(msg->>'tailKey',d.note) end,
       note=case when msg->>'tailKey' is null then d.note else '' end,
       revision=d.revision+1 where owner_id=owner and day=target;
     return '"rebased"';
   end if;
   if d.word_pending then return '"pending"'; end if;
   if expected is not distinct from (msg->>'original') then return '"ok"'; end if;
   perform public.ingest_personal_journal(msg);
   -- This Word snapshot already contains every acknowledged web edit.
   update public.personal_journal_days set edits='{}',note='',word_digest=msg->>'original',
     revision=case when d.original=msg->>'original' then revision+1 else revision end
     where owner_id=owner and day=target;
   return '"ok"';
 end if;
 raise exception 'unknown operation';
end;
$$;
revoke all on function public.sync_personal_journal_word(jsonb) from public,anon,authenticated;
grant execute on function public.sync_personal_journal_word(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
