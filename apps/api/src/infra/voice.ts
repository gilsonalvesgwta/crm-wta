// Operadoras de voz: cada uma liga, toca o áudio e avisa o resultado de um
// jeito. Aqui fica a tradução para um formato só (ligar, SMS, resposta da
// chamada e leitura dos avisos). Nada aqui guarda estado.
import { resolvePublicHost } from '../domain/net-guard.js';

export type VoiceProviderKind = 'twilio' | 'plivo' | 'telnyx' | 'zenvia' | 'infobip' | 'sip' | 'http' | 'velip';
export type CallStatus = 'queued' | 'answered' | 'no_answer' | 'busy' | 'failed' | 'machine' | 'canceled';

/** Conta da operadora: dados sem segredo e os segredos já abertos. */
export type VoiceAccount = { provider: VoiceProviderKind; config: Record<string, string>; secret: Record<string, string> };

export type CallRequest = {
  /** E.164 (+5511999998888). */
  to: string;
  /** MP3 público do áudio. */
  audioUrl: string;
  /** WAV 8 kHz público (centrais SIP/Asterisk). */
  audioWavUrl: string;
  /** Base dos avisos desta ligação: <APP_URL>/api/v1/public/voz/<conta>/<destinatário>. */
  callbackBase: string;
  /** Espera uma tecla depois do áudio. */
  digits: boolean;
  ringSeconds: number;
  machineDetection: boolean;
  /** Identificador nosso da ligação (destinatário). */
  reference: string;
  /** Áudio já guardado na operadora (Velip: "tf12345"). */
  providerAudioId?: string | null;
  /** Teclas aceitas (para operadoras que precisam saber antes: Velip). */
  keys?: string[];
  /** Recursos da Velip. */
  extras?: {
    /** Texto falado por voz sintética, em vez do áudio. */
    tts?: { text: string; voice: string | null } | null;
    /** Transferir para um atendente: ao apertar a tecla (ou ao atender, sem tecla). */
    transfer?: { to: string; key: string | null; record: boolean } | null;
    /** Tentar de novo quem não atende. */
    retries?: { times: number; everyMinutes: number } | null;
    /** Só ligar no horário permitido para o DDD do número. */
    dddHours?: boolean;
    /** Nome do contato (para o <NOME> do texto falado). */
    name?: string | null;
  };
};

/** O que um aviso da operadora diz sobre a ligação (campos ausentes: não mudou). */
export type CallEvent = { ref?: string; status?: CallStatus; final?: boolean; digits?: string; seconds?: number; recordingUrl?: string; reference?: string };

export class VoiceError extends Error {}

export type VoiceOptions = {
  /** Só nos testes: troca o endereço de todas as operadoras. */
  baseOverride?: string;
  /** Permite endereços internos (central na mesma rede). */
  allowPrivate: boolean;
  timeoutMs?: number;
};

/** Campos de cada operadora: o que é dado comum e o que é segredo (para a tela e a validação). */
export const PROVIDER_FIELDS: Record<VoiceProviderKind, { config: string[]; required: string[]; secret: string[]; sms: boolean }> = {
  twilio: { config: ['accountSid', 'from'], required: ['accountSid', 'from'], secret: ['authToken'], sms: true },
  plivo: { config: ['authId', 'from'], required: ['authId', 'from'], secret: ['authToken'], sms: true },
  telnyx: { config: ['applicationId', 'from', 'messagingProfileId'], required: ['applicationId', 'from'], secret: ['apiKey'], sms: true },
  zenvia: { config: ['from', 'apiBase'], required: [], secret: ['accessToken'], sms: true },
  infobip: { config: ['baseUrl', 'from'], required: ['baseUrl', 'from'], secret: ['apiKey'], sms: true },
  sip: { config: ['ariUrl', 'ariUser', 'endpoint', 'context', 'callerId'], required: ['ariUrl', 'ariUser', 'endpoint'], secret: ['ariPassword'], sms: false },
  http: { config: ['callUrl', 'smsUrl', 'from'], required: ['callUrl'], secret: ['authorization'], sms: true },
  velip: { config: ['baseUrl', 'callerId'], required: [], secret: ['tsid'], sms: true },
};

export const VELIP_DEFAULT_BASE = 'https://vox.velip.com.br';

// ---- Velip ---------------------------------------------------------------------------------

const velipBase = (acc: VoiceAccount) => `${(acc.config.baseUrl || VELIP_DEFAULT_BASE).replace(/\/+$/, '').replace(/\/api\/v2$/, '')}/api/v2`;

