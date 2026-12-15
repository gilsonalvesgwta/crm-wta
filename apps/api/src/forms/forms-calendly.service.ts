import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import { SecretBox } from '../domain/secrets.js';
import type { Q } from '../infra/db.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const CANON = 'https://api.calendly.com';

/** O que fica cifrado em qual_forms.secrets. */
export type FormSecrets = { calendlyToken?: string; metaCapiToken?: string; webhookHeaders?: Record<string, Record<string, string>> };

export type CalendlyBooking = {
  eventUri: string; inviteeUri: string | null; title: string | null; startTime: string | null; endTime: string | null; status: 'active' | 'canceled';
  location: string | null; eventTypeUri: string | null; name: string | null; email: string | null; phone: string | null;
  cancelUrl: string | null; rescheduleUrl: string | null; oldInviteeUri: string | null;
};

/**
 * Calendly pela API, com o token pessoal guardado cifrado no formulário (nunca vai para
 * o navegador): dados da reunião marcada, reuniões do período (para remarcações,
 * cancelamentos e reuniões marcadas direto no link) e o link de cada tipo de evento.
 */
@Injectable()
export class FormsCalendlyService {
  private readonly log = new Logger('calendly');
  private readonly box: SecretBox;
  private readonly users = new Map<string, string>();
  private readonly eventTypes = new Map<string, string>();

  constructor(@Inject(CONFIG) private readonly cfg: Config) {
    this.box = new SecretBox(cfg.masterKeys, cfg.currentKey);
  }

  /**
   * Segredos do formulário (tokens do Calendly e da API de Conversões, valores dos
   * cabeçalhos dos webhooks), cifrados com o identificador do formulário. Vazio = nada guardado.
   */
  seal(formId: string, secrets: FormSecrets): Buffer | null {
    const clean: FormSecrets = {};
    if (secrets.calendlyToken?.trim()) clean.calendlyToken = secrets.calendlyToken.trim();
    if (secrets.metaCapiToken?.trim()) clean.metaCapiToken = secrets.metaCapiToken.trim();
    const hh: Record<string, Record<string, string>> = {};
    for (const [w, h] of Object.entries(secrets.webhookHeaders ?? {})) {
      const vals = Object.fromEntries(Object.entries(h ?? {}).filter(([k, v]) => k && typeof v === 'string' && v));
      if (Object.keys(vals).length) hh[w] = vals;
    }
    if (Object.keys(hh).length) clean.webhookHeaders = hh;
    if (!Object.keys(clean).length) return null;
    return this.box.seal(Buffer.from(JSON.stringify(clean), 'utf8'), `qual_form:${formId}`);
  }

  open(formId: string, sealed: Buffer | null): FormSecrets {
    if (!sealed) return {};
    try {
      return JSON.parse(this.box.open(sealed, `qual_form:${formId}`).toString('utf8'));
    } catch {
      return {};
    }
  }

  async token(q: Q, formId: string): Promise<string | null> {
    const r = (await q.query<{ secrets: Buffer | null }>('select secrets from qual_forms where id = $1', [formId])).rows[0];
    return this.open(formId, r?.secrets ?? null).calendlyToken ?? null;
  }

  static isApiUri(u: unknown): u is string {
    return typeof u === 'string' && u.startsWith(`${CANON}/`) && u.length <= 300;
  }

