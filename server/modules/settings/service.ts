import { HttpError } from '../../core/errors.js';
import type { SettingsRepository } from './repository.js';

export const PROCESS_MENU_FILTERS_SETTING = 'process_menu_filters';
export const PROCESS_MENU_KEYS = ['analysis', 'notified', 'stopped', 'certificates', 'projects'] as const;
export type ProcessMenuKey = typeof PROCESS_MENU_KEYS[number];
export type ProcessMenuFilter = { typeTerms: string[]; stageTerms: string[]; join: 'all' | 'any' };
export type ProcessMenuFilters = Record<ProcessMenuKey, ProcessMenuFilter>;
export const DEFAULT_PROCESS_MENU_FILTERS: ProcessMenuFilters = {
  analysis: { typeTerms: [], stageTerms: ['análise'], join: 'all' },
  notified: { typeTerms: [], stageTerms: ['notific'], join: 'all' },
  stopped: { typeTerms: [], stageTerms: ['rascunho de protocolo', 'pendente de documentação', 'pendente de encaminhamento'], join: 'all' },
  certificates: { typeTerms: ['avcb', 'clcb', 'certific'], stageTerms: [], join: 'all' },
  projects: { typeTerms: ['projeto'], stageTerms: [], join: 'all' }
};

export type SettingsStore = {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
};

export function cleanMenuTerms(value: unknown, fallback: string[]) {
  if (!Array.isArray(value)) return fallback;
  return [...new Set(value.filter((term): term is string => typeof term === 'string').map((term) => term.trim()).filter((term) => term.length > 0).map((term) => term.slice(0, 80)).slice(0, 20))];
}

export function parseProcessMenuFilters(value: string | undefined) {
  if (!value) return DEFAULT_PROCESS_MENU_FILTERS;
  try {
    const parsed = JSON.parse(value) as Partial<ProcessMenuFilters>;
    return Object.fromEntries(PROCESS_MENU_KEYS.map((key) => {
      const item = parsed[key];
      const fallback = DEFAULT_PROCESS_MENU_FILTERS[key];
      return [key, {
        typeTerms: cleanMenuTerms(item?.typeTerms, fallback.typeTerms),
        stageTerms: cleanMenuTerms(item?.stageTerms, fallback.stageTerms),
        join: item?.join === 'any' ? 'any' : 'all'
      }];
    })) as ProcessMenuFilters;
  } catch { return DEFAULT_PROCESS_MENU_FILTERS; }
}

