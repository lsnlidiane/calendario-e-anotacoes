-- ============================================================================
-- Calendário e Anotações — esquema do banco (Supabase / Postgres)
-- ============================================================================
-- Como usar: no painel do Supabase, abra "SQL Editor", cole este arquivo
-- inteiro e clique em "Run". Pode rodar de novo sem apagar dados: as tabelas
-- usam "create table if not exists" e as políticas são recriadas.
--
-- Modelo de segurança:
--   * Toda tabela tem dono (owner_id) e Row Level Security (RLS) ativado.
--   * Cada pessoa só enxerga/altera as próprias linhas
--     (auth.uid() = owner_id), para select/insert/update/delete.
--   * A tabela "shares" NÃO tem leitura pública direta. Quem recebe um link
--     de compartilhamento lê apenas pela função get_shared_page(token),
--     que devolve o retrato (snapshot) da página se o link estiver válido.
--   * A chave "anon" do Supabase é pública por desenho; quem protege os
--     dados é o RLS abaixo. NUNCA coloque a chave "service_role" no site.
-- ============================================================================

create extension if not exists pgcrypto;  -- gen_random_uuid()

-- ----------------------------------------------------------------------------
-- Função utilitária: mantém updated_at sempre atualizado
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- profiles — perfil de cada pessoa cadastrada (1 linha por usuário)
-- id é o próprio id do usuário no Supabase Auth; owner_id repete esse valor
-- para manter o mesmo padrão de políticas das outras tabelas.
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  owner_id     uuid not null references auth.users (id) on delete cascade,
  email        text,
  display_name text,
  avatar_url   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_owner_eh_o_proprio_usuario check (owner_id = id),
  constraint profiles_id_owner_unique unique (id, owner_id)
);

-- ----------------------------------------------------------------------------
-- bases — bancos de dados estilo Notion (propriedades, visualizações e
-- modelos ficam em jsonb, espelhando a estrutura do app)
-- ----------------------------------------------------------------------------
create table if not exists public.bases (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  name        text not null default 'Sem título',
  color       text,
  icon        text,
  properties  jsonb not null default '[]'::jsonb,  -- [{id,name,type,options...}]
  views       jsonb not null default '[]'::jsonb,  -- tabela/quadro/galeria/lista/calendário
  templates   jsonb not null default '[]'::jsonb,  -- modelos de página da base
  sort_order  double precision not null default 0,
  deleted_at  timestamptz,                         -- lixeira (null = ativo)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint bases_id_owner_unique unique (id, owner_id)
);

-- ----------------------------------------------------------------------------
-- items — páginas e registros: página livre, linha de base, matéria, tarefa
-- ou evento local. "blocks" guarda os blocos da página (texto, títulos,
-- listas, checklist, toggle, citação, divisor etc.) em jsonb.
-- deleted_at preenchido = item na lixeira (restaurável).
-- ----------------------------------------------------------------------------
create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  base_id     uuid,                                -- null = página livre
  parent_id   uuid,                                -- subpágina de outra página
  title       text not null default '',
  body        text not null default '',            -- texto corrido / busca
  blocks      jsonb not null default '[]'::jsonb,  -- [{id,type,text,level,checked,color,children...}]
  icon        text,
  cover       text,                                -- URL de imagem ou nome/hex de cor
  color       text,                                -- cor da página/linha (paleta pastel)
  status      text,                                -- ex.: a fazer, em andamento, concluído
  item_date   timestamptz,                         -- data principal (prazo/evento)
  tags        text[] not null default '{}',
  props       jsonb not null default '{}'::jsonb,  -- valores das propriedades da base
  pinned      boolean not null default false,
  width       text,                                -- largura da página (normal/ampla)
  small_text  boolean not null default false,
  sort_order  double precision not null default 0,
  deleted_at  timestamptz,                         -- lixeira (null = ativo)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint items_id_owner_unique unique (id, owner_id),
  -- Chaves compostas garantem que base/página-mãe sejam do mesmo dono:
  constraint items_base_do_mesmo_dono
    foreign key (base_id, owner_id) references public.bases (id, owner_id) on delete set null (base_id),
  constraint items_pai_do_mesmo_dono
    foreign key (parent_id, owner_id) references public.items (id, owner_id) on delete set null (parent_id)
);

