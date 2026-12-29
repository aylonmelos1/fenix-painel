# Plano de reestruturação do backend do fenix-painel

**Objetivo.** Qualquer pessoa ou agente (Aylon, Helena e o resto do DTD) deve conseguir achar, depurar e mudar o backend sem se perder. Antes disso, é preciso tirar do caminho os bugs que estão abertos.

**Regra de ouro.** A estrutura muda e o comportamento não. Cada PR mexe numa coisa só e deixa os testes passando. Correção de bug e refatoração nunca vão no mesmo PR.

---

## Fase 0 · Arrumar o que está aberto (antes de mexer em código)

| Item | Ação |
|---|---|
| PR #1 (CI: typecheck, testes, build) | Rodar de novo em cima do `main` atual e juntar ao `main`. Vira a rede de segurança de todas as fases. |
| PR #3 (trava "sem comentários") | Fechar. Ele reprova qualquer PR que mova código com comentário, então travaria a refatoração. Reavaliar depois da Fase 7. |
| PR #4 | Fechar e apagar a branch. É uma cópia do #5 com uma senha de teste no histórico. |
| PR #5 | Não juntar inteiro. Reaproveitar só o commit da correção do token (`2ddb5d3`) dentro do PR 1c. Fechar depois. |
| PR #6 | Fechar. O diagnóstico perde o sentido depois do 1c. Se ainda for preciso, refazer na estrutura nova. |
| Branches `legacy`, `legacy-redacted-fields`, `retry-fresh-token`, `version-env-fallback` | Apagar. |
| Branch `feat/certificate-expiry-webhook` | **Decisão do Aylon.** Recomendação: revisar, abrir o PR e juntar antes da Fase 3. |
| Agentes do DTD | Ficam pausados no `server/` até a Fase 7. |

## Fase 1 · Correções urgentes (3 PRs pequenos, cada um com teste)

**1a. Segurança.** `GET/PUT/DELETE /api/settings/ai` (`server/index.ts:4578-4591`) não exigem login. Qualquer pessoa que alcance o servidor troca ou apaga a chave da OpenAI.
- Correção: adicionar `requireSession`.
- Teste: sem sessão a resposta é 401, e com sessão a rota funciona.

**1b. Os testes gravam no banco real.** O caminho `process.cwd()/data` está fixo no código (`server/store.ts:8`). Por isso os testes gravaram a versão de teste `2.19.2` em `data/fenix-painel.sqlite`.
- Correção: aceitar uma variável `DATA_DIR` e fazer os testes usarem uma pasta temporária.
- Teste: depois de `npm test`, `data/` continua igual.

**1c. Descoberta da versão do Fenix.** É o problema que os agentes não resolveram.
- O que foi medido em 10/12/2026:
  - O Fenix publicou a versão **3.0.0** (bundle `app.215a4ed9.js`, de 09/12 às 17:13 UTC).
  - A leitura do bundle no código funciona e acha `3.0.0`. O defeito não está aí.
- A causa provável (deduzida, não medida em produção) tem três partes:
  1. O painel só procura a versão nova **depois** que o Fenix recusa o login. O primeiro login sempre manda a versão velha.
  2. A tentativa seguinte reaproveita o token do hCaptcha, que só vale uma vez. Por isso o resultado é um 401 genérico.
  3. A busca da versão usa o mesmo endereço do proxy (`FENIX_BASE_URL`). Mas o Worker só repassa `/api/v1/*` (`docs/OPERATIONS-LTS.md:26`). Com o proxy ligado, a página e o bundle nunca são encontrados, e a versão nunca é atualizada.
- Por que as tentativas anteriores falharam: todas corrigiam o que acontece **depois** da recusa. Nenhuma questionou **quando** a busca roda nem **de onde** ela lê.
- Correção:
  - Buscar a versão **antes** do primeiro login, com o cache de 15 minutos que já existe.
  - Ler a página e o bundle sempre da origem oficial `fenix.cbm.ba.gov.br`, que é pública e estática, e nunca do proxy.
  - Manter a resposta 428 ("refaça o hCaptcha") do #5 como reserva.
- Testes:
  - Com o proxy configurado, a detecção devolve `3.0.0` vindo do bundle oficial.
  - O primeiro `POST /authenticate` já leva `3.0.0`, e só há um POST.
