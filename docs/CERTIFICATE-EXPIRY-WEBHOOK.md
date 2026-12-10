# Avisos de validade AVCB/CLCB

## Configuração

Em Configurações > Integrações, escolha os dias restantes, o horário local e o fuso IANA. Os valores iniciais são 30 dias, 08:00 e America/Bahia. A lista aceita até 20 números inteiros positivos, únicos e em ordem crescente; uma lista vazia desativa os avisos.

A conta principal começa sem opt-in. Ative “Incluir a conta principal” para incluí-la. Cada conta conectada participa apenas quando seu opt-in de webhook existente está ligado e a conexão está ativa e não pausada. O resumo usa a URL e o transporte de webhook já configurados.

## Conteúdo e calendário

O painel consulta somente `fenixMeta.dataValidade`, campo preenchido a partir dos campos oficiais de validade retornados pelo Fênix, incluindo `certificado_aprovacao_externo.data_validade`. Datas ausentes ou inválidas são ignoradas; a estimativa anual da tela de renovações não é usada.

A cada minuto, após o horário configurado, o painel agrupa todos os AVCB/CLCB que atingem exatamente um dos prazos em um único evento por conta e data local, desde que a última sincronização dessa conta tenha terminado com sucesso. A contagem de dias usa datas civis no fuso escolhido, sem dividir segundos por 24 horas, para evitar desvios em mudanças de horário de verão. Se o horário configurado não existir na mudança de horário de verão, o digest sai no primeiro minuto local válido posterior; se ocorrer duas vezes, a chave persistida por conta/data local permite somente um envio. Um resumo vazio não é enviado. O payload do evento `certificate.expiry.digest` contém somente conta, ID local estável e nome curto da edificação, protocolo, tipo do certificado, validade, dias restantes e prazo atingido. O ID vem de `buildings.id` (com `processes.building_id` como fallback) e o nome curto vem de `buildings.reference`; o campo `address`, documentos e arquivos não são selecionados nem enviados.

## Idempotência e falhas

O painel grava uma chave única por conta/data local e outra por conta/edificação/processo/certificado/validade/prazo antes de chamar o webhook. Assim, um tick seguinte, uma reinicialização ou uma alteração posterior de fuso não cria cópias do mesmo aviso. Cada requisição do mesmo evento usa o cabeçalho `Idempotency-Key` derivado do `eventId` persistido. Em timeout, erro transitório de rede, HTTP 408, 425, 429 ou 5xx, o envio automático tenta novamente uma vez após 250 ms, com a mesma chave. Essa chamada conta no limite de quatro requisições automáticas por digest. Os retries agendados usam atraso exponencial de 15, 30, 60 minutos e assim por diante, limitado a seis horas; após a tentativa imediata de 250 ms, o próximo atraso agendado é de 30 minutos. O limite é quatro tentativas automáticas por digest. Ao esgotá-lo, o registro fica como falho e o retry automático para; o reenvio manual continua disponível para registros falhos. Cada ação manual envia uma requisição, usa o mesmo evento e a mesma chave idempotente, e não reinicia o limite automático. Envios em andamento ou já entregues não podem ser reenviados. Os erros e códigos HTTP ficam no log, sem resposta bruta. O destino precisa respeitar `Idempotency-Key` para deduplicar uma resposta perdida depois de processar o evento. Falhas não transitórias não geram retry automático.