/** Chamada à API v2 da Velip: corpo JSON com o token; "status_code" 0 é sucesso. */
async function velip(acc: VoiceAccount, endpoint: string, body: Record<string, unknown>, o: VoiceOptions): Promise<Record<string, any>> {
  if (!acc.secret.tsid) throw new VoiceError('Falta o token (tsid) da Velip.');
  const url = `${velipBase(acc)}/${endpoint}.php`;
  if (acc.config.baseUrl) await guard(url, o);
  const r = await call(url, { json: { tsid: acc.secret.tsid, encoding: 'UTF-8', ...body }, headers: { authorization: `Bearer ${acc.secret.tsid}` } }, o);
  const b = obj(r.body);
  const ret = obj(b.return);
  const code = str(ret.status_code);
  if (r.status >= 300 || (code !== undefined && code !== '0')) {
    const msg = str(ret.status) ?? `erro ${r.status}`;
    if (r.status === 401 || ['100', '101', '102', '110', '114', '198'].includes(code ?? '')) {
      throw new VoiceError(`A Velip recusou as credenciais: ${msg}${code ? ` (código ${code})` : ''}.`);
    }
    throw new VoiceError(`A Velip recusou: ${msg}${code ? ` (código ${code})` : ''}.`);
  }
  return b;
}

/** Envia o áudio (MP3) para a Velip e devolve o identificador dela ("tf12345"). */
export async function velipUploadAudio(acc: VoiceAccount, mp3: Buffer, name: string, o: VoiceOptions): Promise<string> {
  const b = await velip(acc, 'CreateAudioFile', {
    audio64: `data:audio/mpeg;base64,${mp3.toString('base64')}`, name_up: 'crm-audio.mp3', name: name.slice(0, 80), ttswrt: '1',
  }, o);
  const id = str(obj(b.return).cdw_file);
  if (!id) throw new VoiceError('A Velip não devolveu o identificador do áudio.');
  return id;
}

/** Vozes sintéticas liberadas na conta da Velip. */
export async function velipVoices(acc: VoiceAccount, o: VoiceOptions): Promise<{ id: string; name: string; language: string | null; genre: string | null }[]> {
  const b = await velip(acc, 'GetTTSVoices', {}, o);
  return (Array.isArray(b.voices) ? b.voices : []).map((v: unknown) => obj(v)).filter((v: Record<string, any>) => str(v.cdwv_short))
    .map((v: Record<string, any>) => ({ id: str(v.cdwv_short)!, name: `${str(v.cdwv_name) ?? str(v.cdwv_short)}${str(v.cdwv_tit) ? ` · ${str(v.cdwv_tit)}` : ''}`,
      language: str(v.cdwv_language) ?? null, genre: str(v.cdwv_genre) ?? null }));
}

/** Áudios já cadastrados na conta da Velip. */
export async function velipAudios(acc: VoiceAccount, o: VoiceOptions): Promise<{ id: string; name: string; seconds: number | null; expires: string | null }[]> {
  const b = await velip(acc, 'GetAudiosList', { maxreg: 200 }, o);
  return (Array.isArray(b.audios) ? b.audios : []).map((v: unknown) => obj(v)).filter((v: Record<string, any>) => str(v.cdw_file))
    .map((v: Record<string, any>) => ({ id: str(v.cdw_file)!, name: str(v.cdw_name) ?? str(v.cdw_file)!, seconds: num(v.cdw_sec) ?? null, expires: str(v.cdw_expires) ?? null }));
}

/** "AAAA-MM-DD HH:MM:SS" no horário de Brasília (as datas da Velip vêm nesse fuso). */
export function brDateTime(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Só as tentativas feitas a partir de um momento (a tentativa atual; as anteriores já foram contadas). */
export function attemptsSince(calls: Record<string, unknown>[], since: Date): Record<string, unknown>[] {
  const from = brDateTime(new Date(since.getTime() - 60_000));
  return calls.filter((c) => {
    const date = str(c.date) ?? str(c.cd_date);
    const time = str(c.time_dial) ?? str(c.cd_time);
    return !date || !time || `${date} ${time}` >= from;
  });
}

/**
 * Identificador da ligação na Velip (ctid): ela guarda só 15 caracteres, então
 * mandamos os 15 primeiros dígitos do nosso identificador, sem os hífens
 * (ligação de teste: "t" + 14 dígitos).
 */
export function velipCtid(reference: string): string {
  const t = /^t-(.+)$/.exec(reference);
  return t ? `t${t[1]!.replace(/-/g, '').slice(0, 14)}` : reference.replace(/-/g, '').slice(0, 15);
}

/** Dígitos do ctid que voltou da Velip (sem hífens), para achar a ligação pelo começo do nosso identificador. */
export function ctidKey(ctid: string): string | null {
  const k = ctid.trim().toLowerCase().replace(/-/g, '');
  return /^t?[0-9a-f]{12,32}$/.test(k) ? k : null;
}

/**
 * Quantos dígitos do identificador comparar: a Velip devolve o ctid cortado
 * (15 ou 30 caracteres, conforme a tela ou a consulta), então a ligação é achada
 * pelos 13 primeiros dígitos, que existem em todas as formas.
 */
export const CTID_MATCH = 13;

/** Chave de um destinatário para achar a ligação na Velip. */
export function recipientCtidKeys(id: string): string[] {
  return [id.replace(/-/g, '').slice(0, CTID_MATCH)];
}

/** Data de hoje (ou de N dias atrás) em Brasília, "AAAA-MM-DD". */
export function brDate(daysAgo = 0, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(now.getTime() - daysAgo * 86_400_000));
}

