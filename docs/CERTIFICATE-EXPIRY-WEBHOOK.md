# Avisos de validade AVCB/CLCB

## Configuração

Em Configurações > Integrações, escolha os dias restantes, o horário local e o fuso IANA. Os valores iniciais são 30 dias, 08:00 e America/Bahia. A lista aceita até 20 números inteiros positivos, únicos e em ordem crescente; uma lista vazia desativa os avisos.

A conta principal começa sem opt-in. Ative “Incluir a conta principal” para incluí-la. Cada conta conectada participa apenas quando seu opt-in de webhook existente está ligado e a conexão está ativa e não pausada. O resumo usa a URL e o transporte de webhook já configurados.

## Conteúdo e calendário

O painel consulta somente `fenixMeta.dataValidade`, campo preenchido a partir dos campos oficiais de validade retornados pelo Fênix, incluindo `certificado_aprovacao_externo.data_validade`. Datas ausentes ou inválidas são ignoradas; a estimativa anual da tela de renovações não é usada.

A cada minuto, após o horário configurado, o painel agrupa todos os AVCB/CLCB que atingem exatamente um dos prazos em um único evento por conta e data local. A contagem de dias usa datas civis no fuso escolhido, sem dividir segundos por 24 horas, para evitar desvios em mudanças de horário de verão. Um resumo vazio não é enviado. O payload do evento `certificate.expiry.digest` contém somente conta, referência curta da edificação, protocolo, tipo do certificado, validade, dias restantes e prazo atingido. A referência vem de `buildings.reference`; o campo `address`, documentos e arquivos não são selecionados nem enviados.

## Idempotência e falhas

O painel grava uma chave única por conta/data local e outra por conta/processo/certificado/validade/prazo antes de chamar o webhook. Assim, um tick seguinte, uma reinicialização ou uma alteração posterior de fuso não cria cópias do mesmo aviso. Se a entrega falhar, a tentativa e o erro ficam no log de webhook existente. Não há repetição automática após falha: revise o erro e use “Reenviar” no log quando a URL estiver corrigida. Esse reenvio é manual e usa o mesmo evento armazenado.
