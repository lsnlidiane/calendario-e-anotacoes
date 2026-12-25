# LiDesigner — versão pública

**LiDesigner** é um app pessoal de anotações e calendário em português, estilo Notion + Obsidian:
páginas com blocos, bases de dados relacionáveis, grafo de conexões, quadros
brancos, revisões espaçadas com questões, caixa de entrada, lixeira e
integração com Google Agenda e Google Tasks.

Ele funciona em três níveis, e você escolhe até onde quer ir:

1. **Sem conta (local)** — só abrir o site: tudo fica salvo no navegador
   (`localStorage`), naquele aparelho. Nada sai do seu computador/celular.
2. **Com Supabase (grátis)** — login com e-mail/senha ou Google, dados
   sincronizados entre aparelhos e links de compartilhamento somente leitura.
3. **Com Google configurado** — além do login, o app lê e escreve no seu
   Google Agenda e Google Tasks (eventos, tarefas e lembretes de verdade).
4. **Com sincronização no servidor (recomendado)** — uma Edge Function do
   Supabase guarda a chave de renovação do Google criptografada e sincroniza
   sozinha ao modificar, ao abrir e a cada 5 minutos pelo cron, mesmo com o
   app fechado. É isso que acaba com os avisos de erro e com reconectar toda
   hora: falha temporária só entra na fila e tenta de novo em silêncio.

## Arquitetura

| Peça | Serviço | Papel |
| --- | --- | --- |
| Site (HTML/CSS/JS puro, sem build) | **GitHub Pages** (grátis) | Hospeda `index.html`, `share.html`, `cloud.js` e `config.js` |
| Banco de dados + login | **Supabase** (plano grátis) | Postgres com Row Level Security: cada pessoa só acessa os próprios dados |
| Agenda e tarefas | **Google Calendar API + Google Tasks API** | Eventos/tarefas reais da conta Google de quem fez login |
| Sincronização automática | **Supabase Edge Function + cron** | `google-sync` renova o acesso no servidor, com fila, retry e leitura incremental |

Arquivos do repositório:

```
index.html            estrutura da página e início do app
app.css               todo o visual (claro e escuro)
core.js               dados, regras, gravação e cópias automáticas
ui.js                 menus, janelas, navegação, busca e arrastar
editor.js             páginas e blocos
views.js              início, agenda, tarefas, bases, quadros, mapa, revisões
fin.js                finanças e bancos (Pluggy)
cofre.js              cofre de senhas, criptografado no aparelho
share.html            página pública somente leitura de um link compartilhado
cloud.js              login/sincronização Supabase + Google Agenda/Tarefas
config.js             suas chaves públicas (Supabase + Google) — ver abaixo
config.example.js     modelo comentado do config.js
supabase/financas.sql tabela das finanças e do cofre (rodar uma vez)
supabase/functions/pluggy-sync/index.ts  leitura dos bancos pela Pluggy
supabase/schema.sql   esquema completo do banco (tabelas, RLS, função de compartilhamento)
supabase/functions/google-sync/index.ts  sincronização Google no servidor
supabase/google-sync-cron.sql            cron opcional de 5 em 5 minutos
supabase/config.toml                     verify_jwt da função (valida no código)
README.md             este arquivo
```

O banco espelha o app: `profiles`, `bases`, `items` (páginas/registros, com
`deleted_at` para a lixeira), `relations` (grafo), `attachments`,
`whiteboards`, `review_sets`, `review_questions`, `review_attempts`,
`review_topic_states`, `review_requests`, `inbox_items`, `settings`,
`google_mirror` (espelho do Google Agenda/Tasks em `jsonb`) e `shares`
(links somente leitura). Todas têm `id` uuid, `owner_id`, `created_at` e
`updated_at`, com RLS ativado e políticas por dono
(`auth.uid() = owner_id`) para ler, inserir, atualizar e apagar.

**Compartilhamento:** ao compartilhar uma página, o app grava em `shares` um
retrato dela (`snapshot` em `jsonb`) com um `token` secreto, prazo opcional
(`expires_at`) e botão de revogar (`revoked`). Quem recebe o link
`share.html?t=TOKEN` não lê a tabela diretamente — a única porta pública é a
função `get_shared_page(p_token)`, que devolve o retrato somente se o link
existir, não estiver revogado e não estiver expirado. Formato do retrato:

