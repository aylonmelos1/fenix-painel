export type WebhookFailure = {
  httpStatus: number | null;
  errorCode: string | null;
  safeError: string;
};

export function sanitizeWebhookFailure(error: unknown): WebhookFailure {
  const message = error instanceof Error ? error.message : '';
  const statusPrefix = 'Webhook retornou HTTP ';
  const statusCode = message.startsWith(statusPrefix) && message.endsWith('.')
    ? message.slice(statusPrefix.length, -1)
    : '';
  if (statusCode && Number.isInteger(Number(statusCode)) && String(Number(statusCode)) === statusCode) {
    const httpStatus = Number(statusCode);
    return { httpStatus, errorCode: null, safeError: `Webhook retornou HTTP ${httpStatus}.` };
  }
  const errorCode = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : null;
  const retryableCodes = ['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH'];
  if (errorCode && retryableCodes.includes(errorCode)) {
    return { httpStatus: null, errorCode, safeError: `Falha de rede no webhook (${errorCode}).` };
  }
  return { httpStatus: null, errorCode: null, safeError: 'Falha de entrega do webhook.' };
}
