-- LiDesigner — cópia de segurança diária na conta.
-- Todo dia às 3h10 (Brasília) guarda tudo que está em settings + as finanças.
-- Ficam as dos últimos 14 dias e uma por semana (segunda) até 60 dias.
-- Só a dona lê a própria cópia; o app não altera nem apaga, e o conector do Claude não vê.
create table if not exists public.copias (
  owner_id uuid not null references auth.users(id) on delete cascade,
  dia      date not null,
  dados    jsonb not null,
  financas jsonb not null default '[]'::jsonb,
  paginas  int not null default 0,
  tarefas  int not null default 0,
  criada   timestamptz not null default now(),
  primary key (owner_id, dia)
);
alter table public.copias enable row level security;
revoke all on public.copias from anon, authenticated;
grant select on public.copias to authenticated;
grant select, insert, update, delete on public.copias to service_role;
drop policy if exists copias_dona on public.copias;
create policy copias_dona on public.copias for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists sem_conector on public.copias;
create policy sem_conector on public.copias as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);

create or replace function public.fazer_copias() returns int
language plpgsql security definer set search_path = '' as $$
declare n int; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into public.copias (owner_id, dia, dados, financas, paginas, tarefas)
  select s.owner_id, hoje, s.data->'appState',
    coalesce((select jsonb_agg(f.data || jsonb_build_object('id', f.id, 'kind', f.kind)) from public.finance_records f where f.owner_id = s.owner_id), '[]'::jsonb),
    (select count(*) from jsonb_array_elements(coalesce(s.data#>'{appState,items}', '[]'::jsonb)) i where i->>'deletedAt' is null),
    (select count(*) from jsonb_array_elements(coalesce(s.data#>'{appState,tasks}', '[]'::jsonb)) t where t->>'deletedAt' is null)
  from public.settings s where jsonb_typeof(s.data->'appState') = 'object'
  on conflict (owner_id, dia) do nothing;
  get diagnostics n = row_count;
  -- Se os dados encolheram muito de repente, algo pode ter dado errado: não descarta as antigas.
  delete from public.copias c
  where c.dia < hoje - 14 and not (extract(isodow from c.dia) = 1 and c.dia >= hoje - 60)
    and coalesce((select pg_column_size(h.dados) from public.copias h where h.owner_id = c.owner_id and h.dia = hoje), 0) > pg_column_size(c.dados) * 0.6;
  return n;
end $$;
revoke all on function public.fazer_copias() from public, anon, authenticated;
select cron.schedule('copia-diaria', '10 6 * * *', 'select public.fazer_copias()');