```json
{
  "title": "Título da página",
  "icon": "📚",
  "cover": "https://…/capa.jpg",
  "color": "blue",
  "properties": [{ "name": "Status", "value": "Em andamento", "color": "yellow" }],
  "blocks": [
    { "type": "heading1", "text": "Seção" },
    { "type": "text", "text": "Texto com **negrito** e *itálico*." },
    { "type": "checklist", "text": "Tarefa feita", "checked": true },
    { "type": "toggle", "text": "Tópico recolhível", "children": [
      { "type": "bulleted_list", "text": "Item dentro do tópico" }
    ] },
    { "type": "quote", "text": "Uma citação." },
    { "type": "divider" }
  ],
  "updatedAt": "2026-01-01T12:00:00Z"
}
```

Tipos de bloco aceitos na página compartilhada: `text`, `heading1`,
`heading2`, `heading3`, `bulleted_list`, `numbered_list`, `checklist`,
`toggle` (com `children`), `quote`, `callout`, `code` e `divider`. Cores de
conteúdo usam a paleta pastel estilo Notion (`gray`, `brown`, `orange`,
`yellow`, `green`, `blue`, `purple`, `pink`, `red` — ou os nomes em
português) no campo `color`/`bgColor` do bloco ou da propriedade.

---

## Passo a passo

### 0. Testar local, sem conta (opcional, 1 minuto)

Na pasta do projeto:

```bash
python3 -m http.server 8000
```

Abra <http://localhost:8000>. Com o `config.js` vazio, o app roda em modo
local. Para encerrar, `Ctrl+C` no terminal.

### 1. Criar o projeto no Supabase (grátis)

1. Entre em <https://supabase.com> e crie uma conta (pode ser com o GitHub).
2. Clique em **New project**, escolha um nome (ex.: `calendario-e-anotacoes`),
   defina uma senha forte para o banco (guarde num gerenciador de senhas —
   ela **não** vai para o repositório) e a região mais perto de você.
3. Aguarde o projeto terminar de ser criado.

### 2. Criar as tabelas (rodar o `schema.sql`)

1. No painel do projeto, abra **SQL Editor** (menu lateral) > **New query**.
2. Cole o conteúdo inteiro de [`supabase/schema.sql`](supabase/schema.sql) e
   clique em **Run**.
3. Confira em **Table Editor** se as tabelas apareceram (`items`, `bases`,
   `shares` etc.). Rodar o arquivo de novo é seguro: ele não apaga dados.

### 3. Pegar a URL e a chave pública do Supabase

1. No painel, abra **Project Settings** (engrenagem) > **API**.
2. Copie **Project URL** (formato `https://abcdefgh.supabase.co`) — é o
   `SUPABASE_URL`.
3. Em **Project API keys**, copie a chave **`anon`** (`public`) — é o
   `SUPABASE_ANON_KEY`. **Não** copie a `service_role` (ver avisos abaixo).

### 4. Ativar o login no Supabase Auth

1. No painel, abra **Authentication** > **Providers** (ou **Sign In / Providers**).
2. **Email**: deixe ativado (login com e-mail e senha). Se quiser entrar sem
   confirmar e-mail durante os testes, desligue “Confirm email” — mas, para
   uso real, manter a confirmação é mais seguro.
3. **Google** (opcional, mas recomendado): ative o provedor Google. Ele pede
   um **Client ID** e um **Client secret** do Google — você cria os dois no
   passo 5 e cola **só aqui no painel do Supabase** (o secret nunca vai para
   o repositório). Nesta mesma tela o Supabase mostra a **Callback URL**
   (formato `https://abcdefgh.supabase.co/auth/v1/callback`): copie, ela é
   usada no passo 5.
4. Ainda em **Authentication**, abra **URL Configuration**:
   - **Site URL**: a URL final do seu site no GitHub Pages
     (ex.: `https://seu-usuario.github.io/calendario-e-anotacoes/`).
   - **Redirect URLs**: adicione a URL do GitHub Pages e
     `http://localhost:8000/**` (para testar local com login).

### 5. Criar o projeto no Google Cloud e o Client ID OAuth

Necessário para o login com Google e para o Google Agenda/Tasks.