-- ----------------------------------------------------------------------------
-- relations — ligações entre páginas (grafo estilo Obsidian e propriedades
-- de relação das bases)
-- ----------------------------------------------------------------------------
create table if not exists public.relations (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  from_item_id uuid not null,
  to_item_id   uuid not null,
  kind         text not null default 'link',  -- link, relation, mention...
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint relations_id_owner_unique unique (id, owner_id),
  constraint relations_origem_do_mesmo_dono
    foreign key (from_item_id, owner_id) references public.items (id, owner_id) on delete cascade,
  constraint relations_destino_do_mesmo_dono
    foreign key (to_item_id, owner_id) references public.items (id, owner_id) on delete cascade,
  constraint relations_sem_duplicar unique (owner_id, from_item_id, to_item_id, kind),
  constraint relations_sem_auto_ligacao check (from_item_id <> to_item_id)
);

-- ----------------------------------------------------------------------------
-- attachments — arquivos e links anexados a uma página
-- (url externa ou caminho no Supabase Storage)
-- ----------------------------------------------------------------------------
create table if not exists public.attachments (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  item_id      uuid not null,
  kind         text not null default 'link',  -- link, image, file...
  name         text,
  url          text,
  storage_path text,
  mime_type    text,
  size_bytes   bigint,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint attachments_id_owner_unique unique (id, owner_id),
  constraint attachments_item_do_mesmo_dono
    foreign key (item_id, owner_id) references public.items (id, owner_id) on delete cascade
);

-- ----------------------------------------------------------------------------
-- whiteboards — quadros brancos (elementos do canvas em jsonb);
-- item_id opcional quando o quadro vive dentro de uma página
-- ----------------------------------------------------------------------------
create table if not exists public.whiteboards (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  item_id    uuid,
  name       text not null default 'Quadro sem título',
  elements   jsonb not null default '[]'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whiteboards_id_owner_unique unique (id, owner_id),
  constraint whiteboards_item_do_mesmo_dono
    foreign key (item_id, owner_id) references public.items (id, owner_id) on delete set null (item_id)
);

-- ----------------------------------------------------------------------------
-- Revisões espaçadas com questões
-- review_sets: conjunto de questões de uma matéria/página
-- review_questions: questões do conjunto
-- review_attempts: tentativas/respostas e pontuação
-- review_topic_states: estado do espaçamento por tema (intervalo, erros)
-- review_requests: pedidos de novas questões (processados depois)
-- ----------------------------------------------------------------------------
create table if not exists public.review_sets (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id) on delete cascade,
  item_id        uuid,
  item_title     text,
  title          text not null default 'Revisão',
  source         text,                          -- origem das questões
  status         text not null default 'pendente',
  due_date       timestamptz,
  question_count integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint review_sets_id_owner_unique unique (id, owner_id),
  constraint review_sets_item_do_mesmo_dono
    foreign key (item_id, owner_id) references public.items (id, owner_id) on delete set null (item_id)
);

create table if not exists public.review_questions (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  set_id        uuid not null,
  topic         text,
  stem          text not null default '',        -- enunciado
  options       jsonb not null default '[]'::jsonb,  -- alternativas ["...", "..."]
  correct_index integer,
  explanation   text,
  difficulty    text,
  sort_order    double precision not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint review_questions_id_owner_unique unique (id, owner_id),
  constraint review_questions_set_do_mesmo_dono
    foreign key (set_id, owner_id) references public.review_sets (id, owner_id) on delete cascade
);

create table if not exists public.review_attempts (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  set_id        uuid not null,
  score         numeric,                        -- acertos ou nota da tentativa
  total         integer,                        -- total de questões respondidas
  answers       jsonb not null default '[]'::jsonb,
  topic_results jsonb not null default '{}'::jsonb,  -- acertos/erros por tema
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint review_attempts_id_owner_unique unique (id, owner_id),
  constraint review_attempts_set_do_mesmo_dono
    foreign key (set_id, owner_id) references public.review_sets (id, owner_id) on delete cascade
);

