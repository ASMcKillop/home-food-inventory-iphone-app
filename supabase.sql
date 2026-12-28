-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
create table public.records (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);

create index records_updated on public.records (owner, updated_at);

create function public.touch_record() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger records_touch before insert or update on public.records
  for each row execute function public.touch_record();

-- Each signed-in account can see and change only its own rows.
alter table public.records enable row level security;
create policy "own rows" on public.records for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update on public.records to authenticated;
revoke all on public.records from anon;