> **Login único:** o botão **Entrar com Google** pede numa só autorização a
> conta do app + Google Agenda + Google Tasks. Não existe botão separado de
> "conectar agenda" no uso normal: depois de autorizar uma vez, a
> sincronização é automática e o acesso ao Google é renovado em silêncio.

1. Entre em <https://console.cloud.google.com> e crie um projeto novo
   (ex.: `calendario-e-anotacoes`).
2. Ative as APIs: menu **APIs e serviços** > **Biblioteca**, busque e clique
   em **Ativar** para **Google Calendar API** e para **Google Tasks API**.
3. Configure a tela de consentimento: **APIs e serviços** > **Tela de
   permissão OAuth** (OAuth consent screen):
   - Tipo de usuário: **Externo**.
   - Nome do app, e-mail de suporte e e-mail do desenvolvedor: os seus.
   - Em **Escopos**, adicione os de Agenda e Tarefas
     (`.../auth/calendar` e `.../auth/tasks`).
   - Em **Usuários de teste**, adicione o seu próprio e-mail do Google
     (enquanto o app estiver em modo de teste, só esses e-mails conseguem
     autorizar — para uso pessoal, isso basta).
4. Crie a credencial: **APIs e serviços** > **Credenciais** >
   **Criar credenciais** > **ID do cliente OAuth**:
   - Tipo de aplicativo: **Aplicativo da Web**.
   - **Origens JavaScript autorizadas** (sem barra no final):
     - `https://seu-usuario.github.io` (a origem do GitHub Pages)
     - `http://localhost:8000` (testes locais)
   - **URIs de redirecionamento autorizados**:
     - a **Callback URL** do Supabase copiada no passo 4
       (`https://abcdefgh.supabase.co/auth/v1/callback`)
5. Ao salvar, o Google mostra o **Client ID** e o **Client secret**:
   - **Client ID** → vai para o `GOOGLE_CLIENT_ID` do `config.js` (é público)
     e também para o provedor Google no Supabase (passo 4.3).
   - **Client secret** → vai **somente** para o provedor Google no painel do
     Supabase. Nunca para o repositório, nunca para o `config.js`.

> Se você pular o Google por enquanto, deixe `GOOGLE_CLIENT_ID` vazio: o app
> continua funcionando local e com Supabase (sem login), só sem
> Agenda/Tasks e sem o botão “Entrar com Google”.

### 6. Preencher o `config.js`

Edite o `config.js` na raiz do projeto (o `config.example.js` explica cada
campo):

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://abcdefgh.supabase.co",
  SUPABASE_ANON_KEY: "eyJ…(chave anon)",
  GOOGLE_CLIENT_ID: "1234567890-abc123.apps.googleusercontent.com",
};
```

### 7. Publicar no GitHub Pages (grátis)

1. Crie um repositório **público** no GitHub (ex.: `calendario-e-anotacoes`) e
   envie os arquivos do projeto para a branch `main`
   (`index.html`, `share.html`, `app.css`, `core.js`, `ui.js`, `editor.js`, `views.js`, `fin.js`, `cloud.js`, `config.js`, `config.example.js`,
   `supabase/schema.sql`, `README.md`).
2. No repositório, abra **Settings** > **Pages**.
3. Em **Build and deployment** > **Source**, escolha **Deploy from a branch**;
   branch **`main`**, pasta **`/ (root)`**, e clique em **Save**.
4. Aguarde um ou dois minutos. O site fica em
   `https://seu-usuario.github.io/calendario-e-anotacoes/`.
5. Confira se essa URL é a mesma que você colocou na **Site URL** do Supabase
   (passo 4.4) e se a origem `https://seu-usuario.github.io` está nas
   **Origens JavaScript autorizadas** do Google (passo 5.4).

Para testar antes de publicar (ou depois de cada mudança), rode local:

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

### 8. Sincronização Google no servidor (recomendado, uma vez só)

Sem isto, o navegador sincroniza em silêncio quando o app está aberto. Com
isto, o servidor sincroniza sozinho — inclusive com o app fechado — e a
autorização do Google não fica vencendo na sua frente.

**O que a Muse pode fazer por você, com você logada:** rodar o SQL, criar e
publicar a função no painel do Supabase, cadastrar os nomes dos secrets,
configurar o cron e testar. **Só você** cola os valores secretos nas telas
do Supabase/Google e aprova a tela do Google — segredo nunca vai para o chat
nem para o GitHub.

