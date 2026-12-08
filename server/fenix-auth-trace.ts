import { randomUUID } from 'node:crypto';

export type FenixAuthTraceOperation = 'csrf-cookie' | 'authenticate' | 'frontend-index' | 'frontend-bundle';
export type FenixAuthTraceErrorType = 'http_error' | 'timeout' | 'network_error' | 'response_error' | 'response_limit' | 'request_error';

export type FenixAuthTraceEvent = {
  timestamp: string;
  correlationId: string;
  operation: FenixAuthTraceOperation;
  endpoint: string;
  method: 'GET' | 'POST';
  status: number | null;
  errorType: FenixAuthTraceErrorType | null;
  retry: boolean;
  durationMs: number;
};

export type FenixAuthTrace = {
  correlationId: string;
  record(input: {
    operation: FenixAuthTraceOperation;
    status: number | null;
    errorType: FenixAuthTraceErrorType | null;
    retry: boolean;
    startedAt: number;
  }): void;
};

const safeTarget: Record<FenixAuthTraceOperation, { endpoint: string; method: 'GET' | 'POST' }> = {
  'csrf-cookie': { endpoint: '/api/v1/csrf-cookie', method: 'GET' },
  authenticate: { endpoint: '/api/v1/authenticate', method: 'POST' },
  'frontend-index': { endpoint: '/', method: 'GET' },
  'frontend-bundle': { endpoint: '/js/app/[bundle].js', method: 'GET' }
};

export function createFenixAuthTrace(onEvent?: (event: FenixAuthTraceEvent) => void): FenixAuthTrace {
  const correlationId = randomUUID();
  return {
    correlationId,
    record({ operation, status, errorType, retry, startedAt }) {
      const event: FenixAuthTraceEvent = {
        timestamp: new Date().toISOString(),
        correlationId,
        operation,
        ...safeTarget[operation],
        status,
        errorType,
        retry,
        durationMs: Math.max(0, Date.now() - startedAt)
      };
      try {
        if (onEvent) onEvent(event);
        else console.info('fenix_auth_diagnostic', JSON.stringify(event));
      } catch {
        return;
      }
    }
  };
}

export function classifyFenixAuthError(error: unknown): FenixAuthTraceErrorType {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return 'timeout';
  if (error instanceof TypeError) return 'network_error';
  return 'request_error';
}
