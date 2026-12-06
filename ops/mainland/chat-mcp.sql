\set ON_ERROR_STOP on
begin;
create table if not exists public.personal_chat_mcp_grants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.personal_todo_workspace(owner_id),
  client_id text not null,
  categories text[] not null,
  offline boolean not null,
  code_hash text unique,
  challenge text not null,
  redirect_uri text not null,
  code_expires timestamptz not null,
  access_hash text unique,
  access_expires timestamptz,
  refresh_hash text unique,
  expires_at timestamptz not null
);
alter table public.personal_chat_mcp_grants enable row level security;
revoke all on public.personal_chat_mcp_grants from public, anon, authenticated;
grant select,insert,update,delete on public.personal_chat_mcp_grants to service_role;
notify pgrst,'reload schema';
commit;
