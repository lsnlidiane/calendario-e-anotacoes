-- ============================================================================
-- LiDesigner — cron opcional da sincronização Google no servidor
-- ============================================================================
-- Rode UMA vez no SQL Editor do Supabase, DEPOIS de:
--   1. rodar supabase/schema.sql atualizado;
--   2. publicar a Edge Function google-sync;
--   3. cadastrar os secrets da função (incluindo CRON_SECRET).
--
-- Antes de rodar, troque os dois valores marcados abaixo:
--   * __PROJECT_URL__  -> URL do projeto, ex.: https://abcdefgh.supabase.co
--   * __CRON_SECRET__  -> o MESMO valor longo e aleatório do secret
--                         CRON_SECRET da Edge Function.
-- O segredo fica no Vault. Na fila do pg_net vai só uma assinatura HMAC
-- com validade de 5 minutos — nunca a service role nem o segredo puro.
-- Rodar de novo é seguro: atualiza os segredos do Vault e o agendamento.
-- ============================================================================

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists pgcrypto with schema extensions;

do $$
declare
  v_project_url text := '__PROJECT_URL__';
  v_cron_secret text := '__CRON_SECRET__';
  v_id uuid;
begin
  if v_project_url like '__%' or v_cron_secret like '__%' then
    raise exception 'Troque __PROJECT_URL__ e __CRON_SECRET__ antes de rodar.';
  end if;

  select id into v_id from vault.secrets where name = 'lidesigner_project_url';
  if v_id is null then
    perform vault.create_secret(v_project_url, 'lidesigner_project_url');
  else
    perform vault.update_secret(v_id, v_project_url);
  end if;

  select id into v_id from vault.secrets where name = 'lidesigner_cron_secret';
  if v_id is null then
    perform vault.create_secret(v_cron_secret, 'lidesigner_cron_secret');
  else
    perform vault.update_secret(v_id, v_cron_secret);
  end if;
end $$;

create or replace function public.lidesigner_google_sync_cron()
returns bigint
language plpgsql
security definer
set search_path = public, extensions, vault, net
as $$
declare
  v_url text;
  v_secret text;
  v_body text := '{"action":"cron"}';
  v_timestamp text := floor(extract(epoch from clock_timestamp()))::bigint::text;
  v_signature text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'lidesigner_project_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'lidesigner_cron_secret';
  if v_url is null or v_secret is null then
    raise exception 'Segredos do cron do LiDesigner não configurados no Vault.';
  end if;

  v_signature := encode(
    extensions.hmac(v_timestamp || '.' || v_body, v_secret, 'sha256'),
    'hex'
  );

  return net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/google-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-timestamp', v_timestamp,
      'x-cron-signature', v_signature
    ),
    body := v_body::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function public.lidesigner_google_sync_cron() from public, anon, authenticated;

-- A cada 5 minutos. A função só sincroniza contas vencidas/pendentes.
select cron.schedule(
  'lidesigner-google-sync',
  '*/5 * * * *',
  $$select public.lidesigner_google_sync_cron();$$
);