1. **Banco:** rode `supabase/schema.sql` de novo no **SQL Editor** do
   Supabase. É idempotente (pode rodar quantas vezes quiser) e **não apaga
   dados**. Ele cria `google_credentials`, `google_sync_state` e
   `google_outbox`, todas com RLS e **sem acesso do navegador** — só a
   função, com a chave de serviço do próprio Supabase, enxerga essas tabelas.
2. **Google Cloud:** nada novo se o passo 5 já foi feito. As APIs Calendar e
   Tasks ficam ativadas e a origem JavaScript
   `https://seu-usuario.github.io` continua a mesma. A ativação usa popup e
   entrega um código de uso único ao servidor, então **não** precisa de nova
   URI de redirecionamento.
3. **Secrets da função** — Supabase > **Edge Functions** > **Secrets**
   (ou `supabase secrets set`). Cadastre:
   - `GOOGLE_CLIENT_ID` — o mesmo Client ID público do `config.js`;
   - `GOOGLE_CLIENT_SECRET` — o segredo do mesmo cliente OAuth (o que já foi
     colado no provedor Google do Supabase). Cole só nesta tela;
   - `GOOGLE_TOKEN_ENCRYPTION_KEY` — chave aleatória de 32 bytes em base64,
     por exemplo a saída de `openssl rand -base64 32`. É ela que criptografa
     a chave de renovação do Google no banco. Guarde uma cópia fora do app:
     se ela se perder, basta ativar a sincronização de novo;
   - `CRON_SECRET` — valor longo e aleatório, por exemplo a saída de
     `openssl rand -hex 32` (o mesmo valor vai no passo do cron);
   - `APP_ORIGINS` — `https://seu-usuario.github.io,http://localhost:8000`.
   Não cadastre `SUPABASE_URL`, chave anon/publishable nem service
   role/secret key: o Supabase injeta essas variáveis na função sozinho.
4. **Publicar a função:**
   - Pela CLI: `supabase functions deploy google-sync --no-verify-jwt`
     (o `supabase/config.toml` já traz `verify_jwt = false`, porque a função
     valida o login do usuário e a assinatura do cron no próprio código);
   - Ou pelo painel: **Edge Functions** > **Deploy a new function**, nome
     `google-sync`, cole o conteúdo de
     `supabase/functions/google-sync/index.ts` e desative a verificação JWT
     da plataforma para esta função.
5. **Cron (para sincronizar com o app fechado):** abra
   `supabase/google-sync-cron.sql`, troque `__PROJECT_URL__` pela URL do
   projeto e `__CRON_SECRET__` pelo mesmo valor do secret `CRON_SECRET`, e
   rode no SQL Editor. Ele guarda os valores no Vault e agenda a função a
   cada 5 minutos com assinatura HMAC — a chave de serviço nunca entra na
   fila do cron. Sem cron, o servidor ainda sincroniza ao abrir e a cada
   modificação.
6. **Ativar no app:** entre com Google, toque na nuvem e em **Ativar
   sincronização automática**. Aprove Agenda e Tarefas na tela do Google uma
   vez. Pronto: depois disso não precisa conectar de novo; o navegador só
   mostra a bolinha discreta de estado. Se um dia o Google revogar o acesso,
   o app avisa uma única vez e o mesmo botão reativa.

Segurança, em resumo: o navegador nunca vê refresh token nem client secret;
a chave de renovação fica criptografada (AES-GCM) numa tabela sem acesso do
cliente; cada conta só sincroniza os próprios dados; item importado, espelho
do Google ou sem origem confirmada nunca é reenviado — só sobe o que você
criou no app, uma vez, com fila e tentativa automática em caso de falha.



### 9. Notificações no navegador (Web Push, opcional)

Os lembretes que você coloca nas tarefas e eventos chegam como notificação
do navegador, mesmo com o app fechado. O envio sai da **mesma** Edge
Function `google-sync`, no mesmo cron de 5 em 5 minutos — não precisa de
função nem agendamento novos.

1. **Banco:** rode `supabase/schema.sql` de novo no SQL Editor (idempotente,
   não apaga dados). Ele cria `push_subscriptions` (uma linha por aparelho,
   RLS por conta) e `push_sent` (deduplicação, sem acesso do navegador).
