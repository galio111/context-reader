\set ON_ERROR_STOP on
begin;
create table if not exists public.research_nodes (
  id uuid primary key, owner_id uuid not null references public.personal_todo_workspace(owner_id),
  parent uuid references public.research_nodes(id), kind text not null check(kind in ('folder','pdf','docx')),
  name text not null check(length(trim(name)) between 1 and 240),
  article jsonb, created_at timestamptz not null default now(),
  check ((kind='folder') = (article is null))
);
create table if not exists public.research_entries (
  id uuid primary key, owner_id uuid not null references public.personal_todo_workspace(owner_id),
  paper uuid not null references public.research_nodes(id), kind text not null check(kind in ('note','word','chat')),
  data jsonb not null, created_at timestamptz not null default now()
);
create index if not exists research_entries_by_paper on public.research_entries(owner_id,paper,kind,created_at);
create table if not exists public.research_preferences (
  owner_id uuid primary key references public.personal_todo_workspace(owner_id), settings jsonb not null
);
-- Serialize structural edits before examining ancestry, including simultaneous reciprocal moves.
create or replace function public.research_place(p_owner uuid,p_id uuid,p_parent uuid,p_create boolean,p_name text,p_kind text,p_article jsonb)
returns void language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('research-library:' || p_owner::text,0));
  if not public.personal_todo_owner_active(p_owner) then raise exception 'denied'; end if;
  if p_parent is not null and not exists(select 1 from public.research_nodes where owner_id=p_owner and id=p_parent and kind='folder') then raise exception 'invalid parent'; end if;
  if exists(with recursive ancestors as (select id,parent from public.research_nodes where id=p_parent union all select n.id,n.parent from public.research_nodes n join ancestors a on n.id=a.parent) select 1 from ancestors where id=p_id) then raise exception 'folder cycle'; end if;
  if p_create then
    insert into public.research_nodes(id,owner_id,parent,name,kind,article) values(p_id,p_owner,p_parent,p_name,p_kind,p_article) on conflict(id) do nothing;
  else
    update public.research_nodes set parent=p_parent where id=p_id and owner_id=p_owner;
    if not found then raise exception 'missing item'; end if;
  end if;
end $$;
alter table public.research_nodes enable row level security;
alter table public.research_entries enable row level security;
alter table public.research_preferences enable row level security;
revoke all on public.research_nodes, public.research_entries, public.research_preferences from public,anon,authenticated;
revoke all on function public.research_place(uuid,uuid,uuid,boolean,text,text,jsonb) from public,anon,authenticated;
grant select,insert,update(parent,name) on public.research_nodes to service_role;
grant select,insert,delete on public.research_entries to service_role;
grant select,insert,update on public.research_preferences to service_role;
grant execute on function public.research_place(uuid,uuid,uuid,boolean,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
