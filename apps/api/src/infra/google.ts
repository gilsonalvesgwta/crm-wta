// Google (OAuth, Agenda e Contatos) por HTTPS, sem biblioteca. A credencial (projeto no Google
// Cloud) é de cada empresa e vem em cada chamada. Nos testes, um servidor de
// mentira entra no lugar de todos os endereços (GOOGLE_BASE_URL).
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

export class GoogleError extends Error {
  constructor(message: string, readonly status: number, readonly reason: string | null = null) {
    super(message);
  }
}

/** Credencial do projeto no Google Cloud de cada empresa. */
export type GoogleCreds = { clientId: string; clientSecret: string };

export const GOOGLE_SCOPES = {
  calendar: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly'],
  contacts: ['openid', 'email', 'https://www.googleapis.com/auth/contacts'],
} as const;

@Injectable()
export class GoogleApi {
  constructor(@Inject(CONFIG) private readonly cfg: Config) {}

  private url(kind: 'auth' | 'token' | 'userinfo' | 'revoke' | 'calendar' | 'people'): string {
    const b = this.cfg.GOOGLE_BASE_URL;
    if (b) return `${b}/${kind}`;
    return {
      auth: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      userinfo: 'https://openidconnect.googleapis.com/v1/userinfo',
      revoke: 'https://oauth2.googleapis.com/revoke',
      calendar: 'https://www.googleapis.com/calendar/v3',
      people: 'https://people.googleapis.com/v1',
    }[kind];
  }

  redirectUri(): string {
    return `${this.cfg.APP_URL.replace(/\/+$/, '')}/api/v1/google/callback`;
  }

  authUrl(creds: GoogleCreds, state: string, purpose: keyof typeof GOOGLE_SCOPES, loginHint?: string | null): string {
    const p = new URLSearchParams({
      client_id: creds.clientId, redirect_uri: this.redirectUri(), response_type: 'code',
      scope: GOOGLE_SCOPES[purpose].join(' '), access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true', state,
    });
    if (loginHint) p.set('login_hint', loginHint);
    return `${this.url('auth')}?${p.toString()}`;
  }

  private async form(url: string, body: Record<string, string>): Promise<any> {
    let r: Response;
    try {
      r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new GoogleError('Não foi possível falar com o Google.', 0);
    }
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new GoogleError(j?.error_description || j?.error || `Google respondeu ${r.status}`, r.status, j?.error ?? null);
    return j;
  }

  exchange(creds: GoogleCreds, code: string): Promise<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }> {
    return this.form(this.url('token'), {
      code, client_id: creds.clientId, client_secret: creds.clientSecret, redirect_uri: this.redirectUri(), grant_type: 'authorization_code',
    });
  }

  refresh(creds: GoogleCreds, refreshToken: string): Promise<{ access_token: string; expires_in: number; scope?: string }> {
    return this.form(this.url('token'), {
      refresh_token: refreshToken, client_id: creds.clientId, client_secret: creds.clientSecret, grant_type: 'refresh_token',
    });
  }

  async revoke(token: string): Promise<void> {
    await this.form(this.url('revoke'), { token }).catch(() => undefined);
  }

  /** Chamada autenticada à API (Agenda ou Contatos). 204 devolve null. */
  async call(access: string, method: string, api: 'calendar' | 'people' | 'userinfo', path: string, body?: unknown): Promise<any> {
    let r: Response;
    try {
      r = await fetch(`${this.url(api)}${path}`, {
        method, headers: { authorization: `Bearer ${access}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new GoogleError('Não foi possível falar com o Google.', 0);
    }
    if (r.status === 204) return null;
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      const reason = j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? null;
      throw new GoogleError(j?.error?.message || `Google respondeu ${r.status}`, r.status, reason);
    }
    return j;
  }
}