  private async get(token: string, uri: string): Promise<any> {
    const url = uri.startsWith(CANON) ? this.cfg.CALENDLY_API_URL + uri.slice(CANON.length) : uri;
    const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`Calendly respondeu ${r.status}`);
    return r.json();
  }

  /**
   * Usuário dono do token. Tokens com permissões escolhidas podem não ter `users:read`:
   * nesse caso o usuário sai do próprio token (campo user_uuid), sem precisar ler /users/me.
   */
  private async userUri(token: string): Promise<{ uri: string; name: string | null }> {
    const hit = this.users.get(token);
    if (hit) return { uri: hit, name: null };
    try {
      const me = (await this.get(token, `${CANON}/users/me`)).resource;
      this.users.set(token, me.uri);
      return { uri: me.uri as string, name: me?.name ?? null };
    } catch (err) {
      const uuid = FormsCalendlyService.tokenUser(token);
      if (!uuid) throw err;
      const uri = `${CANON}/users/${uuid}`;
      // Confere que o token vale e pode ler as reuniões (scheduled_events:read).
      await this.get(token, `${CANON}/scheduled_events?user=${encodeURIComponent(uri)}&count=1`);
      this.users.set(token, uri);
      return { uri, name: null };
    }
  }

  /** user_uuid de um token pessoal do Calendly (JWT); só identifica, quem confere é o Calendly. */
  static tokenUser(token: string): string | null {
    try {
      const part = token.split('.')[1];
      if (!part) return null;
      const uuid = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))?.user_uuid;
      return typeof uuid === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(uuid) ? uuid : null;
    } catch {
      return null;
    }
  }

  /** Tipos de evento ativos do dono do token (para escolher qual a IA oferece). */
  async listEventTypes(token: string): Promise<{ uri: string; name: string; duration: number | null; url: string | null }[]> {
    const u = await this.userUri(token);
    const r = await this.get(token, `${CANON}/event_types?user=${encodeURIComponent(u.uri)}&active=true&count=100`);
    return (r?.collection ?? []).filter((e: any) => FormsCalendlyService.isApiUri(e?.uri)).map((e: any) => ({
      uri: e.uri as string, name: String(e.name ?? 'Evento').slice(0, 200), duration: typeof e.duration === 'number' ? e.duration : null,
      url: typeof e.scheduling_url === 'string' ? e.scheduling_url : null,
    }));
  }

  /**
   * Horários livres de um tipo de evento (o Calendly aceita até 7 dias por consulta), cada um
   * com o link que já abre aquele horário para a pessoa confirmar.
   */
  async availableTimes(token: string, eventType: string, from: Date, to: Date): Promise<{ start: Date; url: string }[]> {
    if (!FormsCalendlyService.isApiUri(eventType)) return [];
    const start = new Date(Math.max(from.getTime(), Date.now() + 60_000));
    const end = new Date(Math.min(to.getTime(), start.getTime() + 7 * 86_400_000 - 60_000));
    if (end <= start) return [];
    const r = await this.get(token,
      `${CANON}/event_type_available_times?event_type=${encodeURIComponent(eventType)}&start_time=${encodeURIComponent(start.toISOString())}&end_time=${encodeURIComponent(end.toISOString())}`);
    return (r?.collection ?? [])
      .filter((x: any) => x?.status === 'available' && typeof x.start_time === 'string' && typeof x.scheduling_url === 'string' && /^https:\/\//.test(x.scheduling_url))
      .map((x: any) => ({ start: new Date(x.start_time), url: x.scheduling_url as string }))
      .filter((x: { start: Date }) => !Number.isNaN(x.start.getTime()));
  }

  /** Confere o token (para avisar na tela se estiver errado). */
  async check(token: string): Promise<{ ok: boolean; name: string | null }> {
    try {
      const u = await this.userUri(token);
      return { ok: true, name: u.name };
    } catch {
      return { ok: false, name: null };
    }
  }

  private static booking(ev: any, inv: any): CalendlyBooking {
    const loc = ev?.location ?? {};
    const phone = inv?.text_reminder_number
      ?? (Array.isArray(inv?.questions_and_answers) ? inv.questions_and_answers.find((x: any) => /whats|telefone|celular|phone/i.test(String(x?.question ?? '')))?.answer : null)
      ?? null;
    return {
      eventUri: ev.uri, inviteeUri: inv?.uri ?? null, title: ev.name ?? null, startTime: ev.start_time ?? null, endTime: ev.end_time ?? null,
      status: ev.status === 'canceled' || inv?.status === 'canceled' ? 'canceled' : 'active',
      location: loc.join_url || loc.location || null, eventTypeUri: ev.event_type ?? null,
      name: inv?.name ?? null, email: inv?.email ? String(inv.email).toLowerCase() : null, phone: phone ? String(phone) : null,
      cancelUrl: inv?.cancel_url ?? null, rescheduleUrl: inv?.reschedule_url ?? null, oldInviteeUri: inv?.old_invitee ?? null,
    };
  }

  /**
   * A reunião existe no Calendly? true (marcada), false (não existe ou foi cancelada) ou null
   * (não deu para conferir agora: Calendly fora do ar ou token recusado).
   */
  async confirmed(token: string, eventUri: string): Promise<boolean | null> {
    const url = this.cfg.CALENDLY_API_URL + eventUri.slice(CANON.length);
    try {
      const r = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
      if (r.status === 404) return false;
      if (!r.ok) return null;
      const ev = ((await r.json()) as any)?.resource;
      return ev?.status !== 'canceled';
    } catch {
      return null;
    }
  }

  /** Reunião marcada pelo formulário (o Calendly avisa o navegador com os endereços do evento e do convidado). */
  async booking(token: string, eventUri: string, inviteeUri: string | null): Promise<CalendlyBooking | null> {
    try {
      const ev = (await this.get(token, eventUri)).resource;
      let inv: any = null;
      if (inviteeUri && FormsCalendlyService.isApiUri(inviteeUri)) inv = (await this.get(token, inviteeUri).catch(() => null))?.resource ?? null;
      if (!inv) inv = (await this.get(token, `${eventUri}/invitees?count=1`).catch(() => null))?.collection?.[0] ?? null;
      return FormsCalendlyService.booking(ev, inv);
    } catch (err) {
      this.log.warn(`reunião ${eventUri}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /** Reuniões do usuário do token a partir de `since` (marcadas e canceladas), com o convidado. */
  async recent(token: string, since: Date): Promise<CalendlyBooking[]> {
    const user = (await this.userUri(token)).uri;
    const out: CalendlyBooking[] = [];
    let next: string | null = `${CANON}/scheduled_events?user=${encodeURIComponent(user)}&min_start_time=${encodeURIComponent(since.toISOString())}&count=100&sort=start_time:asc`;
    for (let page = 0; next && page < 5; page++) {
      const r: any = await this.get(token, next);
      for (const ev of r.collection ?? []) {
        const inv = (await this.get(token, `${ev.uri}/invitees?count=1`).catch(() => null))?.collection?.[0] ?? null;
        out.push(FormsCalendlyService.booking(ev, inv));
      }
      next = r.pagination?.next_page ?? null;
    }
    return out;
  }

  /** Link público do tipo de evento (para saber se a reunião é do formulário). */
  async schedulingUrl(token: string, eventTypeUri: string): Promise<string | null> {
    const hit = this.eventTypes.get(eventTypeUri);
    if (hit) return hit;
    try {
      const url = (await this.get(token, eventTypeUri)).resource?.scheduling_url ?? null;
      if (url) this.eventTypes.set(eventTypeUri, url);
      return url;
    } catch {
      return null;
    }
  }
}
