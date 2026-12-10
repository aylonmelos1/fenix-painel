# Avisos de validade AVCB/CLCB

Módulo de referência da nova estrutura: `server/modules/certificate-expiry/` (`repository.ts` com todo o SQL, `service.ts` com as regras, `controller.ts` com as rotas, `test.ts`) e o timer em `server/jobs/certificate-expiry.ts`.

## Configuração

Em Configurações > Integrações, escolha os dias restantes, o horário local e o fuso IANA. Os valores iniciais são 30 dias, 08:00 e America/Bahia. A lista aceita até 20 números inteiros positivos, únicos e em ordem crescente. Lista vazia desativa os avisos.

A conta principal começa sem opt-in. Ative "Incluir a conta principal" para incluí-la. Cada conta conectada participa quando o botão "Enviar avisos de validade AVCB/CLCB" dela está ligado (separado do "Enviar mudanças ao webhook", que não vale para este aviso; começa desligado) e a conexão está ativa e sem pausa. O rótulo livre da conexão não vai para o payload nem para os logs. O resumo usa a URL e o transporte do webhook principal, a menos que exista um webhook dedicado.

Rotas: `GET/PUT /api/settings/certificate-expiry` e `POST /api/certificate-expiry/deliveries/:id/resend`.

## Webhook dedicado e teste

No cartão dos avisos, "Usar webhook dedicado" guarda uma URL só para este resumo. Ela segue as mesmas regras do webhook principal (`validateWebhookUrl`: HTTPS em produção, sem credenciais, sem endereço local ou privado, até 2.048 caracteres), fica criptografada na tabela `settings` (chave `certificate_expiry_dedicated_webhook_url`, sem migração, como o principal) e nunca é devolvida nem registrada. Depois de salvar, a tela mostra só "Testar", "Editar webhook" e "Remover". Sem URL dedicada, vale o webhook principal. Conta demo é só leitura.

Rotas: `GET/PUT/DELETE /api/settings/certificate-expiry/webhook` (o GET devolve apenas `{ configured }`) e `POST /api/settings/certificate-expiry/webhook/test`.

A URL efetiva (dedicada, senão principal) é lida no momento de cada envio. Por isso, um aviso pendente ou falho que seja tentado de novo (retry agendado ou reenvio manual) vai para a URL vigente naquele momento, e remover a dedicada faz tudo voltar ao principal. O `eventId`, a chave de idempotência e a contagem de tentativas não mudam. O log de entregas segue igual.

O "Testar" envia um `certificate.expiry.digest` com `"test": true` e dados fictícios (edificação "Edificação de exemplo (teste)", protocolo `TESTE-0000`) à URL efetiva. Ele não cria resumo, não grava no log de entregas, não consome chave de idempotência nem tentativa automática; o cabeçalho `Idempotency-Key` termina em `:test`. Receptores devem ignorar eventos com `test: true`.

## Conteúdo e calendário

Só vale `fenixMeta.dataValidade`. Datas ausentes ou inválidas são ignoradas. A cada minuto, depois do horário configurado, o painel junta os AVCB/CLCB que chegam exatamente a um dos prazos em um evento por conta e data local, se a última sincronização da conta terminou com sucesso. Os dias são contados entre datas civis no fuso escolhido. Se o horário não existir na mudança de horário de verão, o envio sai no primeiro minuto válido depois. Se ocorrer duas vezes, a chave persistida garante um só envio. Resumo vazio não é enviado.

O payload (`certificate.expiry.digest`) traz conta, ID local e nome curto da edificação, protocolo, tipo, validade, dias restantes e prazo atingido. Endereço, documentos e arquivos nunca entram.

## Idempotência e falhas

Antes de chamar o webhook, o painel grava uma chave única por conta e data local e outra por conta, edificação, processo, tipo, validade e prazo (migração 2). O `eventId` persistido vai no corpo e no cabeçalho `Idempotency-Key: fenix-certificate-expiry:<eventId>`, igual em retries e reenvios. A entrega é at-least-once: o receptor deve deduplicar pelo `eventId`.

Falha transitória (timeout, rede, HTTP 408, 425, 429 ou 5xx): uma nova tentativa após 250 ms, depois tentativas agendadas após 30 min, 60 min e assim por diante, no máximo 6 h. O limite é de 4 tentativas automáticas por aviso. Depois disso o registro fica como falho. Falha não transitória não tenta de novo. O reenvio manual (pelo log de entregas) só vale para registros falhos, usa o mesmo `eventId` e não zera a contagem automática. Registros em andamento ou entregues não podem ser reenviados. O log guarda só o status HTTP ou o código de rede, nunca o corpo da resposta.