2. **Secrets da função** — Supabase > **Edge Functions** > **Secrets**.
   Cadastre o par VAPID:
   - `VAPID_PUBLIC_KEY` — a mesma chave pública que está no `config.js`
     (ela é pública por desenho);
   - `VAPID_PRIVATE_KEY` — a chave privada do par. Cole só nesta tela;
     nunca vai para o GitHub nem para o chat. Para gerar um par novo:
     qualquer gerador VAPID P-256 (pública = ponto não comprimido de
     65 bytes em base64url; privada = escalar de 32 bytes em base64url).
     Se trocar o par, atualize também `VAPID_PUBLIC_KEY` no `config.js` e
     reative as notificações nos aparelhos.
   - `VAPID_SUBJECT` (opcional) — `mailto:voce@exemplo.com` ou a URL do
     app; sem ele, usa a primeira origem de `APP_ORIGINS`.
3. **Republicar a função** `google-sync` (mesmo passo 4 do item 8), para ela
   passar a enviar também as notificações no cron que já existe.
4. **Ativar no aparelho:** abra o app logada, toque na nuvem (ou
   **Configurações > Notificações**) e em **Ativar notificações neste
   aparelho**; aceite a permissão do navegador. **Testar notificação**
   mostra uma na hora. Cada aparelho ativa por conta própria; tocar na
   notificação abre o app direto na tarefa/evento/página.

Só vão lembretes do tipo **Notificação** (os de e-mail continuam com o
Google Agenda). Assinatura de aparelho que some (404/410 do serviço de
push) é apagada sozinha, e cada lembrete é enviado uma única vez por
aparelho.

---

### 10. Finanças

1. No Supabase, abra **SQL Editor > New query**, cole
   [`supabase/financas.sql`](supabase/financas.sql) e clique em **Run**.
2. Pronto: os lançamentos passam a sincronizar entre aparelhos. Sem esse
   passo, a seção funciona, mas só no aparelho em que você lançou.

Os lançamentos ficam em tabela própria (`finance_records`), com RLS por
conta, e nunca entram nos links de compartilhamento. Extratos entram por
arquivo OFX ou CSV exportado do banco.

### 11. Bancos pela Pluggy (só leitura, uso pessoal)

1. Em <https://passport.pluggy.ai>, autorize seus bancos e crie o acesso em
   **Acesso via API**. Guarde Client ID, Client Secret e o itemId de cada banco.
2. No Supabase, publique a função `pluggy-sync` com o conteúdo de
   `supabase/functions/pluggy-sync/index.ts` e a verificação de JWT desligada
   (a função confere o login e só responde ao e-mail da dona).
3. Em **Secrets**: `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`,
   `PLUGGY_ITEM_IDS` (separados por vírgula), `OWNER_EMAIL` e `APP_ORIGINS`.
4. No app: **Finanças > Contas > Conectar**.

### 12. Cofre de senhas

Os itens são criptografados no aparelho (AES-GCM 256) com uma chave protegida
pela senha-mestra (PBKDF2, 600 mil rodadas). A senha-mestra e o código de
recuperação nunca são gravados nem enviados. Perder os dois significa perder
o conteúdo do cofre.

---

## Paridade de funções com o app original

Legenda: ✅ funciona · — não se aplica/não funciona nesse nível ·
“com Supabase” inclui tudo que já funciona sem conta, mais sincronização e
login; “com Google” inclui tudo isso, mais Agenda/Tasks reais.