create table if not exists public.review_topic_states (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  item_id       uuid,
  topic         text not null,
  interval_days numeric not null default 1,     -- espaçamento atual (dias)
  due_date      timestamptz,
  errors        integer not null default 0,
  successes     integer not null default 0,
  state         jsonb not null default '{}'::jsonb,  -- histórico extra do tema
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint review_topic_states_id_owner_unique unique (id, owner_id),
  constraint review_topic_states_item_do_mesmo_dono
    foreign key (item_id, owner_id) references public.items (id, owner_id) on delete cascade,
  constraint review_topic_states_sem_duplicar unique (owner_id, item_id, topic)
);

create table if not exists public.review_requests (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id) on delete cascade,
  item_id        uuid,
  status         text not null default 'pendente',
  focus_topics   jsonb not null default '[]'::jsonb,  -- temas para focar (erros)
  question_count integer not null default 15,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint review_requests_id_owner_unique unique (id, owner_id),
  constraint review_requests_item_do_mesmo_dono
    foreign key (item_id, owner_id) references public.items (id, owner_id) on delete set null (item_id)
);

-- ----------------------------------------------------------------------------
-- inbox_items — caixa de entrada: capturas rápidas aguardando organização
-- ----------------------------------------------------------------------------
create table if not exists public.inbox_items (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  title        text not null default '',
  body         text not null default '',
  kind         text not null default 'nota',    -- nota, tarefa, evento, link...
  status       text not null default 'pendente', -- pendente, processado, descartado
  source       text,
  payload      jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint inbox_items_id_owner_unique unique (id, owner_id)
);

-- ----------------------------------------------------------------------------
-- settings — preferências do app (1 linha por pessoa): ordem das abas,
-- seções do Início, visualização do calendário, tema claro/escuro,
-- "salvar visualização" etc., tudo dentro de "data"
-- ----------------------------------------------------------------------------
create table if not exists public.settings (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint settings_id_owner_unique unique (id, owner_id),
  constraint settings_uma_linha_por_dono unique (owner_id)
);

-- ----------------------------------------------------------------------------
-- google_mirror — espelho local do Google Agenda/Tasks (calendários, eventos,
-- listas, tarefas e fila de escritas), 1 linha por objeto espelhado.
-- "data" guarda o objeto como veio do Google; "kind" diz o tipo.
-- ----------------------------------------------------------------------------
create table if not exists public.google_mirror (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  kind        text not null,   -- calendar, event, task_list, task, write_queue, sync_state
  external_id text not null,   -- id do objeto no Google (ou chave da fila/estado)
  data        jsonb not null default '{}'::jsonb,
  synced_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint google_mirror_id_owner_unique unique (id, owner_id),
  constraint google_mirror_sem_duplicar unique (owner_id, kind, external_id)
);

-- ----------------------------------------------------------------------------
-- shares — links de compartilhamento somente leitura.
-- "snapshot" é o retrato da página no momento de compartilhar/atualizar:
--   { "title": "...", "icon": "...", "cover": "...", "color": "...",
--     "properties": [{"name": "...", "value": "..."}],
--     "blocks": [{"type": "text|heading1|heading2|heading3|bulleted_list|
--                  numbered_list|checklist|toggle|quote|callout|code|divider",
--                  "text": "...", "checked": false, "color": "...",
--                  "children": [ ...blocos do toggle... ]}],
--     "updatedAt": "2026-01-01T00:00:00Z" }
-- Quem tem o link lê SÓ esse retrato, pela função get_shared_page abaixo.
-- ----------------------------------------------------------------------------
create table if not exists public.shares (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  item_id    uuid not null,
  token      text not null unique,              -- segredo do link (?t=TOKEN)
  snapshot   jsonb not null default '{}'::jsonb,
  expires_at timestamptz,                       -- null = sem prazo
  revoked    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shares_id_owner_unique unique (id, owner_id),
  constraint shares_item_do_mesmo_dono
    foreign key (item_id, owner_id) references public.items (id, owner_id) on delete cascade,
  constraint shares_token_comprido check (char_length(token) >= 20)
);

