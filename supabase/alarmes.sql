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

-- Aplicativo 1.2 em diante: tarefas e também eventos com aviso. A repetição é calculada no aparelho.
create or replace function public.alarm_items(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_tasks jsonb; v_events jsonb;
begin
  v_tasks := public.alarm_tasks(p_token);
  if v_tasks is null then return null; end if;
  select owner_id into v_owner from public.alarm_devices where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select coalesce(jsonb_agg(jsonb_build_object('id', e.v->>'id', 't', left(coalesce(e.v->>'title', 'Evento'), 140),
           'at', left(e.start_at, 16), 'all', coalesce(e.v->>'allDay', 'false') = 'true', 'rec', e.rec, 'r', e.v->'reminders',
           'x', (select jsonb_agg(right(k.key, 10)) from jsonb_each_text(e.stage) k
                  where k.value = 'concluido' and left(k.key, -11) = e.v->>'id'))), '[]'::jsonb)
    into v_events
    from (select t as v, coalesce(t->>'startAt', left(t->>'date', 10) || 'T' || coalesce(t->>'startTime', t->>'time', '00:00')) as start_at,
                 case jsonb_typeof(t->'recurrence') when 'string' then t->>'recurrence' when 'object' then t->'recurrence'->>'freq' end as rec,
                 case when jsonb_typeof(s.data->'appState'->'settings'->'eventStage') = 'object'
                      then s.data->'appState'->'settings'->'eventStage' else '{}'::jsonb end as stage
            from public.settings s,
                 jsonb_array_elements(case when jsonb_typeof(s.data->'appState'->'events') = 'array'
                                           then s.data->'appState'->'events' else '[]'::jsonb end) t
           where s.owner_id = v_owner and t->>'deletedAt' is null
             and jsonb_typeof(t->'reminders') = 'array' and t->'reminders' <> '[]'::jsonb) e
   where e.rec in ('daily','diaria','weekly','semanal','monthly','mensal','yearly')
      or left(e.start_at, 10) between to_char(now() - interval '2 days', 'YYYY-MM-DD') and to_char(now() + interval '32 days', 'YYYY-MM-DD');
  return jsonb_build_object('tasks', v_tasks, 'events', v_events);
end $$;
revoke all on function public.alarm_items(text) from public;
grant execute on function public.alarm_items(text) to anon, authenticated;