| Função | Sem conta (local) | Com Supabase | Com Google configurado |
| --- | :---: | :---: | :---: |
| Início em quadrantes (seções abertas, reordenáveis/ocultáveis) | ✅ | ✅ | ✅ |
| Páginas e blocos (texto, títulos, listas, checklist, toggle `>`, citação, divisor…) | ✅ | ✅ | ✅ |
| Menu `/` para inserir blocos | ✅ | ✅ | ✅ |
| Menu de ações (botão direito / toque: cor, duplicar, apagar…) | ✅ | ✅ | ✅ |
| Bases de dados com **Filtrar** e edição inline | ✅ | ✅ | ✅ |
| Cor da linha pelo status (paleta pastel) | ✅ | ✅ | ✅ |
| Calendário em 3 dias / semana / mês | ✅ (itens locais) | ✅ (itens sincronizados) | ✅ (+ eventos do Google Agenda) |
| Tarefas e Kanban | ✅ (tarefas locais) | ✅ (sincronizadas) | ✅ (+ Google Tasks) |
| Lembretes estilo Google | — | — | ✅ (notificações do Google Agenda/Tasks) |
| Grafo de conexões estilo Obsidian | ✅ | ✅ | ✅ |
| Quadros brancos (na lista e dentro da página) | ✅ | ✅ | ✅ |
| Temas `@` (menções/ligações entre páginas) | ✅ | ✅ | ✅ |
| Link “Abrir notas da matéria” | ✅ | ✅ | ✅ |
| Revisões espaçadas com questões (foco nos erros) | ✅ | ✅ | ✅ |
| Caixa de entrada | ✅ | ✅ | ✅ |
| Lixeira (restaurar/apagar de vez) | ✅ | ✅ | ✅ |
| Salvar visualização (só ícone; volta como você deixou) | ✅ | ✅ | ✅ |
| Voltar só com a seta | ✅ | ✅ | ✅ |
| Tema claro/escuro | ✅ | ✅ | ✅ |
| Login e sincronização entre aparelhos | — | ✅ | ✅ |
| Compartilhar página só-visualização (`share.html?t=…`) | — | ✅ | ✅ |
| Criar evento/tarefa direto no Google (bloco vivo ligado à nota) | — | — | ✅ |

Notas honestas sobre os limites de cada nível:

- **Sem conta**, os dados vivem só naquele navegador: limpar os dados do
  site apaga tudo, e não há como compartilhar link nem sincronizar. Faça
  exportação/backup pelo próprio app de tempos em tempos.
- **Com Supabase**, o plano grátis tem limites de tamanho e pode pausar o
  projeto após um período sem uso (basta abrir o painel e restaurar). Para
  uso pessoal, costuma sobrar.
- **Com Google**, enquanto a tela de consentimento estiver em modo de
  teste, só os e-mails listados como usuários de teste autorizam o acesso —
  ideal para uso próprio. Publicar o app para qualquer pessoa exige passar
  pela verificação do Google.

## Avisos de segurança

- **A chave `anon` do Supabase é pública — e tudo bem.** Ela só identifica o
  projeto; quem protege os dados é o Row Level Security do `schema.sql`
  (cada pessoa só acessa as linhas com o próprio `owner_id`). O mesmo vale
  para o `GOOGLE_CLIENT_ID`: o Google só aceita pedidos vindos das origens
  que você autorizou.
- **Nunca coloque no repositório** (nem no `config.js`, nem em commit
  “rapidinho”): a chave **`service_role`** do Supabase (ela ignora o RLS e
  dá acesso total ao banco), o **`client secret`** do Google, a senha do
  banco do Supabase ou qualquer senha sua. Se algo assim vazar, troque a
  chave na hora no painel do serviço — apagar o commit não basta.
- **Não publique dados pessoais.** O repositório é público: nada de notas,
  exportações, capturas de tela com conteúdo seu ou arquivos de backup
  dentro dele. Seus dados moram no Supabase (protegidos por login) e no seu
  navegador — não no GitHub.
- **Links de compartilhamento são como uma chave:** quem tem o link vê o
  retrato da página. Use prazo de validade quando fizer sentido e revogue o
  link se ele vazar. O retrato só muda quando você compartilhar/atualizar de
  novo — editar a página não altera um link já enviado.
- Mantenha o RLS ativado em qualquer tabela nova que criar, seguindo o mesmo
  padrão de políticas por dono do `schema.sql`.

## Publicação: subir a versão do cache (obrigatório)

A cada publicação, suba a mesma versão (ex.: `20261218-1700-sw`) em:
`sw.js` (`VERSION`), `cloud.js` (`SW_VERSION`) e os `?v=` do
`index.html` (registro do SW, `config.js`, `cloud.js`, manifest).
Sem isso, o navegador não percebe a versão nova e abre a antiga na
primeira carga. O service worker é network-first sem cache HTTP
(`no-store`) para HTML/JS, limpa caches antigos, assume na hora
(`skipWaiting` + `clients.claim`) e a página recarrega uma vez
quando um SW novo assume.
