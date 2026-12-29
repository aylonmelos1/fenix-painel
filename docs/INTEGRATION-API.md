# API de integração local do Painel Fênix

A API fica desligada quando `PAINEL_INTEGRATION_SECRET` está ausente ou tem menos de 32 bytes. Ela escuta apenas no host local e aceita somente GET em `/api/integration/v1`.

O MCP envia `X-Painel-User` com o ID numérico guardado no grant, `X-Painel-Timestamp` em segundos e `X-Painel-Signature` como HMAC-SHA256 de `user|timestamp|método|caminho com query`. O painel valida a assinatura e recusa timestamps com mais de 30 segundos, cabeçalhos de proxy e Host diferente de `127.0.0.1:3001`.

Rotas disponíveis: `/me`, `/buildings`, `/buildings/:id`, `/requests`, `/renewals`, `/notifications` e `/sync/status`. As leituras reutilizam os serviços do painel para o usuário `fenix:<id>`. Todas as respostas incluem `syncedAt`. Usuário ausente, grant sem ID válido e conta demo retornam 404. A rota `/me` não retorna nome nem e-mail e lista apenas ID, estado e indicador de pausa das contas acompanhadas.

A janela de renovação usada em `/renewals`, configurada por `renewal_window_months`, é global para o painel e não pertence ao usuário individual.

As respostas não contêm cookies, dados cifrados nem configurações cifradas. Logs da integração registram rota, status, duração e hash truncado do ID do usuário.
