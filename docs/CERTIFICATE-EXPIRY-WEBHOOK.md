# Avisos de validade AVCB/CLCB

Módulo de referência da nova estrutura: `server/modules/certificate-expiry/` (`repository.ts` com todo o SQL, `service.ts` com as regras, `controller.ts` com as rotas, `test.ts`) e o timer em `server/jobs/certificate-expiry.ts`.

## Configuração

Em Configurações > Integrações, escolha os dias restantes, o horário local e o fuso IANA. Os valores iniciais são 30 dias, 08:00 e America/Bahia. A lista aceita até 20 números inteiros positivos, únicos e em ordem crescente. Lista vazia desativa os avisos.

A conta principal começa sem opt-in. Ative "Incluir a conta principal" para incluí-la. Cada conta conectada participa quando o botão "Enviar avisos de validade AVCB/CLCB" dela está ligado (separado do "Enviar mudanças ao webhook", que não vale para este aviso; começa desligado) e a conexão está ativa e sem pausa. O rótulo livre da conexão não vai para o payload nem para os logs. O resumo usa a URL e o transporte de webhook já configurados.

Rotas: `GET/PUT /api/settings/certificate-expiry` e `POST /api/certificate-expiry/deliveries/:id/resend`.

## Conteúdo e calendário

Só vale `fenixMeta.dataValidade`. Datas ausentes ou inválidas são ignoradas. A cada minuto, depois do horário configurado, o painel junta os AVCB/CLCB que chegam exatamente a um dos prazos em um evento por conta e data local, se a última sincronização da conta terminou com sucesso. Os dias são contados entre datas civis no fuso escolhido. Se o horário não existir na mudança de horário de verão, o envio sai no primeiro minuto válido depois. Se ocorrer duas vezes, a chave persistida garante um só envio. Resumo vazio não é enviado.

O payload (`certificate.expiry.digest`) traz conta, ID local e nome curto da edificação, protocolo, tipo, validade, dias restantes e prazo atingido. Endereço, documentos e arquivos nunca entram.

## Idempotência e falhas

Antes de chamar o webhook, o painel grava uma chave única por conta e data local e outra por conta, edificação, processo, tipo, validade e prazo (migração 2). O `eventId` persistido vai no corpo e no cabeçalho `Idempotency-Key: fenix-certificate-expiry:<eventId>`, igual em retries e reenvios. A entrega é at-least-once: o receptor deve deduplicar pelo `eventId`.

Falha transitória (timeout, rede, HTTP 408, 425, 429 ou 5xx): uma nova tentativa após 250 ms, depois tentativas agendadas após 30 min, 60 min e assim por diante, no máximo 6 h. O limite é de 4 tentativas automáticas por aviso. Depois disso o registro fica como falho. Falha não transitória não tenta de novo. O reenvio manual (pelo log de entregas) só vale para registros falhos, usa o mesmo `eventId` e não zera a contagem automática. Registros em andamento ou entregues não podem ser reenviados. O log guarda só o status HTTP ou o código de rede, nunca o corpo da resposta.
