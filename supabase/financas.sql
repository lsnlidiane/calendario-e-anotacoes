-- LiDesigner — Finanças
-- Rode uma vez no Supabase: SQL Editor > New query > cole tudo > Run.
-- Pode rodar de novo sem perder dados.
create table if not exists public.finance_records (
  owner_id   uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  id         text        not null,
  kind       text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (owner_id, id)
);
create index if not exists finance_records_sync on public.finance_records (owner_id, synced_at);

-- Marca a hora do servidor e ignora versão mais antiga que a já salva.
create or replace function public.finance_records_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists finance_records_stamp on public.finance_records;
create trigger finance_records_stamp before insert or update on public.finance_records
  for each row execute function public.finance_records_stamp();

-- Cada conta só enxerga e altera os próprios registros.
alter table public.finance_records enable row level security;
revoke all on public.finance_records from anon;
grant select, insert, update, delete on public.finance_records to authenticated;
drop policy if exists finance_records_dona on public.finance_records;
create policy finance_records_dona on public.finance_records for all to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