/** Ligações da conta Velip num período (até 10 páginas de 5.000), para conferir o resultado de várias de uma vez. */
export async function velipCallList(acc: VoiceAccount, from: string, to: string, o: VoiceOptions): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let last: unknown;
  for (let page = 0; page < 10; page++) {
    const b = await velip(acc, 'GetCallStatus', { date_start: from, date_end: to, maxreg: 5000, ...(last ? { last_id: last } : {}) }, o);
    if (Array.isArray(b.calls)) out.push(...b.calls.map((c: unknown) => obj(c)));
    const pg = obj(obj(b.return).pagination);
    if (!pg.has_more || !pg.next_id) break;
    last = pg.next_id;
  }
  return out;
}

/**
 * Resultado de uma ligação a partir das tentativas que a Velip registrou com o
 * mesmo ctid: vale a atendida (se houver); senão, a última tentativa.
 */
export function velipPick(calls: Record<string, unknown>[]): CallEvent | null {
  if (!calls.length) return null;
  const evs = calls.map((c) => ({ c, ev: parseEvent('velip', 'velip', c) }));
  const answered = evs.find((x) => x.ev.status === 'answered') ?? evs.find((x) => x.ev.status === 'machine');
  if (answered) return answered.ev;
  const when = (c: Record<string, unknown>) => `${str(c.date) ?? str(c.cd_date) ?? ''} ${str(c.time_dial) ?? str(c.cd_time) ?? ''} ${String(c.cd_id ?? '').padStart(20, '0')}`;
  return evs.sort((a, b) => when(a.c).localeCompare(when(b.c))).at(-1)!.ev;
}

async function velipCall(acc: VoiceAccount, q: CallRequest, o: VoiceOptions): Promise<{ ref: string | null }> {
  const x = q.extras ?? {};
  const ctid = velipCtid(q.reference);
  // Retorno: pelas URLs cadastradas no painel da Velip (Integrações › Retornos webhook). O suporte da Velip
  // orienta não mandar também o rurl na requisição; só manda se a conta pedir (config.perCallReturn = "1").
  const body: Record<string, unknown> = {
    dest: digitsOf(q.to), ctid, ringtime: q.ringSeconds, httpdup: 0,
    ...(acc.config.perCallReturn === '1' ? { rurl: `${q.callbackBase}/velip` } : {}),
  };
  if (x.tts?.text) {
    body.text = x.tts.text;
    if (x.tts.voice) body.voice = x.tts.voice;
    if (x.name) body.nome = x.name;
  } else if (q.providerAudioId) {
    body.content = q.providerAudioId;
  } else {
    throw new VoiceError('Campanha sem áudio nem texto falado.');
  }
  if (acc.config.callerId) body.callerid = digitsOf(acc.config.callerId);
  // Caixa postal: a Velip liga o detector quando recebe o áudio para a secretária eletrônica (amd);
  // usamos o mesmo áudio, para o recado ficar gravado, e o resultado vem como "caixa postal".
  if (q.machineDetection && q.providerAudioId && !x.tts?.text) body.amd = q.providerAudioId;
  if (x.transfer?.to) {
    // Transferência: com tecla (type 2 + dtmfconf) ou direto ao atender (type 3).
    body.dest2 = x.transfer.to.replace(/[^\dA-Za-z]/g, '');
    if (x.transfer.key) { body.type = 2; body.dtmfconf = x.transfer.key; body.ndig = 1; body.dtime = 8; } else body.type = 3;
    if (x.transfer.record) { body.rec = 1; body.startrec = 'ini'; }
  } else if (q.digits && q.keys?.length) {
    // Confirmação: toca a pergunta e espera uma das teclas aceitas.
    body.type = 6;
    body.dtmfini = q.keys.join('|');
    body.dtmf = 'NO';
    body.dtmf2 = 'NO';
    body.dtime = 8;
  } else {
    body.type = 0;
  }
  // Novas tentativas: feitas pelo próprio CRM (pausa, horário e público conferidos a cada tentativa), sem o repeat da Velip.
  if (x.dddHours) body.bkddd = 1;
  const b = await velip(acc, 'MakeTTSCall', body, o);
  // Com novas tentativas (repeat) a Velip não devolve o cd_id: a ligação é achada depois pelo ctid.
  return { ref: str(obj(b.return).cd_id) ?? `ctid:${ctid}` };
}

export const ZENVIA_DEFAULT_BASE = 'https://api2.totalvoice.com.br';