- Prova real (precisa do Aylon):
  - Conferir se o `.env` de produção (`/opt/fenix-painel`) tem `FENIX_FRONTEND_VERSION` fixo. Se tiver, remover.
  - Fazer **um login real** depois do deploy. É a única etapa que não dá para provar sem credenciais.

### Status da Fase 0 e da Fase 1 (10/12/2026)
- Entraram no `main`: #1 (CI), #7 (1b), #8 (1a), #10, #9 (1c) e #3 (trava de comentários). Os PRs #4, #5 e #6 foram fechados, com o código guardado nas tags `backup/*`.
- O `main` só aceita merge com estas checagens verdes: `validate` e `no-comments / validate`. A branch também precisa estar atualizada.
- O deploy em produção (dedicado, `/opt/fenix-painel`) foi feito no commit `cc79929`. O login real funcionou.
- **Correção do diagnóstico:**
  - Produção **usa** o proxy (`fenix.abaincendio.com.br`). A configuração real fica em `/etc/fenix-painel.env`, não em `.env`.
  - O dedicado **não alcança** `fenix.cbm.ba.gov.br` (timeout, provavelmente bloqueio geográfico). A leitura automática da versão falha lá.
  - Isso foi resolvido pela 1d: `FENIX_FRONTEND_VERSION` não está mais fixo em produção e a versão é detectada sozinha pelo proxy.

