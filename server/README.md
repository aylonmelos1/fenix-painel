# server/

Backend Express + SQLite. Regras gerais ficam no `AGENTS.md` da raiz. Aqui está o layout e como criar um módulo.

## Layout

- `index.ts`: sobe o app. Ainda tem as rotas antigas, liga os jobs e faz o `shutdown`. Não adicione rota nova aqui.
- `core/`: `config.ts` (único lugar com `process.env`), `db.ts` (abre o SQLite e roda `migrate`), `migrations.ts`, `crypto.ts`, `auth.ts` (`sessionGate`, `PUBLIC_API_ROUTES`), `http.ts` (cabeçalhos, `createRateLimiter`), `errors.ts` (`HttpError`, `errorHandler`).
- `modules/<assunto>/`: `controller.ts`, `service.ts`, `repository.ts`, `index.ts`, `test.ts`.
- `jobs/`: um arquivo por timer de fundo (`certificate-expiry.ts`, `sync.ts`, `fenix-version.ts`, `push-delivery.ts`).
- `test-support/`: `server-harness.ts` (sobe o servidor real com Fênix falso), `snapshot.ts`, `route-dump.mjs`, `upstream-guard.mjs` (bloqueia rede externa).
- `__snapshots__/`: `route-inventory.json` (lista de rotas) e `routes.json` (status e formato de cada rota). Teste: `routes-characterization.test.ts`.
- Código antigo na raiz de `server/`: `fenix*.ts`, `odoo*.ts`, `webhook.ts`, `push.ts`, `store.ts`, `project-drafts.ts`, `dashboard.ts`. Vai para módulos nas próximas fases.

## Quem pode importar quem

- `controller.ts` fala com o `service`, nunca com o banco.
- `service.ts` não importa Express e não toca o SQLite. Recebe o repositório e as dependências externas (envio, relógio, espera) por parâmetro.
- `repository.ts` tem todo o SQL do assunto e recebe o `db` por parâmetro.
- `index.ts` do módulo é o único que importa `core/db`, cria o repositório e o service e exporta o router e o service.

## Como criar um módulo novo

Modelo: `modules/certificate-expiry/`.

1. Crie `server/modules/<assunto>/`.
2. `repository.ts`: `export function createRepository(db: Database.Database)` devolvendo funções de SQL. Exporte o tipo com `ReturnType<typeof createRepository>`.
3. `service.ts`: `export function createService(repo, deps)` com as regras. Valide a entrada e lance `HttpError` (`core/errors.ts`).
4. `controller.ts`: `export function createRouter(service)` devolvendo um `Router`. Embrulhe cada handler para repassar erro ao `next`, como o `handle` do exemplo. Rotas com caminho completo abaixo de `/api` (ex.: `/settings/certificate-expiry`).
5. `index.ts`: liga as peças. `createService(createRepository(db), { ...deps })` e `export const <assunto>Router = createRouter(service)`.
6. Monte o router com UMA linha em `server/index.ts`: `app.use('/api', <assunto>Router);` (veja `certificateExpiryRouter`). O `sessionGate` já protege `/api`. Rota pública só entra na lista `PUBLIC_API_ROUTES` em `core/auth.ts`.
7. Tabela ou coluna nova: adicione uma migração NOVA no fim de `migrations` em `core/migrations.ts` (a lista é por posição, o `user_version` é o índice + 1). Nunca edite as existentes. Cubra a migração em `core/migrations.test.ts`.
8. Timer de fundo: crie `jobs/<assunto>.ts` com `start<Assunto>Job(onError)` que devolve a função de parada, e chame em `index.ts` junto com `startCertificateExpiryJob`, incluindo a parada no `shutdown`.
9. Testes em `modules/<assunto>/test.ts`: SQLite `:memory:` com `migrate(db)`, dependências falsas no `createService`, e o router montado num `express()` de teste. O `npm test` já pega `server/modules/*/test.ts`.
10. Snapshot: rode `npm test`. Rota nova faz o `routes-characterization.test.ts` falhar de propósito. Regenere com `UPDATE_SNAPSHOTS=1 npm test` só em PR de funcionalidade, confira que o diff tem apenas as rotas novas e cole esse diff no PR. Nunca faça isso numa refatoração.
11. Sem comentários no código, sem `process.env` fora de `core/config.ts`, sem dado pessoal em log.
12. Se o módulo tiver contrato externo (webhook, payload), documente em `docs/` como `docs/CERTIFICATE-EXPIRY-WEBHOOK.md`.
