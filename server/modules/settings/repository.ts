import type Database from 'better-sqlite3';

export type UserPreferencesRow = {
  sync_interval_minutes: number;
  ai_data_access: number;
  ai_include_documents: number;
  ai_max_processes: number;
  ai_custom_prompt: string;
  ai_response_prompt: string;
};

export function createRepository(db: Database.Database) {
  return {
    deleteAiSettings() {
      db.prepare('DELETE FROM settings WHERE key IN (?, ?)').run('openai_api_key', 'openai_model');
    },
    getPreferences(userId: string) {
      db.prepare('INSERT OR IGNORE INTO user_preferences (user_id) VALUES (?)').run(userId);
      return db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId) as UserPreferencesRow;
    },
    savePreferences(userId: string, values: { interval: number; aiDataAccess: number; aiIncludeDocuments: number; maxProcesses: number; prompt: string; responsePrompt: string }) {
      db.prepare(`INSERT INTO user_preferences (user_id,sync_interval_minutes,ai_data_access,ai_include_documents,ai_max_processes,ai_custom_prompt,ai_response_prompt)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET sync_interval_minutes=excluded.sync_interval_minutes, ai_data_access=excluded.ai_data_access, ai_include_documents=excluded.ai_include_documents, ai_max_processes=excluded.ai_max_processes, ai_custom_prompt=excluded.ai_custom_prompt, ai_response_prompt=excluded.ai_response_prompt`)
        .run(userId, values.interval, values.aiDataAccess, values.aiIncludeDocuments, values.maxProcesses, values.prompt, values.responsePrompt);
    }
  };
}

export type SettingsRepository = ReturnType<typeof createRepository>;