-- ----------------------------------------------------------------------------
-- Índices úteis (consultas sempre filtram por dono primeiro)
-- ----------------------------------------------------------------------------
create index if not exists bases_owner_idx            on public.bases (owner_id, sort_order);
create index if not exists items_owner_idx            on public.items (owner_id, updated_at desc);
create index if not exists items_owner_base_idx       on public.items (owner_id, base_id);
create index if not exists items_owner_parent_idx     on public.items (owner_id, parent_id);
create index if not exists items_owner_date_idx       on public.items (owner_id, item_date);
create index if not exists items_owner_status_idx     on public.items (owner_id, status);
create index if not exists items_lixeira_idx          on public.items (owner_id, deleted_at) where deleted_at is not null;
create index if not exists items_tags_idx             on public.items using gin (tags);
create index if not exists relations_owner_from_idx   on public.relations (owner_id, from_item_id);
create index if not exists relations_owner_to_idx     on public.relations (owner_id, to_item_id);
create index if not exists attachments_owner_item_idx on public.attachments (owner_id, item_id);
create index if not exists whiteboards_owner_idx      on public.whiteboards (owner_id, updated_at desc);
create index if not exists review_sets_owner_due_idx  on public.review_sets (owner_id, due_date);
create index if not exists review_sets_owner_item_idx on public.review_sets (owner_id, item_id);
create index if not exists review_questions_set_idx   on public.review_questions (owner_id, set_id, sort_order);
create index if not exists review_attempts_set_idx    on public.review_attempts (owner_id, set_id, created_at desc);
create index if not exists review_topic_due_idx       on public.review_topic_states (owner_id, due_date);
create index if not exists review_requests_owner_idx  on public.review_requests (owner_id, status);
create index if not exists inbox_owner_status_idx     on public.inbox_items (owner_id, status, created_at desc);
create index if not exists google_mirror_owner_kind_idx on public.google_mirror (owner_id, kind);
create index if not exists shares_owner_item_idx      on public.shares (owner_id, item_id);
-- shares.token já tem índice pela restrição "unique".

-- ----------------------------------------------------------------------------
-- Row Level Security: cada pessoa só acessa as próprias linhas.
-- Sem política para o papel anon: visitante sem login não lê tabela nenhuma
-- (a única porta pública é a função get_shared_page, mais abaixo).
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.bases enable row level security;
alter table public.items enable row level security;
alter table public.relations enable row level security;
alter table public.attachments enable row level security;
alter table public.whiteboards enable row level security;
alter table public.review_sets enable row level security;
alter table public.review_questions enable row level security;
alter table public.review_attempts enable row level security;
alter table public.review_topic_states enable row level security;
alter table public.review_requests enable row level security;
alter table public.inbox_items enable row level security;
alter table public.settings enable row level security;
alter table public.google_mirror enable row level security;
alter table public.shares enable row level security;