export function createService(repo: SettingsRepository, store: SettingsStore) {
  return {
    getAi: () => ({ configured: Boolean(store.get('openai_api_key')), model: store.get('openai_model') || 'gpt-6-astra' }),
    saveAi(body: any) {
      const key = String(body?.apiKey || '').trim();
      const model = String(body?.model || 'gpt-6-astra').trim();
      if (key && !key.startsWith('sk-')) throw new HttpError(400, 'A chave informada não parece ser uma chave de API OpenAI válida.');
      if (key) store.set('openai_api_key', key);
      if (model) store.set('openai_model', model);
      return { configured: Boolean(store.get('openai_api_key')), model: store.get('openai_model') };
    },
    deleteAi() {
      repo.deleteAiSettings();
      return { configured: false };
    },
    getRenewals() {
      const months = Number(store.get('renewal_window_months') || 2);
      const overdueDays = Number(store.get('renewal_overdue_limit_days') ?? 60);
      return { windowMonths: Number.isInteger(months) && months >= 1 && months <= 24 ? months : 2, overdueLimitDays: Number.isInteger(overdueDays) && overdueDays >= 0 && overdueDays <= 365 ? overdueDays : 60 };
    },
    saveRenewals(body: any) {
      const hasMonths = body?.windowMonths !== undefined;
      const hasOverdueDays = body?.overdueLimitDays !== undefined;
      if (!hasMonths && !hasOverdueDays) throw new HttpError(400, 'Informe uma configuração de renovação.');
      const months = hasMonths ? Number(body.windowMonths) : Number(store.get('renewal_window_months') || 2);
      const overdueDays = hasOverdueDays ? Number(body.overdueLimitDays) : Number(store.get('renewal_overdue_limit_days') ?? 60);
      if (hasMonths && (!Number.isInteger(months) || months < 1 || months > 24)) throw new HttpError(400, 'A janela deve ficar entre 1 e 24 meses.');
      if (hasOverdueDays && (!Number.isInteger(overdueDays) || overdueDays < 0 || overdueDays > 365)) throw new HttpError(400, 'O limite de vencidos deve ficar entre 0 e 365 dias.');
      if (hasMonths) store.set('renewal_window_months', String(months));
      if (hasOverdueDays) store.set('renewal_overdue_limit_days', String(overdueDays));
      return { windowMonths: months, overdueLimitDays: overdueDays };
    },
    processMenuFiltersFrom(value: string | undefined = store.get(PROCESS_MENU_FILTERS_SETTING)) {
      return parseProcessMenuFilters(value);
    },
    saveProcessMenuFilters(input: any) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Informe os filtros dos menus.');
      const normalized = {} as ProcessMenuFilters;
      for (const key of PROCESS_MENU_KEYS) {
        const item = input[key];
        if (!item || typeof item !== 'object' || Array.isArray(item) || !['all', 'any'].includes(item.join)) throw new HttpError(400, `Configuração inválida para ${key}.`);
        for (const field of ['typeTerms', 'stageTerms'] as const) {
          if (!Array.isArray(item[field]) || item[field].length > 20 || item[field].some((term: unknown) => typeof term !== 'string' || term.trim().length > 80)) {
            throw new HttpError(400, `Use até 20 termos de no máximo 80 caracteres em cada campo de ${key}.`);
          }
        }
        const typeTerms = cleanMenuTerms(item.typeTerms, []);
        const stageTerms = cleanMenuTerms(item.stageTerms, []);
        if (!typeTerms.length && !stageTerms.length) throw new HttpError(400, `Adicione ao menos um termo de tipo ou situação/etapa em ${key}.`);
        normalized[key] = { typeTerms, stageTerms, join: item.join };
      }
      store.set(PROCESS_MENU_FILTERS_SETTING, JSON.stringify(normalized));
      return { filters: normalized, message: 'Filtros dos menus salvos para a conta da empresa.' };
    },
    userPreferences: (userId: string) => repo.getPreferences(userId),
    getPreferences(userId: string) {
      const p = repo.getPreferences(userId);
      return { syncIntervalMinutes: p.sync_interval_minutes, aiDataAccess: Boolean(p.ai_data_access), aiIncludeDocuments: Boolean(p.ai_include_documents), aiMaxProcesses: p.ai_max_processes, aiCustomPrompt: p.ai_custom_prompt, aiResponsePrompt: p.ai_response_prompt };
    },
    savePreferences(userId: string, body: any) {
      const interval = Number(body?.syncIntervalMinutes);
      const maxProcesses = Number(body?.aiMaxProcesses);
      const prompt = String(body?.aiCustomPrompt || '');
      const responsePrompt = String(body?.aiResponsePrompt || '');
      if (!Number.isInteger(interval) || (interval !== 0 && (interval < 5 || interval > 1440))) throw new HttpError(400, 'O intervalo deve ser 0 (desativado) ou entre 5 e 1.440 minutos.');
      if (!Number.isInteger(maxProcesses) || maxProcesses < 1 || maxProcesses > 1000) throw new HttpError(400, 'O limite de processos deve ficar entre 1 e 1.000.');
      if (prompt.length > 3000) throw new HttpError(400, 'As instruções personalizadas podem ter até 3.000 caracteres.');
      if (responsePrompt.length > 5000) throw new HttpError(400, 'O prompt de resposta pode ter até 5.000 caracteres.');
      repo.savePreferences(userId, { interval, aiDataAccess: body?.aiDataAccess === false ? 0 : 1, aiIncludeDocuments: body?.aiIncludeDocuments === false ? 0 : 1, maxProcesses, prompt, responsePrompt });
      return { ok: true };
    }
  };
}

export type SettingsService = ReturnType<typeof createService>;
