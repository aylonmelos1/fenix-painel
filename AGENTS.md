# AGENTS.md — Fênix Painel

Leia este arquivo antes de mexer no repositório. Ele é o mapa e as regras. Se algo aqui ficar errado, corrija no mesmo PR que mudou o código.

## O que é

Painel local para acompanhar edificações e processos de segurança contra incêndio no CBMBA, usando a conta do Fênix (sistema do CBMBA). Não é CRM.

Stack: Node >= 20.12 (CI usa 22), TypeScript, Express 4, SQLite (`better-sqlite3`), React 19 + Vite, `tslog`, `web-push`, `openai`.

## Mapa do código

- `server/index.ts`: ainda gigante (~4800 linhas). Cria o app, monta o router, tem as rotas antigas, liga os jobs e faz o desligamento. As rotas antigas saem dele aos poucos (veja o plano).
- `server/core/`: base que todo código do servidor usa.
  - `config.ts`: única leitura de `process.env` (porta, `DATA_DIR`, upstream do Fênix, VAPID, flags).
  - `db.ts`: abre o SQLite em `DATA_DIR`, roda `migrate` e o seed da conta demo.
  - `migrations.ts`: esquema inicial e migrações numeradas (`PRAGMA user_version`).
  - `crypto.ts`: `seal`/`unseal` (AES-256-GCM, chave em `DATA_DIR/.local-key`).
  - `auth.ts`: cookie de sessão, `requireSession`, `sessionGate` e a lista `PUBLIC_API_ROUTES`.
  - `http.ts`: cabeçalhos de segurança, JSON, `createRateLimiter`.
  - `errors.ts`: `HttpError` e `errorHandler`.
- `server/modules/<assunto>/`: um assunto por pasta.
  - `controller.ts`: o `Router`. Lê `req`, valida, chama o service, responde.
  - `service.ts`: regra de negócio. Não importa Express.
  - `repository.ts`: todo o SQL do assunto.
  - `index.ts`: liga repository, service e controller e exporta o que o resto usa.
  - `test.ts`: testes do módulo.
  - Hoje existem `certificate-expiry/` (a referência) e `settings/` (IA, renovações, filtros dos menus e preferências; exporta `userPreferences` e `processMenuFiltersFrom` para o `index.ts`).
- `server/jobs/`: timers de fundo. `certificate-expiry.ts`, `sync.ts` (recebe o `runDueSyncs`, que ainda mora no `index.ts`), `fenix-version.ts` e `push-delivery.ts`.
- `server/fenix.ts`: cliente do Fênix (login, cookies, leituras, `syncFenixUser`). `fenix-version.ts` detecta a versão do frontend. Também `fenix-eligibility.ts`, `fenix-project-edit.ts`, `fenix-uploads.ts`.
- `server/odoo.ts` e `odoo-*.ts`: integração Odoo.
- `server/webhook.ts`: entrega de webhooks. `push.ts`: web push.
- `server/store.ts`: sessões e configurações. `project-drafts.ts`: rascunhos de projeto (grande). `dashboard.ts`, `sync-changes.ts`, `local-data-backup.ts`.
- `src/`: React. Nunca importa de `server/`.
- `scripts/`: backup/restauração de dados e a trava `check-no-comments.mjs`.
- `docs/`: documentação. `docs/PLANO-REESTRUTURACAO.md` é o plano; `docs/CERTIFICATE-EXPIRY-WEBHOOK.md` descreve o módulo de referência.

## Regras (valem para todo agente)

1. **Só por PR na `main`.** A `main` é protegida: os checks `validate` e `no-comments / validate` precisam passar e a branch precisa estar atualizada. Nunca dê push na `main`. Nunca use force-push.
2. **Sem comentários novos no código.** É um gate do CI (`no-comments / validate`). Ele olha só as linhas adicionadas e também lê `.md` (não use `<!-- -->` em Markdown). Rode antes do PR: `npm run no-comments:check` (compara com `origin/main`, faça `git fetch` antes).
3. **Funcionalidade nova vira módulo** em `server/modules/<assunto>/`, copiando `certificate-expiry`. Não crie rota nova em `server/index.ts`. Passo a passo em `server/README.md`.
4. **`process.env` só em `server/core/config.ts`.** Precisa de uma variável nova? Crie uma função lá.
5. **Esquema do banco só por migração NOVA** no fim da lista `migrations` em `server/core/migrations.ts`. Nunca edite uma migração existente.
6. **Erros:** lance `HttpError(status, mensagem)` de `server/core/errors.ts` (ou passe para `next`). Não monte resposta de erro à mão.
7. **Snapshot de rotas** (`server/__snapshots__/`): fixa status e formato de todas as rotas, descobertas no app rodando. Em PR de refatoração o snapshot NÃO pode mudar. Nunca rode `UPDATE_SNAPSHOTS=1` para fazer uma refatoração passar. Em PR de funcionalidade o snapshot só pode ganhar entradas de rota nova ou campo novo: mostre o diff no PR.
8. **Testes:** runner nativo do Node. Testes do módulo ficam em `server/modules/<assunto>/test.ts`; os demais em `server/*.test.ts` e `server/core/*.test.ts`. Os testes usam `DATA_DIR` temporário (`server/test-data-dir.mjs`), e o harness de rotas bloqueia conexão externa. Nunca aponte teste para dados reais.
9. **Privacidade:** nunca registre em log nem imprima segredo, token, CPF/CNPJ, telefone ou e-mail. A sincronização remove dado pessoal de propósito (`cleanLabel`, `safeBuildingPayload` em `server/fenix.ts`). Não desfaça isso.
10. **Produção:** agente nunca faz deploy nem reinicia produção, e nunca mexe em `/opt/fenix-painel`, nos dados dele nem em `/etc/fenix-painel.env`. Deploy é do dono/orquestrador, depois de aprovação.
11. **Fênix:** nunca reaproveite token de hCaptcha (vale uma vez). A versão do frontend é detectada sozinha (`server/fenix-version.ts`); não fixe `FENIX_FRONTEND_VERSION` para "consertar" algo. A sincronização automática usa a sessão guardada do Fênix e não depende de sessão ativa no painel; ela para quando o Fênix recusa a sessão (`fenix_session_expired` na conta principal, `reauth_required` nas conectadas).
12. **Um assunto por PR.** Correção de bug e refatoração nunca no mesmo PR. Refatoração não muda comportamento.

## Antes de abrir o PR

```bash
git fetch origin
npm run typecheck
npm test
npm run build
npm run test:no-comments
npm run no-comments:check
```

O CI roda `typecheck`, `test` e `build` (job `validate`) e `test:no-comments` mais `lint` (job `no-comments / validate`). `npm run lint` é o mesmo que `no-comments:check`.

Um teste só: `node --import ./server/test-data-dir.mjs --import tsx --test server/modules/certificate-expiry/test.ts`.

Commits em português no formato `tipo(escopo): assunto`. PR em português com `## Por quê`, `## O que muda` e `## Como verifiquei`.

## Plano e próximo passo

`docs/PLANO-REESTRUTURACAO.md`. Fases 0 a 4 prontas (CI, correções, rede de segurança de rotas, `server/core/`, `server/jobs/`) e o primeiro módulo (`certificate-expiry`) está de pé. Fase 5 em andamento (um módulo por PR): `settings` pronto; a ordem é `notifications`, `requests`, `renewals` e `buildings`. O `integration-api` vem depois dessas extrações; `push` e fluxos de escrita ficam para depois da integração.
