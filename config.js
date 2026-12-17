// ============================================================================
// Configuração do Calendário e Anotações
// ============================================================================
// Preencha com os dados dos SEUS projetos (passo a passo no README.md).
// Com os três valores vazios, o app roda em modo local: funciona sem conta,
// salvando só no navegador (localStorage), sem sincronizar entre aparelhos
// e sem Google Agenda/Tasks.
//
// ATENÇÃO — o que pode e o que NÃO pode ir para o repositório público:
//   * SUPABASE_ANON_KEY e GOOGLE_CLIENT_ID são valores públicos por desenho
//     (o navegador precisa deles). Quem protege os dados é o Row Level
//     Security (RLS) do Supabase e as origens autorizadas do Google.
//   * NUNCA coloque aqui a chave "service_role" do Supabase nem o
//     "client secret" do Google. Essas são secretas e dão acesso total.
// ============================================================================

window.APP_CONFIG = {
  // URL do projeto Supabase.
  // Onde pegar: painel do Supabase > seu projeto > Project Settings > API
  // > "Project URL". Exemplo de formato: "https://abcdefgh.supabase.co"
  SUPABASE_URL: "https://ttjhchhbhcaqkjkedzls.supabase.co",

  // Chave pública ("anon" / "publishable") do Supabase.
  // Onde pegar: painel do Supabase > seu projeto > Project Settings > API
  // > "Project API keys" > chave "anon" (public). NÃO use a "service_role".
  SUPABASE_ANON_KEY: "sb_publishable_8MLF1kGn3iWQ7MqSwoSFcA_crrub5wj",

  // Client ID do OAuth do Google (para Google Agenda e Google Tasks).
  // Onde pegar: Google Cloud Console > APIs e serviços > Credenciais >
  // ID do cliente OAuth 2.0 do tipo "Aplicativo da Web".
  // Exemplo de formato: "1234567890-abc123.apps.googleusercontent.com"
  // NÃO coloque aqui o "client secret" desse mesmo cliente.
  GOOGLE_CLIENT_ID: "369660016016-4i5v9mfngsl1a4n2nb8rr5ip24lvl0ek.apps.googleusercontent.com",
  GOOGLE_SERVER_SYNC: true,

  // Chave pública VAPID das notificações no navegador (Web Push).
  // É pública por desenho, como a anon key. A chave PRIVADA do par
  // fica só como secret VAPID_PRIVATE_KEY da Edge Function.
  VAPID_PUBLIC_KEY: "BEHxKvs0SlmClw1ntE3XzYTSFDMnvREb2juWbjI38jGvOPT0fWElWOnl8fW-p-Iz0juJHfPwI6paiHjrB1v-KlQ"
};