// ---- Números -------------------------------------------------------------------------------

const digitsOf = (e164: string) => e164.replace(/\D/g, '');
/** Número nacional (DDD + número) quando é do Brasil; senão, os dígitos. */
export function nationalOf(e164: string): string {
  const d = digitsOf(e164);
  return d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
}
const plusOf = (n: string) => `+${digitsOf(n)}`;

// ---- HTTP ----------------------------------------------------------------------------------

function target(url: string, o: VoiceOptions): string {
  if (!o.baseOverride) return url;
  const u = new URL(url);
  const b = new URL(o.baseOverride);
  u.protocol = b.protocol;
  u.host = b.host;
  return u.toString();
}

/** Endereço informado pela empresa (central, API própria): só público, salvo se liberado. */
async function guard(url: string, o: VoiceOptions): Promise<void> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new VoiceError('Endereço inválido.');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new VoiceError('Use um endereço http(s).');
  if (o.baseOverride) return;
  try {
    await resolvePublicHost(u.hostname, o.allowPrivate);
  } catch {
    throw new VoiceError('Endereço interno ou inexistente.');
  }
}

type Req = { method?: string; headers?: Record<string, string>; json?: unknown; form?: Record<string, string>; basic?: [string, string] };

async function call(url: string, r: Req, o: VoiceOptions): Promise<{ status: number; body: unknown; text: string }> {
  const headers: Record<string, string> = { accept: 'application/json', ...(r.headers ?? {}) };
  let body: string | undefined;
  if (r.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(r.json);
  } else if (r.form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(r.form).toString();
  }
  if (r.basic) headers.authorization = `Basic ${Buffer.from(`${r.basic[0]}:${r.basic[1]}`).toString('base64')}`;
  let res: Response;
  try {
    res = await fetch(target(url, o), { method: r.method ?? 'POST', headers, body, signal: AbortSignal.timeout(o.timeoutMs ?? 15_000), redirect: 'error' });
  } catch (e) {
    throw new VoiceError(e instanceof Error && e.name === 'TimeoutError' ? 'A operadora demorou demais para responder.' : 'Não foi possível falar com a operadora.');
  }
  // A resposta inteira é lida (a lista de ligações da Velip passa de 1 MB); só o texto guardado para erros é cortado.
  const raw = (await res.text()).slice(0, 20_000_000);
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed, text: raw.slice(0, 20_000) };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' ? (v as Record<string, any>) : {});

/** Mensagem de erro curta da resposta da operadora. */
function failure(provider: string, r: { status: number; body: unknown; text: string }): VoiceError {
  const b = obj(r.body);
  const msg = str(b.message) ?? str(b.error_message) ?? str(obj(b.error).message) ?? str(b.error) ?? str(b.mensagem)
    ?? str(obj(obj(b.requestError).serviceException).text) ?? str(obj(b.errors?.[0]).detail) ?? str(obj(b.errors?.[0]).title);
  if (r.status === 401 || r.status === 403) return new VoiceError(`${provider} recusou as credenciais${msg ? `: ${msg}` : ''}.`);
  return new VoiceError(`${provider} recusou a ligação (${r.status})${msg ? `: ${msg.slice(0, 200)}` : ''}.`);
}

const need = (acc: VoiceAccount, ...keys: string[]) => {
  for (const k of keys) if (!acc.config[k] && !acc.secret[k]) throw new VoiceError(`Falta preencher "${k}" na operadora.`);
};

// ---- Ligar ---------------------------------------------------------------------------------

