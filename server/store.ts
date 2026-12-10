import { createHash } from 'node:crypto';
import { db } from './core/db.js';
import { seal, unseal } from './core/crypto.js';

export const SESSION_TTL_MS = 48 * 60 * 60 * 1000;

db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());

export function resolveSession(sessionId: string | undefined) {
  if (!sessionId || sessionId.length > 128) return undefined;
  const tokenHash = createHash('sha256').update(sessionId).digest('hex');
  return db.prepare(`SELECT u.id, u.fenix_user_id, u.name, u.email, u.session_ciphertext, u.demo, u.last_sync, u.fenix_session_expired, u.last_fenix_auth_error
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`).get(tokenHash, new Date().toISOString()) as {
      id: string; fenix_user_id: string | null; name: string; email: string | null;
      session_ciphertext: string | null; demo: number; last_sync: string | null;
      fenix_session_expired: number; last_fenix_auth_error: string | null;
    } | undefined;
}

export function refreshSession(token: string | undefined, now = new Date()) {
  if (!token || token.length > 128) return undefined;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const result = db.prepare('UPDATE sessions SET expires_at=? WHERE token_hash=? AND expires_at>?').run(expiresAt, tokenHash, nowIso);
  return result.changes ? expiresAt : undefined;
}

export function markUserFenixSessionExpired(userId: string, errorMessage?: string) {
  const msg = errorMessage || 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.';
  db.prepare("UPDATE users SET fenix_session_expired = 1, last_fenix_auth_error = ? WHERE id = ?")
    .run(msg, userId);
  try {
    db.prepare("UPDATE fenix_connections SET status='reauth_required', updated_at=? WHERE data_user_id=?")
      .run(new Date().toISOString(), userId);
  } catch {}
}

export function clearUserFenixSessionExpired(userId: string) {
  db.prepare("UPDATE users SET fenix_session_expired = 0, last_fenix_auth_error = NULL WHERE id = ?")
    .run(userId);
}

export function getUserFenixSession(userId: string) {
  return db.prepare(`SELECT id, fenix_user_id, name, email, session_ciphertext, demo, last_sync, fenix_session_expired, last_fenix_auth_error
    FROM users WHERE id = ?`).get(userId) as {
      id: string;
      fenix_user_id: string | null;
      name: string;
      email: string | null;
      session_ciphertext: string | null;
      demo: number;
      last_sync: string | null;
      fenix_session_expired: number;
      last_fenix_auth_error: string | null;
    } | undefined;
}

export function addSession(token: string, userId: string) {
  const hash = createHash('sha256').update(token).digest('hex');
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(hash, userId, createdAt, expiresAt);
  return expiresAt;
}

export function deleteSession(token: string | undefined) {
  if (!token) return;
  const hash = createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
}

export function getSetting(key: string) {
  const row = db.prepare('SELECT value_ciphertext FROM settings WHERE key = ?').get(key) as { value_ciphertext: string } | undefined;
  return row ? unseal(row.value_ciphertext) : undefined;
}

export function setSetting(key: string, value: string) {
  db.prepare(`INSERT INTO settings(key, value_ciphertext, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_ciphertext = excluded.value_ciphertext, updated_at = excluded.updated_at`)
    .run(key, seal(value), new Date().toISOString());
}

export function deleteSetting(key: string) {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}
