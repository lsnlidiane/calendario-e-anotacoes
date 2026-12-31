/* Listas de compras compartilhadas entre as duas pessoas da casa (juntas.js). Migração compras_casa, 31/12/2026.
   Só entram aqui as listas que alguém escolheu compartilhar. Sem DELETE para o app: apagar é marca na linha. */
create table if not exists public.compras_casa (
  casa_owner uuid not null references public.casa(owner_id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  kind text not null check (kind in ('lista','item')),
  data jsonb not null check (pg_column_size(data) < 400000),
  updated_at timestamptz not null,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (casa_owner, id)
);
create index if not exists compras_casa_sync on public.compras_casa (casa_owner, synced_at, id);
alter table public.compras_casa enable row level security;
revoke all on public.compras_casa from anon, authenticated;
grant select, insert, update on public.compras_casa to authenticated;
grant select, insert, update, delete on public.compras_casa to service_role;
create policy compras_casa_duas on public.compras_casa for all to authenticated
  using (exists (select 1 from public.casa c where c.owner_id = compras_casa.casa_owner and c.active and (select auth.uid()) in (c.owner_id, c.member_id)))
  with check (exists (select 1 from public.casa c where c.owner_id = compras_casa.casa_owner and c.active and (select auth.uid()) in (c.owner_id, c.member_id)));
create policy sem_conector on public.compras_casa as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
create or replace function public.compras_casa_stamp() returns trigger language plpgsql set search_path = '' as $$
begin if tg_op = 'UPDATE' and new.updated_at < old.updated_at then return null; end if; new.synced_at := clock_timestamp(); return new; end $$;
create trigger compras_casa_stamp before insert or update on public.compras_casa for each row execute function public.compras_casa_stamp();
