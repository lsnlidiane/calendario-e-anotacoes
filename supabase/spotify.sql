-- LiDesigner — ligação com o Spotify. Só as funções do servidor leem esta tabela:
-- RLS ligado e nenhuma regra de acesso para quem está logado.
create table if not exists public.spotify_links (
  owner_id   uuid        primary key references auth.users(id) on delete cascade,
  refresh    text,
  access     text,
  expires_at timestamptz,
  state      text unique,
  verifier   text,
  state_at   timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.spotify_links enable row level security;
revoke all on public.spotify_links from anon, authenticated;
grant select, insert, update, delete on public.spotify_links to service_role;