/** Faz a ligação e devolve o identificador da operadora. */
export async function placeCall(acc: VoiceAccount, q: CallRequest, o: VoiceOptions): Promise<{ ref: string | null }> {
  const cb = q.callbackBase;
  const c = acc.config;
  const s = acc.secret;
  switch (acc.provider) {
    case 'velip':
      return velipCall(acc, q, o);
    case 'twilio': {
      need(acc, 'accountSid', 'from', 'authToken');
      const form: Record<string, string> = {
        To: q.to, From: plusOf(c.from!), Url: `${cb}/atender`, Method: 'POST',
        StatusCallback: `${cb}/status`, StatusCallbackMethod: 'POST', Timeout: String(q.ringSeconds),
      };
      if (q.machineDetection) form.MachineDetection = 'Enable';
      const r = await call(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.accountSid!)}/Calls.json`, { form, basic: [c.accountSid!, s.authToken!] }, o);
      if (r.status >= 300) throw failure('A Twilio', r);
      return { ref: str(obj(r.body).sid) ?? null };
    }
    case 'telnyx': {
      // TeXML: mesma linguagem de resposta da Twilio.
      need(acc, 'applicationId', 'from', 'apiKey');
      const json: Record<string, unknown> = {
        To: q.to, From: plusOf(c.from!), Url: `${cb}/atender`, UrlMethod: 'POST',
        StatusCallback: `${cb}/status`, StatusCallbackMethod: 'POST', Timeout: q.ringSeconds,
      };
      if (q.machineDetection) json.MachineDetection = 'Enable';
      const r = await call(`https://api.telnyx.com/v2/texml/calls/${encodeURIComponent(c.applicationId!)}`, { json, headers: { authorization: `Bearer ${s.apiKey}` } }, o);
      if (r.status >= 300) throw failure('A Telnyx', r);
      const b = obj(r.body);
      return { ref: str(b.call_sid) ?? str(b.sid) ?? str(obj(b.data).call_sid) ?? str(obj(b.data).id) ?? null };
    }
    case 'plivo': {
      need(acc, 'authId', 'from', 'authToken');
      const json: Record<string, unknown> = {
        from: digitsOf(c.from!), to: digitsOf(q.to), answer_url: `${cb}/atender`, answer_method: 'POST',
        hangup_url: `${cb}/status`, hangup_method: 'POST', ring_timeout: q.ringSeconds,
      };
      if (q.machineDetection) json.machine_detection = 'true';
      const r = await call(`https://api.plivo.com/v1/Account/${encodeURIComponent(c.authId!)}/Call/`, { json, basic: [c.authId!, s.authToken!] }, o);
      if (r.status >= 300) throw failure('A Plivo', r);
      const b = obj(r.body);
      return { ref: str(b.request_uuid) ?? str(Array.isArray(b.request_uuid) ? b.request_uuid[0] : undefined) ?? null };
    }
    case 'zenvia': {
      // Zenvia Voz (antiga TotalVoice): toca o áudio e guarda a tecla; o resultado é consultado depois.
      need(acc, 'accessToken');
      const json: Record<string, unknown> = { numero_destino: nationalOf(q.to), url_audio: q.audioUrl, resposta_usuario: q.digits, gravar_audio: false };
      if (c.from) json.bina = nationalOf(c.from);
      if (q.machineDetection) json.detecta_caixa = true;
      const r = await call(`${(c.apiBase || ZENVIA_DEFAULT_BASE).replace(/\/+$/, '')}/audio`, { json, headers: { 'access-token': s.accessToken! } }, o);
      const b = obj(r.body);
      if (r.status >= 300 || b.sucesso === false) throw failure('A Zenvia', r);
      return { ref: str(obj(b.dados).id) ?? null };
    }
    case 'infobip': {
      need(acc, 'baseUrl', 'from', 'apiKey');
      const base = /^https?:\/\//.test(c.baseUrl!) ? c.baseUrl! : `https://${c.baseUrl}`;
      await guard(base, o);
      const msg: Record<string, unknown> = {
        from: digitsOf(c.from!), destinations: [{ to: digitsOf(q.to), messageId: q.reference }], audioFileUrl: q.audioUrl,
        notifyUrl: `${cb}/infobip`, notifyContentType: 'application/json', callbackData: q.reference, callTimeout: q.ringSeconds,
      };
      if (q.digits) msg.dtmfTimeout = 6;
      if (q.machineDetection) msg.machineDetection = 'hangup';
      const r = await call(`${base.replace(/\/+$/, '')}/tts/3/advanced`, { json: { messages: [msg] }, headers: { authorization: `App ${s.apiKey}` } }, o);
      if (r.status >= 300) throw failure('A Infobip', r);
      return { ref: str(obj(obj(r.body).messages?.[0]).messageId) ?? q.reference };
    }
    case 'sip': {
      // Central própria (Asterisk) pela ARI: liga e entra no roteiro "crm-voz", que toca o áudio e avisa o CRM.
      need(acc, 'ariUrl', 'ariUser', 'endpoint', 'ariPassword');
      await guard(c.ariUrl!, o);
      const endpoint = c.endpoint!.replace('{e164}', q.to).replace('{numero}', digitsOf(q.to)).replace('{nacional}', nationalOf(q.to));
      const params = new URLSearchParams({ endpoint, extension: 's', context: c.context || 'crm-voz', priority: '1', timeout: String(q.ringSeconds) });
      if (c.callerId) params.set('callerId', c.callerId);
      const r = await call(`${c.ariUrl!.replace(/\/+$/, '')}/ari/channels?${params.toString()}`, {
        json: { variables: { CRM_AUDIO: q.audioWavUrl, CRM_CB: `${cb}/sip`, CRM_DIGITS: q.digits ? '1' : '0' } }, basic: [c.ariUser!, s.ariPassword!],
      }, o);
      if (r.status >= 300) throw failure('A central', r);
      return { ref: str(obj(r.body).id) ?? null };
    }
    case 'http': {
      need(acc, 'callUrl');
      await guard(c.callUrl!, o);
      const r = await call(c.callUrl!, {
        json: { to: q.to, from: c.from || null, audioUrl: q.audioUrl, audioWavUrl: q.audioWavUrl, digits: q.digits, ringSeconds: q.ringSeconds,
          reference: q.reference, callbackUrl: `${cb}/http` },
        headers: s.authorization ? { authorization: s.authorization } : {},
      }, o);
      if (r.status >= 300) throw failure('A operadora', r);
      const b = obj(r.body);
      return { ref: str(b.id) ?? str(b.callId) ?? str(b.reference) ?? q.reference };
    }
  }
}