**1d. Leitura da versão pelo proxy (feita, PR #12).**
- No Worker `~/fenix-mcp/cloudflare/fenix-upstream-proxy`, repassar também `GET /` e `GET /js/app.*.js`, que são públicos e só de leitura.
- No painel, ler a versão pela origem do proxy, com o token, quando o proxy estiver configurado. Sem proxy, ler da origem oficial.
- A prova precisa rodar **no dedicado**: a detecção devolve `source: "bundle"`.

**1e. Contas acompanhadas com sessão vencida tentam de novo para sempre (feita, PR #14).**
- `fenix-linked:*` gera um 401 a cada minuto.
- Correção: marcar a conta como "sessão expirada", parar de sincronizar e pedir um novo login. É o que já acontece com a conta principal.

## Fase 2 · Rede de segurança: travar o comportamento das ~113 rotas

Hoje só cerca de 15 rotas têm teste HTTP, nas suítes de conexões e de reautenticação.

- **Teste de fumaça das rotas.** Ele sobe o servidor real com um Fenix e um Odoo falsos, usando o formato que já existe em `server/fenix-primary-reauth.test.ts`. Chama cada rota e grava o status e o formato da resposta: com sessão, sem sessão e com entrada inválida.
- **Testes de caracterização para as 5 rotas gigantes:** `drafts/submit`, `drafts/verify-submission`, `project-details`, `fenix-action` e `create-edit-draft`.
- Nenhum código muda de lugar nesta fase.

## Fase 3 · `server/core/` (a base que todo módulo usa)

```
server/core/
  config.ts   ← única leitura de process.env (porta, DATA_DIR, Fenix, Odoo, push, OpenAI)
  db.ts       ← conexão SQLite + criação de tabelas + migrações numeradas (PRAGMA user_version)
  auth.ts     ← requireSession aplicado uma vez no router /api, com lista explícita de rotas públicas
  errors.ts   ← classe HttpError + um único middleware de erro (um só formato de resposta)
  http.ts     ← cabeçalhos de segurança, limitador de taxa único (hoje há dois)
```
- A config da URL do Fenix e do token do proxy deixa de ficar repetida entre `fenix.ts` e `fenix-version.ts`.
- Importar o banco deixa de criar tabelas como efeito colateral. Isso acontece explicitamente ao subir o servidor.

## Fase 4 · `server/jobs/` (feita)

Cada timer de fundo virou um arquivo em `server/jobs/`, com `start...Job()` devolvendo a função de parada, e o `index.ts` só liga e desliga:
- `sync.ts`: `runDueSyncs` a cada 60s, primeira rodada após 10s.
- `fenix-version.ts`: detecção da versão do frontend do Fênix no início e a cada 10 min.
- `push-delivery.ts`: fila de notificações push a cada 10s.
- `certificate-expiry.ts`: avisos de validade de certificados.

O `runDueSyncs` continua no `index.ts` e é passado ao job, porque depende de `executeSync`, `scheduleHistoryRefresh`, `historyRefreshInProgress` e `userPreferences`, que as rotas também usam. Ele sai quando a Fase 5 mover a sincronização para um módulo.

## Fase 5 · Módulos no formato MVC (um módulo por PR)

```
server/modules/<assunto>/
  controller.ts   ← rotas: lê req, valida, chama o service, responde
  service.ts      ← regras de negócio (não conhece Express)
  repository.ts   ← SQL daquele assunto (único lugar que usa db)
  index.ts        ← liga as peças e exporta o router e o service
  test.ts
```

Ordem, do mais simples ao mais arriscado:
1. `settings` (feito: IA, renovações, filtros dos menus e preferências; webhook e Odoo ficam nos módulos deles)
2. `notifications` (leituras de `/api/notifications` e `/api/sync/status`, sem push ou escrita)
3. `requests`
4. `renewals`
5. `buildings`
6. `integration-api` (funcionalidade após as quatro extrações de leitura)
7. `push` e fluxos de escrita dos módulos (depois da integração)
8. `webhook`
9. `auth` + `session`
10. `connections`
11. `odoo` + `documents`
12. `drafts`
13. `processes` (`fenix-action`, `create-edit-draft`, dae, certificado, protocolo)
14. `ai`

No fim, `server/index.ts` fica com umas 30 linhas e `server/app.ts` só registra os módulos.

## Fase 6 · Dividir os dois arquivos grandes

- `fenix.ts` (1.859 linhas) vira `modules/fenix/`:
  - `client.ts`: HTTP, login, cookies, fila
  - `version.ts`
  - `reads.ts`: perfil, vistorias, SAP
  - `sync.ts`: `syncFenixUser`
- `project-drafts.ts` (2.659 linhas) vai para `modules/drafts/`:
  - repositório
  - validação do payload
  - domínios/CNPJ
  - assistente de IA

## Fase 7 · Travas para não bagunçar de novo + religar o DTD

- **Teste de arquitetura.** Ele falha se um controller importar `db`, se um service importar `express` ou se alguém ler `process.env` fora de `core/config.ts`. A regra vira código, não texto.
- **`AGENTS.md` na raiz do repositório.** Traz o mapa dos módulos, onde cada coisa mora e as regras:
  - um assunto por PR
  - nunca misturar bug com refatoração
  - teste antes de mover código
- **`server/README.md`.** Um mapa de uma página.
- **Helena.** Acrescentar uma linha às instruções dela no DTD: "antes de tudo, leia `AGENTS.md` do fenix-painel".
- Só depois disso o DTD volta a mexer no `server/`.

---

## Como provar cada fase

- Toda fase: o CI (PR #1) fica verde, com typecheck, testes e build.
- Fases 3 a 6: o teste de fumaça das rotas (Fase 2) dá **o mesmo resultado** antes e depois de cada PR.
- Fase 1c: um login real em produção.
- Medida de sucesso: o `index.ts` passa de 4.981 (início) para cerca de 30 linhas (hoje 4.911). Os 156 SQL espalhados pelas rotas passam a ficar só nos repositórios. Os vários formatos de erro passam a ser um só.

## Tamanho

São cerca de 18 PRs:
- Fase 0: limpeza
- Fase 1: 3 PRs
- Fase 2: 2 PRs
- Fase 3: 2 PRs
- Fase 4: 1 PR
- Fase 5: 10 PRs
- Fase 6: 2 PRs
- Fase 7: 1 PR

Até o fim da Fase 2 nada muda de lugar. É a parte de menor risco e a que mais protege o resto.

## Decisões pendentes do Aylon

1. A branch `feat/certificate-expiry-webhook`: revisar e juntar agora (recomendado) ou guardar.
2. Fechar o PR #3 (a trava de comentários).
3. Acesso ao `.env` de produção, ou que você confira `FENIX_BASE_URL` lá (`FENIX_FRONTEND_VERSION` já não é fixado).
4. Fazer um login real depois do deploy do 1c.