drop policy if exists "profiles_select_proprio" on public.profiles;
create policy "profiles_select_proprio" on public.profiles for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "profiles_insert_proprio" on public.profiles;
create policy "profiles_insert_proprio" on public.profiles for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "profiles_update_proprio" on public.profiles;
create policy "profiles_update_proprio" on public.profiles for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "profiles_delete_proprio" on public.profiles;
create policy "profiles_delete_proprio" on public.profiles for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "bases_select_proprio" on public.bases;
create policy "bases_select_proprio" on public.bases for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "bases_insert_proprio" on public.bases;
create policy "bases_insert_proprio" on public.bases for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "bases_update_proprio" on public.bases;
create policy "bases_update_proprio" on public.bases for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "bases_delete_proprio" on public.bases;
create policy "bases_delete_proprio" on public.bases for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "items_select_proprio" on public.items;
create policy "items_select_proprio" on public.items for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "items_insert_proprio" on public.items;
create policy "items_insert_proprio" on public.items for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "items_update_proprio" on public.items;
create policy "items_update_proprio" on public.items for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "items_delete_proprio" on public.items;
create policy "items_delete_proprio" on public.items for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "relations_select_proprio" on public.relations;
create policy "relations_select_proprio" on public.relations for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "relations_insert_proprio" on public.relations;
create policy "relations_insert_proprio" on public.relations for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "relations_update_proprio" on public.relations;
create policy "relations_update_proprio" on public.relations for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "relations_delete_proprio" on public.relations;
create policy "relations_delete_proprio" on public.relations for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "attachments_select_proprio" on public.attachments;
create policy "attachments_select_proprio" on public.attachments for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "attachments_insert_proprio" on public.attachments;
create policy "attachments_insert_proprio" on public.attachments for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "attachments_update_proprio" on public.attachments;
create policy "attachments_update_proprio" on public.attachments for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "attachments_delete_proprio" on public.attachments;
create policy "attachments_delete_proprio" on public.attachments for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "whiteboards_select_proprio" on public.whiteboards;
create policy "whiteboards_select_proprio" on public.whiteboards for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "whiteboards_insert_proprio" on public.whiteboards;
create policy "whiteboards_insert_proprio" on public.whiteboards for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "whiteboards_update_proprio" on public.whiteboards;
create policy "whiteboards_update_proprio" on public.whiteboards for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "whiteboards_delete_proprio" on public.whiteboards;
create policy "whiteboards_delete_proprio" on public.whiteboards for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "review_sets_select_proprio" on public.review_sets;
create policy "review_sets_select_proprio" on public.review_sets for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "review_sets_insert_proprio" on public.review_sets;
create policy "review_sets_insert_proprio" on public.review_sets for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "review_sets_update_proprio" on public.review_sets;
create policy "review_sets_update_proprio" on public.review_sets for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "review_sets_delete_proprio" on public.review_sets;
create policy "review_sets_delete_proprio" on public.review_sets for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "review_questions_select_proprio" on public.review_questions;
create policy "review_questions_select_proprio" on public.review_questions for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "review_questions_insert_proprio" on public.review_questions;
create policy "review_questions_insert_proprio" on public.review_questions for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "review_questions_update_proprio" on public.review_questions;
create policy "review_questions_update_proprio" on public.review_questions for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "review_questions_delete_proprio" on public.review_questions;
create policy "review_questions_delete_proprio" on public.review_questions for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "review_attempts_select_proprio" on public.review_attempts;
create policy "review_attempts_select_proprio" on public.review_attempts for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "review_attempts_insert_proprio" on public.review_attempts;
create policy "review_attempts_insert_proprio" on public.review_attempts for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "review_attempts_update_proprio" on public.review_attempts;
create policy "review_attempts_update_proprio" on public.review_attempts for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "review_attempts_delete_proprio" on public.review_attempts;
create policy "review_attempts_delete_proprio" on public.review_attempts for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "review_topic_states_select_proprio" on public.review_topic_states;
create policy "review_topic_states_select_proprio" on public.review_topic_states for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "review_topic_states_insert_proprio" on public.review_topic_states;
create policy "review_topic_states_insert_proprio" on public.review_topic_states for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "review_topic_states_update_proprio" on public.review_topic_states;
create policy "review_topic_states_update_proprio" on public.review_topic_states for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "review_topic_states_delete_proprio" on public.review_topic_states;
create policy "review_topic_states_delete_proprio" on public.review_topic_states for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "review_requests_select_proprio" on public.review_requests;
create policy "review_requests_select_proprio" on public.review_requests for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "review_requests_insert_proprio" on public.review_requests;
create policy "review_requests_insert_proprio" on public.review_requests for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "review_requests_update_proprio" on public.review_requests;
create policy "review_requests_update_proprio" on public.review_requests for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "review_requests_delete_proprio" on public.review_requests;
create policy "review_requests_delete_proprio" on public.review_requests for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "inbox_items_select_proprio" on public.inbox_items;
create policy "inbox_items_select_proprio" on public.inbox_items for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "inbox_items_insert_proprio" on public.inbox_items;
create policy "inbox_items_insert_proprio" on public.inbox_items for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "inbox_items_update_proprio" on public.inbox_items;
create policy "inbox_items_update_proprio" on public.inbox_items for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "inbox_items_delete_proprio" on public.inbox_items;
create policy "inbox_items_delete_proprio" on public.inbox_items for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "settings_select_proprio" on public.settings;
create policy "settings_select_proprio" on public.settings for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "settings_insert_proprio" on public.settings;
create policy "settings_insert_proprio" on public.settings for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "settings_update_proprio" on public.settings;
create policy "settings_update_proprio" on public.settings for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "settings_delete_proprio" on public.settings;
create policy "settings_delete_proprio" on public.settings for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "google_mirror_select_proprio" on public.google_mirror;
create policy "google_mirror_select_proprio" on public.google_mirror for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "google_mirror_insert_proprio" on public.google_mirror;
create policy "google_mirror_insert_proprio" on public.google_mirror for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "google_mirror_update_proprio" on public.google_mirror;
create policy "google_mirror_update_proprio" on public.google_mirror for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "google_mirror_delete_proprio" on public.google_mirror;
create policy "google_mirror_delete_proprio" on public.google_mirror for delete to authenticated using (auth.uid() = owner_id);

