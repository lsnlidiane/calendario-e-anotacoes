-- LiDesigner — conta de casa: uma dona e uma convidada dividem as Finanças.
-- Pode rodar de novo sem perder nada. O Cofre (kind 'vault') nunca entra.
create table if not exists public.casa (
  owner_id     uuid primary key references auth.users (id) on delete cascade,
  owner_name   text not null,
  member_id    uuid unique references auth.users (id) on delete set null,
  member_email text not null unique check (member_email = lower(member_email)),
  member_name  text not null,
  active       boolean not null default true,
  joined_at    timestamptz,
  created_at   timestamptz not null default now()
);
alter table public.casa enable row level security;
revoke all on public.casa from public, anon, authenticated;
grant select on public.casa to authenticated;
grant update (active) on public.casa to authenticated;
grant select on public.casa to service_role;
drop policy if exists casa_ver on public.casa;
create policy casa_ver on public.casa for select to authenticated
  using (owner_id = (select auth.uid()) or member_id = (select auth.uid()));
drop policy if exists casa_mudar on public.casa;
create policy casa_mudar on public.casa for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists sem_conector on public.casa;
create policy sem_conector on public.casa as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);

-- A convidada lê e edita as Finanças da dona, menos o Cofre.
drop policy if exists finance_records_casa on public.finance_records;
create policy finance_records_casa on public.finance_records for all to authenticated
  using (kind <> 'vault' and exists (select 1 from public.casa c where c.owner_id = finance_records.owner_id and c.member_id = (select auth.uid()) and c.active))
  with check (kind <> 'vault' and exists (select 1 from public.casa c where c.owner_id = finance_records.owner_id and c.member_id = (select auth.uid()) and c.active));

-- Quem sou eu na casa. Na primeira entrada, liga a conta ao convite pelo e-mail confirmado.
create or replace function public.minha_casa() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); m text; r public.casa;
begin
  if u is null or (auth.jwt() ->> 'client_id') is not null then return null; end if;
  select lower(email) into m from auth.users where id = u and email_confirmed_at is not null;
  update public.casa set member_id = u, joined_at = now()
   where member_id is null and active and member_email = m and owner_id <> u;
  select * into r from public.casa where owner_id = u or member_id = u limit 1;
  if r.owner_id is null then return null; end if;
  return jsonb_build_object('owner', r.owner_id, 'role', case when r.owner_id = u then 'dona' else 'convidada' end,
    'owner_name', r.owner_name, 'member_name', r.member_name, 'member_email', r.member_email,
    'active', r.active, 'joined', r.member_id is not null);
end $$;
revoke all on function public.minha_casa() from public, anon;
grant execute on function public.minha_casa() to authenticated;

-- Porteiro: conta nova só com Google e só para o e-mail convidado.
create or replace function public.so_convidados(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if event -> 'user' -> 'app_metadata' ->> 'provider' = 'google' and exists (
    select 1 from public.casa where active and member_id is null
      and member_email = lower(event -> 'user' ->> 'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Este app é particular.'));
end $$;
revoke all on function public.so_convidados(jsonb) from public, anon, authenticated;
grant execute on function public.so_convidados(jsonb) to supabase_auth_admin;
