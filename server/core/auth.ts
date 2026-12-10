import type { NextFunction, Request, Response } from 'express';
import { isProductionEnv } from './config.js';
import { deleteSession, resolveSession, SESSION_TTL_MS } from '../store.js';

export const COOKIE_NAME = 'fenix_painel_session';

export function readCookie(req: Request, name: string) {
  const raw = req.headers.cookie || '';
  const entry = raw.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
}

const sessionCookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: isProductionEnv(), path: '/' };

export function setSessionCookie(res: Response, sessionId: string) {
  res.cookie(COOKIE_NAME, sessionId, { ...sessionCookieOptions, maxAge: SESSION_TTL_MS });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, sessionCookieOptions);
}

export function requireSession(req: Request, res: Response, next: NextFunction) {
  const sessionId = readCookie(req, COOKIE_NAME);
  const user = resolveSession(sessionId);
  if (!user) {
    deleteSession(sessionId);
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Entre com sua conta Fênix para continuar.' });
  }
  res.locals.user = user;
  next();
}

export const PUBLIC_API_ROUTES: ReadonlyArray<{ method: 'GET' | 'POST'; path: RegExp }> = [
  { method: 'GET', path: /^\/api\/health\/?$/i },
  { method: 'GET', path: /^\/api\/config\/?$/i },
  { method: 'GET', path: /^\/api\/auth\/login\/progress\/[^/]+\/?$/i },
  { method: 'POST', path: /^\/api\/auth\/login\/?$/i },
  { method: 'POST', path: /^\/api\/auth\/demo\/?$/i },
  { method: 'POST', path: /^\/api\/auth\/logout\/?$/i }
];

export function sessionGate(req: Request, res: Response, next: NextFunction) {
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const path = req.baseUrl + req.path;
  if (PUBLIC_API_ROUTES.some((route) => route.method === method && route.path.test(path))) return next();
  return requireSession(req, res, next);
}