drop policy if exists "shares_select_proprio" on public.shares;
create policy "shares_select_proprio" on public.shares for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "shares_insert_proprio" on public.shares;
create policy "shares_insert_proprio" on public.shares for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "shares_update_proprio" on public.shares;
create policy "shares_update_proprio" on public.shares for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "shares_delete_proprio" on public.shares;
create policy "shares_delete_proprio" on public.shares for delete to authenticated using (auth.uid() = owner_id);

-- Permissões de tabela para quem fez login (o RLS acima filtra as linhas);
-- anon não recebe permissão em tabela nenhuma, inclusive em shares.
revoke all on public.profiles from anon;
revoke all on public.bases from anon;
revoke all on public.items from anon;
revoke all on public.relations from anon;
revoke all on public.attachments from anon;
revoke all on public.whiteboards from anon;
revoke all on public.review_sets from anon;
revoke all on public.review_questions from anon;
revoke all on public.review_attempts from anon;
revoke all on public.review_topic_states from anon;
revoke all on public.review_requests from anon;
revoke all on public.inbox_items from anon;
revoke all on public.settings from anon;
revoke all on public.google_mirror from anon;
revoke all on public.shares from anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.bases to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, insert, update, delete on public.relations to authenticated;
grant select, insert, update, delete on public.attachments to authenticated;
grant select, insert, update, delete on public.whiteboards to authenticated;
grant select, insert, update, delete on public.review_sets to authenticated;
grant select, insert, update, delete on public.review_questions to authenticated;
grant select, insert, update, delete on public.review_attempts to authenticated;
grant select, insert, update, delete on public.review_topic_states to authenticated;
grant select, insert, update, delete on public.review_requests to authenticated;
grant select, insert, update, delete on public.inbox_items to authenticated;
grant select, insert, update, delete on public.settings to authenticated;
grant select, insert, update, delete on public.google_mirror to authenticated;
grant select, insert, update, delete on public.shares to authenticated;

