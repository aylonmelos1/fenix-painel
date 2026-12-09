import { randomUUID } from 'node:crypto';

export type FenixAuthTraceOperation = 'csrf-cookie' | 'authenticate' | 'frontend-index' | 'frontend-bundle';
export type FenixAuthTraceErrorType = 'http_error' | 'timeout' | 'network_error' | 'response_error' | 'response_limit' | 'request_error';
export type FenixAuthResponseCategory = 'version_rejection' | 'captcha_rejection' | 'credential_rejection' | 'unknown';

export type FenixAuthTraceRequestBody = {
  emailPresent: boolean;
  passwordPresent: boolean;
  hcaptchaTokenPresent: boolean;
  version: string | null;
};

export type FenixAuthTraceEvent = {
  timestamp: string;
  correlationId: string;
  operation: FenixAuthTraceOperation;
  endpoint: string;
  method: 'GET' | 'POST';
  requestBody: FenixAuthTraceRequestBody;
  status: number | null;
  errorType: FenixAuthTraceErrorType | null;
  responseCategory: FenixAuthResponseCategory;
  retry: boolean;
  durationMs: number;
};

export type FenixAuthTrace = {
  correlationId: string;
  setVersion(version: unknown): void;
  record(input: {
    operation: FenixAuthTraceOperation;
    status: number | null;
    errorType: FenixAuthTraceErrorType | null;
    responseCategory: FenixAuthResponseCategory;
    retry: boolean;
    startedAt: number;
  }): void;
};

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const safeTarget: Record<FenixAuthTraceOperation, { endpoint: string; method: 'GET' | 'POST' }> = {
  'csrf-cookie': { endpoint: '/api/v1/csrf-cookie', method: 'GET' },
  authenticate: { endpoint: '/api/v1/authenticate', method: 'POST' },
  'frontend-index': { endpoint: '/', method: 'GET' },
  'frontend-bundle': { endpoint: '/js/app/[bundle].js', method: 'GET' }
};

export function sanitizeFenixAuthRequestBody(input: {
  email: unknown;
  password: unknown;
  hcaptchaToken: unknown;
  version: unknown;
}): FenixAuthTraceRequestBody {
  const version = typeof input.version === 'string' ? input.version.trim() : '';
  return {
    emailPresent: typeof input.email === 'string' && input.email.length > 0,
    passwordPresent: typeof input.password === 'string' && input.password.length > 0,
    hcaptchaTokenPresent: typeof input.hcaptchaToken === 'string' && input.hcaptchaToken.length > 0,
    version: VERSION_PATTERN.test(version) ? version : null
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const AUTH_VALIDATION_FIELDS = [
  ['hcaptcha_token', 'captcha_rejection'],
  ['captcha', 'captcha_rejection'],
  ['email', 'credential_rejection'],
  ['password', 'credential_rejection']
] as const satisfies ReadonlyArray<readonly [string, Exclude<FenixAuthResponseCategory, 'unknown'>]>;

export function classifyFenixAuthResponse(
  body: unknown,
  explicitVersionRejection: boolean
): FenixAuthResponseCategory {
  if (!isRecord(body)) return explicitVersionRejection ? 'version_rejection' : 'unknown';
  const records = [body, ...(isRecord(body.errors) ? [body.errors] : [])];
  const categories = new Set<FenixAuthResponseCategory>();
  if (explicitVersionRejection) categories.add('version_rejection');
  for (const [field, category] of AUTH_VALIDATION_FIELDS) {
    if (records.some((record) => Object.hasOwn(record, field))) categories.add(category);
  }
  if (categories.size !== 1) return 'unknown';
  return categories.values().next().value ?? 'unknown';
}

export function createFenixAuthTrace(input: {
  requestBody: FenixAuthTraceRequestBody;
  onEvent?: (event: FenixAuthTraceEvent) => void;
}): FenixAuthTrace {
  const correlationId = randomUUID();
  const initialVersion = typeof input.requestBody.version === 'string' ? input.requestBody.version.trim() : '';
  const requestBody: FenixAuthTraceRequestBody = {
    emailPresent: input.requestBody.emailPresent === true,
    passwordPresent: input.requestBody.passwordPresent === true,
    hcaptchaTokenPresent: input.requestBody.hcaptchaTokenPresent === true,
    version: VERSION_PATTERN.test(initialVersion) ? initialVersion : null
  };
  return {
    correlationId,
    setVersion(version) {
      const candidate = typeof version === 'string' ? version.trim() : '';
      requestBody.version = VERSION_PATTERN.test(candidate) ? candidate : null;
    },
    record({ operation, status, errorType, responseCategory, retry, startedAt }) {
      const event: FenixAuthTraceEvent = {
        timestamp: new Date().toISOString(),
        correlationId,
        operation,
        ...safeTarget[operation],
        requestBody: { ...requestBody },
        status,
        errorType,
        responseCategory,
        retry,
        durationMs: Math.max(0, Date.now() - startedAt)
      };
      try {
        if (input.onEvent) input.onEvent(event);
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
