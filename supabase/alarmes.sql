-- LiDesigner instalado: o celular consulta as tarefas com aviso mesmo com o app fechado.
-- O aparelho guarda um código aleatório; aqui fica só o resumo (hash) dele.
create table if not exists public.alarm_devices (
  token_hash   text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  label        text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists alarm_devices_owner_idx on public.alarm_devices (owner_id);
alter table public.alarm_devices enable row level security;
drop policy if exists alarm_devices_own on public.alarm_devices;
create policy alarm_devices_own on public.alarm_devices for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.alarm_devices from public, anon;
grant select, insert, update, delete on public.alarm_devices to authenticated;

-- Só leitura, só tarefas abertas com data e lembrete, só do dono do código. null = código desconhecido.
create or replace function public.alarm_tasks(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_out jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  update public.alarm_devices set last_seen_at = now()
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
   returning owner_id into v_owner;
  if v_owner is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', t->>'id', 't', left(coalesce(t->>'title', 'Tarefa'), 140),
           'due', left(t->>'due', 10), 'time', t->>'time', 'r', t->'reminders')), '[]'::jsonb)
    into v_out
    from public.settings s,
         jsonb_array_elements(case when jsonb_typeof(s.data->'appState'->'tasks') = 'array'
                                   then s.data->'appState'->'tasks' else '[]'::jsonb end) t
   where s.owner_id = v_owner
     and coalesce(t->>'status', '') <> 'completed' and coalesce(t->>'kanban', '') <> 'concluido'
     and t->>'deletedAt' is null
     and left(coalesce(t->>'due', ''), 10) between to_char(now() - interval '8 days', 'YYYY-MM-DD') and to_char(now() + interval '91 days', 'YYYY-MM-DD')
     and jsonb_typeof(t->'reminders') = 'array' and t->'reminders' <> '[]'::jsonb;
  return v_out;
end $$;
revoke all on function public.alarm_tasks(text) from public;
grant execute on function public.alarm_tasks(text) to anon, authenticated;