-- ----------------------------------------------------------------------------
-- Trigger updated_at em todas as tabelas
-- ----------------------------------------------------------------------------
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists bases_set_updated_at on public.bases;
create trigger bases_set_updated_at before update on public.bases for each row execute function public.set_updated_at();
drop trigger if exists items_set_updated_at on public.items;
create trigger items_set_updated_at before update on public.items for each row execute function public.set_updated_at();
drop trigger if exists relations_set_updated_at on public.relations;
create trigger relations_set_updated_at before update on public.relations for each row execute function public.set_updated_at();
drop trigger if exists attachments_set_updated_at on public.attachments;
create trigger attachments_set_updated_at before update on public.attachments for each row execute function public.set_updated_at();
drop trigger if exists whiteboards_set_updated_at on public.whiteboards;
create trigger whiteboards_set_updated_at before update on public.whiteboards for each row execute function public.set_updated_at();
drop trigger if exists review_sets_set_updated_at on public.review_sets;
create trigger review_sets_set_updated_at before update on public.review_sets for each row execute function public.set_updated_at();
drop trigger if exists review_questions_set_updated_at on public.review_questions;
create trigger review_questions_set_updated_at before update on public.review_questions for each row execute function public.set_updated_at();
drop trigger if exists review_attempts_set_updated_at on public.review_attempts;
create trigger review_attempts_set_updated_at before update on public.review_attempts for each row execute function public.set_updated_at();
drop trigger if exists review_topic_states_set_updated_at on public.review_topic_states;
create trigger review_topic_states_set_updated_at before update on public.review_topic_states for each row execute function public.set_updated_at();
drop trigger if exists review_requests_set_updated_at on public.review_requests;
create trigger review_requests_set_updated_at before update on public.review_requests for each row execute function public.set_updated_at();
drop trigger if exists inbox_items_set_updated_at on public.inbox_items;
create trigger inbox_items_set_updated_at before update on public.inbox_items for each row execute function public.set_updated_at();
drop trigger if exists settings_set_updated_at on public.settings;
create trigger settings_set_updated_at before update on public.settings for each row execute function public.set_updated_at();
drop trigger if exists google_mirror_set_updated_at on public.google_mirror;
create trigger google_mirror_set_updated_at before update on public.google_mirror for each row execute function public.set_updated_at();
drop trigger if exists shares_set_updated_at on public.shares;
create trigger shares_set_updated_at before update on public.shares for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Perfil automático: ao cadastrar um usuário no Supabase Auth, cria a linha
-- correspondente em public.profiles.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, owner_id, email, display_name, avatar_url)
  values (
    new.id,
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Leitura pública de página compartilhada — ÚNICA porta sem login.
-- Recebe o token do link e devolve o snapshot somente se o link existir,
-- não estiver revogado e não estiver expirado. Caso contrário, devolve null
-- (a página share.html mostra "link inválido, expirado ou revogado" sem
-- revelar qual dos casos aconteceu).
-- security definer: a função roda com permissão do dono da função para poder
-- ler "shares" sem abrir select público na tabela.
-- ----------------------------------------------------------------------------
create or replace function public.get_shared_page(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select s.snapshot
  from public.shares as s
  where s.token = p_token
    and s.revoked = false
    and (s.expires_at is null or s.expires_at > now())
  limit 1;
$$;

revoke all on function public.get_shared_page(text) from public;
grant execute on function public.get_shared_page(text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- Sincronização Google no servidor (Edge Function google-sync)
-- ----------------------------------------------------------------------------
-- Revisão otimista do estado inteiro: cliente e servidor nunca sobrescrevem
-- um ao outro em silêncio. Qualquer mudança em settings.data incrementa.
alter table public.settings
  add column if not exists state_revision bigint not null default 0;

create or replace function public.bump_settings_revision()
returns trigger
language plpgsql
as $$
begin
  if new.data is distinct from old.data then
    new.state_revision := coalesce(old.state_revision, 0) + 1;
  else
    new.state_revision := coalesce(old.state_revision, 0);
  end if;
  return new;
end;
$$;

drop trigger if exists settings_bump_revision on public.settings;
create trigger settings_bump_revision
  before update on public.settings
  for each row execute function public.bump_settings_revision();

-- Credenciais Google: refresh/access tokens SOMENTE criptografados
-- (AES-GCM, chave em secret da Edge Function). RLS ligado e nenhuma
-- política/grant para anon/authenticated: o navegador não lê nem escreve
-- nesta tabela. Só a Edge Function, com service role/secret key, acessa.
create table if not exists public.google_credentials (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  google_sub text,
  google_email text,
  scopes text not null default '',
  encrypted_refresh_token text not null,
  refresh_token_iv text not null,
  encrypted_access_token text,
  access_token_iv text,
  access_token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  last_refresh_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Cursores incrementais, trava entre execuções e saúde da sincronização.
-- Também sem acesso do cliente; o painel recebe só um resumo da função.
create table if not exists public.google_sync_state (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  calendar_cursors jsonb not null default '{}'::jsonb,
  task_cursors jsonb not null default '{}'::jsonb,
  last_sync_at timestamptz,
  last_success_at timestamptz,
  last_error_code text,
  last_error_at timestamptz,
  consecutive_failures integer not null default 0,
  next_attempt_at timestamptz,
  lock_token text,
  lock_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Fila persistente de saída. Uma criação genuína tem client_mutation_id
-- estável e só pode existir uma vez por conta; edição/exclusão são
-- coalescidas por objeto do Google. Espelho/importação/sem origem nunca
-- entra como create (trava anti-fantasma também no servidor).
create table if not exists public.google_outbox (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('event', 'task')),
  operation text not null check (operation in ('create', 'update', 'delete')),
  local_id text,
  client_mutation_id text,
  google_id text,
  payload jsonb not null default '{}'::jsonb,
  payload_hash text,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'done', 'held', 'failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error_code text,
  claimed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_outbox_create_tem_mutacao
    check (operation <> 'create' or client_mutation_id is not null),
  constraint google_outbox_update_delete_tem_google_id
    check (operation = 'create' or google_id is not null)
);

create unique index if not exists google_outbox_create_unico
  on public.google_outbox (owner_id, client_mutation_id)
  where operation = 'create' and client_mutation_id is not null;
create unique index if not exists google_outbox_update_delete_unico
  on public.google_outbox (owner_id, kind, google_id, operation)
  where operation in ('update', 'delete') and google_id is not null;
create index if not exists google_outbox_devidos_idx
  on public.google_outbox (owner_id, status, next_attempt_at, created_at);
create index if not exists google_sync_state_devidos_idx
  on public.google_sync_state (next_attempt_at, last_success_at);

alter table public.google_credentials enable row level security;
alter table public.google_sync_state enable row level security;
alter table public.google_outbox enable row level security;

-- Sem políticas para anon/authenticated de propósito.
revoke all on public.google_credentials from public, anon, authenticated;
revoke all on public.google_sync_state from public, anon, authenticated;
revoke all on public.google_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.google_credentials to service_role;
grant select, insert, update, delete on public.google_sync_state to service_role;
grant select, insert, update, delete on public.google_outbox to service_role;

drop trigger if exists google_credentials_set_updated_at on public.google_credentials;
create trigger google_credentials_set_updated_at before update on public.google_credentials
  for each row execute function public.set_updated_at();
drop trigger if exists google_sync_state_set_updated_at on public.google_sync_state;
create trigger google_sync_state_set_updated_at before update on public.google_sync_state
  for each row execute function public.set_updated_at();
drop trigger if exists google_outbox_set_updated_at on public.google_outbox;
create trigger google_outbox_set_updated_at before update on public.google_outbox
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Notificações no navegador (Web Push)
-- ----------------------------------------------------------------------------
-- Uma linha por aparelho/navegador inscrito. O cliente só enxerga e mexe nas
-- próprias assinaturas (RLS por dono); o envio é feito pela Edge Function
-- google-sync (cron de 5 em 5 min) com service role.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (owner_id, endpoint)
);
create index if not exists push_subscriptions_owner_idx
  on public.push_subscriptions (owner_id);

-- Deduplicação de envios: um lembrete só é enviado uma vez por aparelho.
-- Sem acesso do cliente; só a Edge Function (service role) lê/escreve.
create table if not exists public.push_sent (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  dedupe_key text not null,
  endpoint text not null,
  sent_at timestamptz not null default now(),
  unique (owner_id, dedupe_key, endpoint)
);
create index if not exists push_sent_owner_sent_idx
  on public.push_sent (owner_id, sent_at);

alter table public.push_subscriptions enable row level security;
alter table public.push_sent enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using (owner_id = auth.uid());
drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated using (owner_id = auth.uid());

revoke all on public.push_subscriptions from public, anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

-- push_sent: nenhuma política para anon/authenticated de propósito.
revoke all on public.push_sent from public, anon, authenticated;
grant select, insert, update, delete on public.push_sent to service_role;

drop trigger if exists push_subscriptions_set_updated_at on public.push_subscriptions;
create trigger push_subscriptions_set_updated_at before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

-- Fim do esquema.