/** SMS pela mesma operadora. */
export async function sendSms(acc: VoiceAccount, to: string, text: string, o: VoiceOptions): Promise<void> {
  const c = acc.config;
  const s = acc.secret;
  let r: { status: number; body: unknown; text: string };
  switch (acc.provider) {
    case 'twilio':
      r = await call(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.accountSid!)}/Messages.json`,
        { form: { To: to, From: plusOf(c.from!), Body: text }, basic: [c.accountSid!, s.authToken!] }, o);
      break;
    case 'plivo':
      r = await call(`https://api.plivo.com/v1/Account/${encodeURIComponent(c.authId!)}/Message/`,
        { json: { src: digitsOf(c.from!), dst: digitsOf(to), text }, basic: [c.authId!, s.authToken!] }, o);
      break;
    case 'telnyx':
      r = await call('https://api.telnyx.com/v2/messages', {
        json: { from: plusOf(c.from!), to, text, ...(c.messagingProfileId ? { messaging_profile_id: c.messagingProfileId } : {}) },
        headers: { authorization: `Bearer ${s.apiKey}` },
      }, o);
      break;
    case 'zenvia':
      r = await call(`${(c.apiBase || ZENVIA_DEFAULT_BASE).replace(/\/+$/, '')}/sms`, { json: { numero_destino: nationalOf(to), mensagem: text }, headers: { 'access-token': s.accessToken! } }, o);
      if (obj(r.body).sucesso === false) r = { ...r, status: 400 };
      break;
    case 'infobip': {
      const base = /^https?:\/\//.test(c.baseUrl!) ? c.baseUrl! : `https://${c.baseUrl}`;
      await guard(base, o);
      r = await call(`${base.replace(/\/+$/, '')}/sms/2/text/advanced`,
        { json: { messages: [{ from: c.from, destinations: [{ to: digitsOf(to) }], text }] }, headers: { authorization: `App ${s.apiKey}` } }, o);
      break;
    }
    case 'http':
      if (!c.smsUrl) throw new VoiceError('Esta operadora não tem endereço de SMS configurado.');
      await guard(c.smsUrl, o);
      r = await call(c.smsUrl, { json: { to, from: c.from || null, text }, headers: s.authorization ? { authorization: s.authorization } : {} }, o);
      break;
    case 'sip':
      throw new VoiceError('A central SIP não manda SMS. Escolha outra operadora para o SMS.');
    case 'velip':
      // SMS da Velip: até 160 caracteres, celular brasileiro.
      await velip(acc, 'MakeSMS', { dest: digitsOf(to), message: text.slice(0, 160), httpdup: 0 }, o);
      return;
  }
  if (r.status >= 300) throw failure('A operadora', r);
}

// ---- Durante a ligação ------------------------------------------------------------------------

const xml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Resposta quando a pessoa atende (Twilio, Telnyx TeXML ou Plivo): toca o áudio e, se pedido, espera uma tecla. */
export function answerXml(provider: VoiceProviderKind, audioUrl: string, digits: boolean, keyUrl: string): string {
  const head = '<?xml version="1.0" encoding="UTF-8"?>';
  const play = `<Play>${xml(audioUrl)}</Play>`;
  if (!digits) return `${head}<Response>${play}<Hangup/></Response>`;
  if (provider === 'plivo') {
    return `${head}<Response><GetInput action="${xml(keyUrl)}" method="POST" inputType="dtmf" numDigits="1" digitEndTimeout="6" redirect="true">${play}</GetInput><Hangup/></Response>`;
  }
  return `${head}<Response><Gather input="dtmf" numDigits="1" timeout="6" action="${xml(keyUrl)}" method="POST">${play}</Gather><Hangup/></Response>`;
}

export const HANGUP_XML = '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>';

// ---- Avisos da operadora ----------------------------------------------------------------------

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
};
const dtmf = (v: unknown) => {
  const s = str(v)?.replace(/[^0-9*#]/g, '').slice(0, 20);
  return s || undefined;
};

/**
 * Lê o aviso de cada operadora. `kind` é o fim do endereço: atender, tecla,
 * status (Twilio, Telnyx, Plivo), infobip, sip, http ou zenvia.
 */
export function parseEvent(provider: VoiceProviderKind, kind: string, raw: unknown): CallEvent {
  const b = obj(raw);
  if (kind === 'tecla') return { digits: dtmf(b.Digits ?? b.digits) };
  if (kind === 'atender') {
    const machine = /^machine/.test(str(b.AnsweredBy) ?? '') || str(b.Machine) === 'true';
    return { ref: str(b.CallSid) ?? str(b.RequestUUID), status: machine ? 'machine' : 'answered' };
  }
  if (kind === 'status') {
    // Twilio/Telnyx: CallStatus; Plivo: CallStatus/HangupCause e Duration.
    const st = (str(b.CallStatus) ?? '').toLowerCase().replace(/_/g, '-');
    const seconds = num(b.CallDuration ?? b.Duration ?? b.BillDuration);
    const machine = /^machine/.test(str(b.AnsweredBy) ?? '') || str(b.Machine) === 'true';
    let status: CallStatus | undefined;
    if (st === 'completed') status = machine ? 'machine' : (seconds ?? 1) > 0 ? 'answered' : 'no_answer';
    else if (st === 'no-answer' || st === 'timeout') status = 'no_answer';
    else if (st === 'busy') status = 'busy';
    else if (st === 'failed') status = 'failed';
    else if (st === 'canceled' || st === 'cancel') status = 'canceled';
    const final = !!status;
    return { ref: str(b.CallSid) ?? str(b.RequestUUID), status, final, seconds };
  }
  if (kind === 'infobip') {
    const x = obj(Array.isArray(b.results) ? b.results[0] : b);
    const vc = obj(x.voiceCall);
    const group = (str(obj(x.status).groupName) ?? '').toUpperCase();
    const err = (str(obj(x.error).name) ?? '').toUpperCase();
    const seconds = num(vc.duration);
    let status: CallStatus = 'failed';
    if (/MACHINE/.test(err) || str(vc.machineDetection) === 'MACHINE') status = 'machine';
    else if (group === 'DELIVERED' && (seconds ?? 1) > 0) status = 'answered';
    else if (/NO_ANSWER|NOT_ANSWERED|TIMEOUT/.test(err)) status = 'no_answer';
    else if (/BUSY/.test(err)) status = 'busy';
    return { ref: str(x.messageId) ?? str(x.callbackData), status, final: true, seconds, digits: dtmf(vc.dtmfCodes ?? x.dtmfCodes) };
  }
  if (kind === 'sip') {
    // Roteiro do Asterisk: ?evento=tecla&tecla=1 ou ?evento=fim&status=ANSWER&duracao=12.
    if (str(b.evento) === 'tecla') return { digits: dtmf(b.tecla) };
    const st = (str(b.status) ?? '').toUpperCase();
    const seconds = num(b.duracao);
    const status: CallStatus = st === 'ANSWER' || ((seconds ?? 0) > 0 && !st) ? 'answered' : st === 'BUSY' ? 'busy' : st === 'NOANSWER' || st === 'CANCEL' ? 'no_answer'
      : st === 'MACHINE' ? 'machine' : 'failed';
    return { status, final: true, seconds };
  }
  if (kind === 'zenvia') {
    // Consulta GET /audio/{id} ou aviso configurado no painel: { dados: { status, duracao_segundos, resposta } }.
    const d = obj(b.dados ?? b);
    const st = (str(d.status) ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const seconds = num(d.duracao_segundos ?? d.duracao_falada_segundos);
    let status: CallStatus | undefined;
    if (/caixa|secretaria/.test(st)) status = 'machine';
    else if (/nao atendida|sem resposta|nao atend/.test(st)) status = 'no_answer';
    else if (/atendida|finalizada|concluida/.test(st)) status = (seconds ?? 1) > 0 ? 'answered' : 'no_answer';
    else if (/ocupad/.test(st)) status = 'busy';
    else if (/falha|erro|invalid|sem saldo|cancel/.test(st)) status = 'failed';
    return { ref: str(d.id), status, final: !!status, seconds, digits: dtmf(d.resposta ?? d.resposta_usuario) };
  }
  if (kind === 'velip') {
    // Fim da ligação (rurl / URL campanha) ou eventos durante a ligação (URL atendimento: callstart, digit).
    const x = obj(Array.isArray(b.calls) ? b.calls[0] : b);
    const ev = (str(x.event) ?? str(x.evento) ?? str(x.type_event) ?? '').toLowerCase();
    const ref = str(x.cd_id) ?? str(x.cdid) ?? undefined;
    const reference = str(x.ctid) ?? str(x.cd_ctid) ?? undefined;
    if (ev === 'callstart') return { ref, reference, status: 'answered' };
    if (ev === 'digit' || ev === 'dtmf') return { ref, reference, digits: dtmf(x.digit ?? x.dtmf ?? x.value ?? x.resp ?? x.resp_1) };
    if (ev === 'recstart' || ev === 'recend') return { ref, reference };
    // Consulta (GetCallStatus): cd_status OK/NOANSWER/BUSY...; retorno de fim de ligação: cd_called_status OK/NA/EK/CK/BK/IK.
    const st = (str(x.cd_status) ?? str(x.status) ?? '').toUpperCase();
    const called = (str(x.cd_called_status) ?? '').toUpperCase();
    const seconds = num(x.dur ?? x.cd_time_sec ?? x.cd_dur);
    // Caixa postal: "MA" na consulta (GetCallStatus) e "MACHINE" no retorno da conta; "HM"/"HUMAN" é pessoa.
    const machine = ['MA', 'MACHINE'].includes((str(x.cd_amdasw) ?? '').toUpperCase());
    let status: CallStatus | undefined;
    if (st === 'OK' || (!st && called === 'OK')) status = machine ? 'machine' : 'answered';
    else if (st === 'NOANSWER' || st === 'CANCEL' || st === 'NAE' || st === 'NA' || (!st && called === 'NA')) status = 'no_answer';
    else if (st === 'BUSY') status = 'busy';
    else if (st === 'SK') status = 'canceled';
    else if (st) status = 'failed';
    else if (called) status = 'failed'; // EK/IK número errado ou inexistente; CK/BK bloqueio
    const rec = str(x.cdr_url);
    return { ref, reference, status, final: !!status, seconds, digits: dtmf(x.resp_1 ?? x.cd_resp_1 ?? x.cd_resp1), ...(rec && /^https?:\/\//.test(rec) ? { recordingUrl: rec } : {}) };
  }
  // API própria (http): { status, digits, duration }.
  const st = str(b.status) as CallStatus | undefined;
  const ok: CallStatus[] = ['answered', 'no_answer', 'busy', 'failed', 'machine', 'canceled'];
  return { ref: str(b.reference) ?? str(b.id), status: st && ok.includes(st) ? st : undefined, final: !!(st && ok.includes(st)), seconds: num(b.duration ?? b.seconds), digits: dtmf(b.digits) };
}

/** Zenvia: pergunta o resultado de uma ligação. */
export async function pollCall(acc: VoiceAccount, ref: string, o: VoiceOptions): Promise<CallEvent | null> {
  if (acc.provider === 'velip') {
    const b = await velip(acc, 'GetCallStatus', ref.startsWith('ctid:') ? { ctid: ref.slice(5) } : { cd_id: ref }, o).catch(() => null);
    return b && Array.isArray(b.calls) ? velipPick(b.calls.map((c: unknown) => obj(c))) : null;
  }
  if (acc.provider !== 'zenvia') return null;
  const r = await call(`${(acc.config.apiBase || ZENVIA_DEFAULT_BASE).replace(/\/+$/, '')}/audio/${encodeURIComponent(ref)}`,
    { method: 'GET', headers: { 'access-token': acc.secret.accessToken! } }, o);
  if (r.status >= 300) return null;
  return parseEvent('zenvia', 'zenvia', r.body);
}

/** Confere as credenciais sem ligar (quando a operadora permite). */
export async function checkAccount(acc: VoiceAccount, o: VoiceOptions): Promise<void> {
  const c = acc.config;
  const s = acc.secret;
  let r: { status: number; body: unknown; text: string } | null = null;
  switch (acc.provider) {
    case 'twilio':
      r = await call(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.accountSid!)}.json`, { method: 'GET', basic: [c.accountSid!, s.authToken!] }, o);
      break;
    case 'plivo':
      r = await call(`https://api.plivo.com/v1/Account/${encodeURIComponent(c.authId!)}/`, { method: 'GET', basic: [c.authId!, s.authToken!] }, o);
      break;
    case 'telnyx':
      r = await call('https://api.telnyx.com/v2/balance', { method: 'GET', headers: { authorization: `Bearer ${s.apiKey}` } }, o);
      break;
    case 'zenvia':
      r = await call(`${(c.apiBase || ZENVIA_DEFAULT_BASE).replace(/\/+$/, '')}/saldo`, { method: 'GET', headers: { 'access-token': s.accessToken! } }, o);
      if (obj(r.body).sucesso === false) r = { ...r, status: 401 };
      break;
    case 'infobip': {
      const base = /^https?:\/\//.test(c.baseUrl!) ? c.baseUrl! : `https://${c.baseUrl}`;
      await guard(base, o);
      r = await call(`${base.replace(/\/+$/, '')}/account/1/balance`, { method: 'GET', headers: { authorization: `App ${s.apiKey}` } }, o);
      break;
    }
    case 'sip':
      await guard(c.ariUrl!, o);
      r = await call(`${c.ariUrl!.replace(/\/+$/, '')}/ari/asterisk/info`, { method: 'GET', basic: [c.ariUser!, s.ariPassword!] }, o);
      break;
    case 'http':
      await guard(c.callUrl!, o);
      return;
    case 'velip':
      await velip(acc, 'GetUserID', {}, o);
      return;
  }
  if (r && r.status >= 300) throw failure(acc.provider === 'sip' ? 'A central' : 'A operadora', r);
}
