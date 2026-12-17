import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { greeting, phoneLabel, render } from '../domain/automations.js';
import type { ExtraWhen, KeyAction, VoiceSettings } from '../domain/campaigns.js';
import { normalizePhone } from '../domain/contact-data.js';
import { cleanFirstName, cleanName } from '../domain/names.js';
import { SecretBox } from '../domain/secrets.js';
import type { VoiceProviderInput } from '../domain/voice.js';
import { Problem } from '../http/problem.js';
import { AudioError, convertForPhone } from '../infra/audio.js';
import { Db, type Q } from '../infra/db.js';
import {
  HANGUP_XML, PROVIDER_FIELDS, VoiceError, answerXml, attemptsSince, checkAccount, CTID_MATCH, ctidKey, parseEvent, placeCall, pollCall, recipientCtidKeys, sendSms, velipAudios, velipCallList, velipPick, brDate, velipUploadAudio, velipVoices,
  type CallEvent, type CallStatus, type VoiceAccount, type VoiceOptions, type VoiceProviderKind,
} from '../infra/voice.js';
import { memberJson } from './fields.js';
import { SUCCESS_TAGS } from './sql.js';
import { FilesService } from './files.service.js';
import { IgFlowsService } from './ig-flows.service.js';
import { MessagesService } from './messages.service.js';

const COLUMNS = `v.id, v.name, v.provider, v.config, v.secret_hint as "secretHint", v.status, v.last_error as "lastError",
  v.tested_at as "testedAt", v.created_at as "createdAt", v.updated_at as "updatedAt", ${memberJson('v.created_by')} as "createdBy"`;

/** Ligação de teste (fora de campanha): "t-<áudio>". */
const TEST_RID = /^t-([0-9a-f-]{36})$/;
const KINDS = new Set(['atender', 'tecla', 'status', 'infobip', 'sip', 'http', 'zenvia', 'velip']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Recipient = {
  id: string; contact_id: string; address: string; campaign_id: string; call_status: CallStatus | null; call_digits: string | null;
  call_ended_at: Date | null; call_extras: Record<string, string>; voice: VoiceSettings; file_id: string | null; voice_provider_id: string | null;
  success_tag_id: string | null; success_tags: string[]; tenant_name: string; tenant_timezone: string; name: string; first_name: string | null; owner_membership_id: string | null; owner_name: string | null;
  email: string | null; phone: string | null;
  call_attempts: number; campaign_status: string;
};

/** Variáveis do WhatsApp/SMS da ligação (as mesmas do envio da campanha, com {{saudacao}} no fuso da empresa). */
function recipientVars(rec: Recipient) {
  const hi = greeting(rec.tenant_timezone || 'America/Sao_Paulo');
  return { nome: cleanName(rec.name), primeiro_nome: cleanFirstName(rec.first_name, rec.name), empresa: rec.tenant_name, responsavel: rec.owner_name,
    email: rec.email ?? '', telefone: phoneLabel(rec.phone ?? null),
    saudacao: hi, cumprimento: hi };
}

/**
 * Campanhas de voz: cadastro das operadoras, áudio público para a ligação,
 * a ligação em si e os avisos de resultado (tecla, atendeu, não atendeu),
 * com o WhatsApp e o SMS que saem junto.
 */
/** Fim da última tentativa (com folga de 10 minutos) quando a campanha tenta de novo quem não atende. */
export function retryUntil(v: VoiceSettings | null | undefined, sentAt: Date | null | undefined): Date | null {
  const rt = v?.retries;
  if (!rt || !sentAt) return null;
  return new Date(sentAt.getTime() + (rt.times * rt.everyMinutes + 10) * 60_000);
}

/** Duração estimada do texto falado (voz sintética em português: ~14 letras por segundo). */
export function ttsSeconds(text: string): number {
  return Math.max(1, Math.round(text.replace(/<NOME>/gi, 'Fulano').replace(/\s+/g, ' ').trim().length / 14) + 1);
}

export type ResultKind = 'answered' | 'machine' | 'missed';

/** Resultado final da ligação para escolher a mensagem: atendeu, caixa postal ou não atendeu (falha: nenhuma). */
export function resultKind(status: CallStatus): ResultKind | null {
  return status === 'answered' ? 'answered' : status === 'machine' ? 'machine' : status === 'no_answer' || status === 'busy' ? 'missed' : null;
}

/** Texto do WhatsApp pelo resultado (vazio: não manda). */
export function byResultText(w: { text: string; machineText?: string; missedText?: string }, kind: ResultKind): string {
  return (kind === 'answered' ? w.text : kind === 'machine' ? w.machineText : w.missedText)?.trim() ?? '';
}

/** Etiquetas a marcar pelo resultado final da ligação (sem repetir). */
export function resultTagsFor(rec: { success_tags?: string[] | null; voice: VoiceSettings | null }, status: CallStatus): string[] {
  const kind = resultKind(status);
  if (!kind) return [];
  const t = rec.voice?.resultTags;
  return [...new Set([
    ...(kind === 'answered' ? rec.success_tags ?? [] : []),
    ...(t?.any ?? []),
    ...(kind === 'machine' ? t?.machine ?? [] : []),
    ...(kind === 'missed' ? t?.missed ?? [] : []),
  ])];
}

/** Motivo gravado quando a operadora não informa o resultado da ligação. */
export const SILENT_REASON = 'A operadora não avisou o resultado da ligação.';

@Injectable()
export class VoiceService {
  private readonly log = new Logger('voz');
  private readonly box: SecretBox;
  private readonly signKey: Buffer;
  private readonly cache = new Map<string, Buffer>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(IgFlowsService) private readonly media: IgFlowsService,
    @Inject(MessagesService) private readonly messages: MessagesService,
  ) {
    this.box = new SecretBox(cfg.masterKeys, cfg.currentKey);
    this.signKey = createHmac('sha256', cfg.masterKeys[cfg.currentKey]!).update('voice-url-signing').digest();
  }

  private get opts(): VoiceOptions {
    return { baseOverride: this.cfg.VOICE_PROVIDER_BASE_URL, allowPrivate: this.cfg.CHANNEL_ALLOW_PRIVATE_HOSTS };
  }

  private get base(): string {
    return this.cfg.APP_URL.replace(/\/+$/, '');
  }

  private sign(v: string): string {
    return createHmac('sha256', this.signKey).update(v).digest('base64url').slice(0, 32);
  }

  private verify(v: string, sig: string): boolean {
    const a = Buffer.from(this.sign(v));
    const b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  // ---- Operadoras ------------------------------------------------------------------------------

  /** Endereço dos avisos desta operadora (vai no cadastro da central/API própria). */
  callbackBase(providerId: string, rid: string): string {
    return `${this.base}/api/v1/public/voz/${providerId}.${this.sign(`voz:${providerId}`)}/${rid}`;
  }

  private view(row: Record<string, unknown> & { id: string; provider: VoiceProviderKind }) {
    return {
      ...row, sms: PROVIDER_FIELDS[row.provider].sms, callbackUrl: this.callbackBase(row.id, '{destinatario}'),
      // Endereço único (sem o destinatário) para telas de retorno da operadora, ex.: "URL atendimento" da Velip.
      accountUrl: `${this.callbackBase(row.id, 'conta')}/${row.provider === 'velip' ? 'velip' : 'http'}`,
    };
  }

  async list(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query(`select ${COLUMNS} from voice_providers v order by v.created_at`);
      return { items: r.rows.map((x) => this.view(x as never)) };
    });
  }

  private async row(q: Q, id: string) {
    const r = await q.query(`select ${COLUMNS} from voice_providers v where v.id = $1`, [id]);
    if (!r.rows[0]) throw Problem.notFound('Operadora não encontrada.');
    return this.view(r.rows[0] as never);
  }

  private clean(b: VoiceProviderInput) {
    const f = PROVIDER_FIELDS[b.provider];
    const config = Object.fromEntries(f.config.filter((k) => b.config[k]).map((k) => [k, b.config[k]!]));
    const secret = b.secret ? Object.fromEntries(f.secret.filter((k) => b.secret![k]).map((k) => [k, b.secret![k]!])) : null;
    return { config, secret };
  }

  private missing(provider: VoiceProviderKind, config: Record<string, string>, hasSecret: boolean) {
    const f = PROVIDER_FIELDS[provider];
    const errors = f.required.filter((k) => !config[k]).map((k) => ({ field: `config.${k}`, message: 'Preencha este campo.' }));
    if (!hasSecret && f.secret.length && provider !== 'http') errors.push({ field: `secret.${f.secret[0]}`, message: 'Preencha este campo.' });
    for (const k of ['ariUrl', 'callUrl', 'smsUrl', 'apiBase'] as const) {
      if (config[k] && !/^https?:\/\/[^\s]+$/.test(config[k]!)) errors.push({ field: `config.${k}`, message: 'Use um endereço que começa com http:// ou https://.' });
    }
    if (config.from && !/^\+?[\d\s()-]{8,20}$/.test(config.from) && provider !== 'infobip') errors.push({ field: 'config.from', message: 'Informe o número com DDD (ex.: +55 11 3333-4444).' });
    if (errors.length) throw Problem.badRequest('Falta completar a operadora.', errors);
  }

  private seal(tenantId: string, id: string, secret: Record<string, string>): Buffer {
    return this.box.seal(Buffer.from(JSON.stringify(secret), 'utf8'), `voz:${tenantId}:${id}`);
  }

  private hint(secret: Record<string, string>): string | null {
    const v = Object.values(secret)[0];
    return v ? v.slice(-4) : null;
  }

  async create(actor: Actor, b: VoiceProviderInput) {
    const { config, secret } = this.clean(b);
    this.missing(b.provider, config, !!secret && Object.keys(secret).length > 0);
    return this.db.app(tenantCtx(actor), async (q) => {
      const id = randomUUID();
      await q.query(
        `insert into voice_providers (id, tenant_id, name, provider, config, secret, secret_hint, created_by)
         values ($1, app.tenant_id(), $2, $3, $4, $5, $6, $7)`,
        [id, b.name, b.provider, JSON.stringify(config), secret && Object.keys(secret).length ? this.seal(actor.tenantId!, id, secret) : null,
          secret ? this.hint(secret) : null, actor.membershipId]);
      await audit(q, actor, 'voice_provider.create', 'voice_provider', id, { name: b.name, provider: b.provider });
      return this.row(q, id);
    });
  }

  async update(actor: Actor, id: string, b: VoiceProviderInput) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const cur = (await q.query<{ provider: string; secret: Buffer | null }>('select provider, secret from voice_providers where id = $1', [id])).rows[0];
      if (!cur) throw Problem.notFound('Operadora não encontrada.');
      const { config, secret } = this.clean(b);
      // Trocou de operadora: os segredos antigos não valem.
      const keep = !secret && cur.provider === b.provider ? cur.secret : null;
      this.missing(b.provider, config, !!keep || (!!secret && Object.keys(secret).length > 0));
      await q.query(
        `update voice_providers set name = $2, provider = $3, config = $4, status = 'untested', last_error = null,
                secret = coalesce($5, case when $7 then secret end), secret_hint = case when $5::bytea is not null then $6 when $7 then secret_hint end
          where id = $1`,
        [id, b.name, b.provider, JSON.stringify(config), secret && Object.keys(secret).length ? this.seal(actor.tenantId!, id, secret) : null,
          secret ? this.hint(secret) : null, !!keep]);
      await audit(q, actor, 'voice_provider.update', 'voice_provider', id, { name: b.name, provider: b.provider, secretChanged: !!secret });
      return this.row(q, id);
    });
  }

  async remove(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      const busy = await q.query(`select 1 from campaigns where voice_provider_id = $1 and status in ('scheduled', 'sending', 'paused') limit 1`, [id]);
      if (busy.rowCount) throw Problem.conflict('Há campanha de voz usando esta operadora. Cancele ou termine a campanha antes.');
      const r = await q.query('delete from voice_providers where id = $1', [id]);
      if (!r.rowCount) throw Problem.notFound('Operadora não encontrada.');
      await audit(q, actor, 'voice_provider.delete', 'voice_provider', id, {});
    });
  }

  /** Conta com os segredos abertos (só dentro do servidor). */
  private async account(q: Q, tenantId: string, id: string): Promise<VoiceAccount & { id: string; name: string }> {
    const r = (await q.query<{ id: string; name: string; provider: VoiceProviderKind; config: Record<string, string>; secret: Buffer | null }>(
      'select id, name, provider, config, secret from voice_providers where id = $1', [id])).rows[0];
    if (!r) throw new VoiceError('Operadora não encontrada.');
    const secret = r.secret ? JSON.parse(this.box.open(r.secret, `voz:${tenantId}:${id}`).toString('utf8')) as Record<string, string> : {};
    return { id: r.id, name: r.name, provider: r.provider, config: r.config ?? {}, secret };
  }

  /**
   * Velip: o áudio da biblioteca vai uma vez para a conta da Velip; o
   * identificador dela fica guardado (próximas ligações usam o mesmo).
   */
  private async providerAudio(tenantId: string, acc: VoiceAccount & { id: string }, fileId: string): Promise<string> {
    const ctx = { tenantId, userId: null };
    const cached = await this.db.app(ctx, async (q) => (await q.query<{ id: string | null }>(
      'select audio_cache ->> $2 as id from voice_providers where id = $1', [acc.id, fileId])).rows[0]?.id ?? null);
    if (cached) return cached;
    const { raw, name } = await this.db.app(ctx, async (q) => {
      const f = (await q.query<{ original_name: string; content_type: string }>('select original_name, content_type from files where id = $1 and deleted_at is null', [fileId])).rows[0];
      if (!f?.content_type.startsWith('audio/')) throw new VoiceError('O áudio da campanha não existe mais na biblioteca.');
      return { raw: await this.files.readIn(q, fileId), name: f.original_name };
    });
    const mp3 = await convertForPhone(raw, 'mp3').catch(() => { throw new VoiceError('Não foi possível preparar o áudio.'); });
    const id = await velipUploadAudio(acc, mp3, `CRM - ${name}`, this.opts);
    await this.db.app(ctx, (q) => q.query(`update voice_providers set audio_cache = audio_cache || jsonb_build_object($2::text, $3::text) where id = $1`, [acc.id, fileId, id]));
    return id;
  }

  /** Velip: vozes sintéticas e áudios já cadastrados na conta (para escolher na campanha). */
  async velipCatalog(actor: Actor, id: string) {
    const tenantId = actor.tenantId!;
    const acc = await this.db.app(tenantCtx(actor), (q) => this.account(q, tenantId, id).catch(() => { throw Problem.notFound('Operadora não encontrada.'); }));
    if (acc.provider !== 'velip') throw Problem.notFound('Operadora não encontrada.');
    try {
      const [voices, audios] = await Promise.all([velipVoices(acc, this.opts), velipAudios(acc, this.opts)]);
      return { voices, audios };
    } catch (e) {
      throw Problem.badRequest(e instanceof VoiceError ? e.message : 'Não foi possível falar com a Velip.');
    }
  }

  /**
   * Teste: confere as credenciais e, com um telefone, faz uma ligação de verdade
   * tocando o áudio. A operadora só fica "testada" quando a ligação é atendida.
   */
  async test(actor: Actor, id: string, b: { to: string | null; audioFileId?: string | null }) {
    const tenantId = actor.tenantId!;
    const acc = await this.db.app(tenantCtx(actor), (q) => this.account(q, tenantId, id).catch(() => { throw Problem.notFound('Operadora não encontrada.'); }));
    const fail = async (msg: string) => {
      await this.db.app(tenantCtx(actor), (q) => q.query(`update voice_providers set status = 'error', last_error = $2, tested_at = now() where id = $1`, [id, msg.slice(0, 500)]));
      throw Problem.badRequest(msg);
    };
    try {
      await checkAccount(acc, this.opts);
    } catch (e) {
      return fail(e instanceof VoiceError ? e.message : 'Não foi possível falar com a operadora.');
    }
    if (!b.to) {
      await this.db.app(tenantCtx(actor), (q) => q.query('update voice_providers set last_error = null where id = $1', [id]));
      return { ...(await this.db.app(tenantCtx(actor), (q) => this.row(q, id))), checked: true, called: false };
    }
    const to = normalizePhone(b.to);
    if (!to) throw Problem.badRequest('Telefone inválido.', [{ field: 'to', message: 'Informe o telefone com DDD.' }]);
    if (!b.audioFileId) throw Problem.badRequest('Escolha o áudio do teste.', [{ field: 'audioFileId', message: 'Escolha ou grave um áudio.' }]);
    await this.db.app(tenantCtx(actor), (q) => this.assertAudio(q, b.audioFileId!));
    try {
      const rid = `t-${b.audioFileId}`;
      const providerAudioId = acc.provider === 'velip' ? await this.providerAudio(tenantId, acc, b.audioFileId) : null;
      const r = await placeCall(acc, {
        providerAudioId, keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
        to, audioUrl: this.audioUrl(tenantId, b.audioFileId, 'mp3'), audioWavUrl: this.audioUrl(tenantId, b.audioFileId, 'wav'),
        callbackBase: this.callbackBase(id, rid), digits: true, ringSeconds: 30, machineDetection: false, reference: rid,
      }, this.opts);
      await this.db.app(tenantCtx(actor), async (q) => {
        await q.query(`update voice_providers set last_error = null, tested_at = now() where id = $1`, [id]);
        await audit(q, actor, 'voice_provider.test_call', 'voice_provider', id, { ref: r.ref });
      });
      return { ...(await this.db.app(tenantCtx(actor), (q) => this.row(q, id))), checked: true, called: true, ref: r.ref };
    } catch (e) {
      return fail(e instanceof VoiceError ? e.message : 'Não foi possível fazer a ligação.');
    }
  }

  // ---- Áudio -------------------------------------------------------------------------------------

  /** Áudios da biblioteca de mídia (para escolher na campanha). */
  async audios(actor: Actor) {
    return this.db.app(tenantCtx(actor), async (q) => ({
      items: (await q.query(
        `select f.id, f.original_name as name, f.content_type as "contentType", f.size_bytes::int as size, f.created_at as "createdAt"
           from files f where f.purpose = 'media' and f.deleted_at is null and f.content_type like 'audio/%' order by f.created_at desc limit 200`)).rows,
    }));
  }

  /** Áudio gravado na hora ou enviado (qualquer formato): vira MP3 e entra na biblioteca de mídia. */
  async uploadAudio(actor: Actor, name: string, data: Buffer) {
    let mp3: Buffer;
    try {
      mp3 = await convertForPhone(data, 'mp3');
    } catch (e) {
      throw Problem.badRequest(e instanceof AudioError ? e.message : 'Não foi possível ler o áudio.', [{ field: 'file', message: 'Envie um áudio (MP3, WAV, M4A, OGG) ou grave de novo.' }]);
    }
    const base = path.basename(name, path.extname(name)).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'Áudio da ligação';
    return this.media.uploadMedia(actor, `${base}.mp3`, mp3);
  }

  private async assertAudio(q: Q, fileId: string) {
    const f = await q.query<{ content_type: string }>(`select content_type from files where id = $1 and deleted_at is null`, [fileId]);
    if (!f.rows[0] || !f.rows[0].content_type.startsWith('audio/')) throw Problem.badRequest('Áudio inválido.', [{ field: 'audioFileId', message: 'Escolha um áudio da biblioteca.' }]);
  }

  /** Endereço público assinado do áudio, no formato da ligação (vale 2 dias). */
  audioUrl(tenantId: string, fileId: string, fmt: 'mp3' | 'wav'): string {
    const exp = Math.floor(Date.now() / 1000) + 2 * 86400;
    const payload = Buffer.from(`${tenantId}.${fileId}.${exp}`).toString('base64url');
    return `${this.base}/api/v1/public/voz/audio/${payload}.${this.sign(`audio:${payload}:${fmt}`)}.${fmt}`;
  }

  /** Abre o áudio assinado, convertido (com cache em memória). */
  async openAudio(token: string): Promise<{ data: Buffer; contentType: string }> {
    const m = /^([A-Za-z0-9_-]{20,200})\.([A-Za-z0-9_-]{32})\.(mp3|wav)$/.exec(token);
    if (!m || !this.verify(`audio:${m[1]}:${m[3]}`, m[2]!)) throw Problem.notFound();
    const [tenantId, fileId, exp] = Buffer.from(m[1]!, 'base64url').toString().split('.');
    if (!tenantId || !fileId || !UUID.test(fileId) || Number(exp) * 1000 < Date.now()) throw Problem.notFound();
    const fmt = m[3] as 'mp3' | 'wav';
    const key = `${fileId}.${fmt}`;
    let data = this.cache.get(key);
    if (!data) {
      const raw = await this.db.app({ tenantId, userId: null }, async (q) => {
        const f = await q.query<{ content_type: string }>('select content_type from files where id = $1 and deleted_at is null', [fileId]);
        if (!f.rows[0]?.content_type.startsWith('audio/')) throw Problem.notFound();
        return this.files.readIn(q, fileId);
      });
      data = await convertForPhone(raw, fmt).catch(() => { throw Problem.notFound(); });
      this.cache.set(key, data);
      // Guarda só os mais recentes.
      while (this.cache.size > 30) this.cache.delete(this.cache.keys().next().value!);
    }
    return { data, contentType: fmt === 'mp3' ? 'audio/mpeg' : 'audio/wav' };
  }

  private readonly lengths = new Map<string, number | null>();

  /**
   * Quanto dura a mensagem da campanha, em segundos: o áudio da biblioteca
   * (medido), o áudio da Velip (informado por ela) ou o texto falado (estimado).
   */
  async messageSeconds(tenantId: string, k: { voice: VoiceSettings | null; file_id: string | null; voice_provider_id: string | null }): Promise<{ seconds: number | null; estimated: boolean }> {
    const v = k.voice ?? ({} as VoiceSettings);
    if (v.tts?.text) return { seconds: ttsSeconds(v.tts.text), estimated: true };
    const key = v.providerAudioId ? `velip:${k.voice_provider_id}:${v.providerAudioId}` : k.file_id ? `file:${k.file_id}` : null;
    if (!key) return { seconds: null, estimated: false };
    if (!this.lengths.has(key)) {
      let seconds: number | null = null;
      try {
        if (v.providerAudioId && k.voice_provider_id) {
          const acc = await this.db.app({ tenantId, userId: null }, (q) => this.account(q, tenantId, k.voice_provider_id!));
          seconds = (await velipAudios(acc, this.opts)).find((a) => a.id === v.providerAudioId)?.seconds ?? null;
        } else if (k.file_id) {
          // WAV de 8 kHz, 16 bits, mono: 16.000 bytes por segundo depois do cabeçalho.
          const raw = await this.db.app({ tenantId, userId: null }, (q) => this.files.readIn(q, k.file_id!));
          const wav = await convertForPhone(raw, 'wav');
          seconds = Math.max(1, Math.round((wav.length - 44) / 16000));
        }
      } catch {
        seconds = null;
      }
      this.lengths.set(key, seconds);
      while (this.lengths.size > 200) this.lengths.delete(this.lengths.keys().next().value!);
    }
    return { seconds: this.lengths.get(key) ?? null, estimated: false };
  }

  // ---- Ligação da campanha ----------------------------------------------------------------------

  private async recipient(q: Q, rid: string): Promise<Recipient | null> {
    return (await q.query<Recipient>(
      `select r.id, r.contact_id, r.address, r.campaign_id, r.call_status, r.call_digits, r.call_ended_at, r.call_extras, r.call_attempts, k.status as campaign_status,
              k.voice, k.file_id, k.voice_provider_id, k.success_tag_id, ${SUCCESS_TAGS('k')} as success_tags, t.name as tenant_name, t.timezone as tenant_timezone, c.name, c.first_name, c.owner_membership_id,
              (select e.email from contact_emails e where e.contact_id = c.id order by e.is_primary desc, e.created_at limit 1) as email, (select ph.e164 from contact_phones ph where ph.contact_id = c.id order by ph.is_primary desc, ph.created_at limit 1) as phone,
              (select u.name from memberships m join users u on u.id = m.user_id where m.id = c.owner_membership_id) as owner_name
         from campaign_recipients r join campaigns k on k.id = r.campaign_id join tenants t on t.id = r.tenant_id join contacts c on c.id = r.contact_id
        where r.id = $1`, [rid])).rows[0] ?? null;
  }

  /** Liga para um destinatário da campanha. Erro: VoiceError (a campanha marca a falha). */
  async placeForCampaign(tenantId: string, recipientId: string): Promise<{ ref: string | null }> {
    const ctx = { tenantId, userId: null };
    const { rec, acc } = await this.db.app(ctx, async (q) => {
      const rec = await this.recipient(q, recipientId);
      const v0 = rec?.voice ?? ({} as VoiceSettings);
      const velipOwn = !!(v0.tts?.text || v0.providerAudioId);
      if (!rec?.voice_provider_id || (!rec.file_id && !velipOwn)) throw new VoiceError('Campanha sem operadora ou sem áudio.');
      return { rec, acc: await this.account(q, tenantId, rec.voice_provider_id) };
    });
    const v = rec.voice ?? ({} as VoiceSettings);
    const velipMode = acc.provider === 'velip';
    const providerAudioId = velipMode
      ? v.providerAudioId ?? (v.tts?.text || !rec.file_id ? null : await this.providerAudio(tenantId, acc, rec.file_id))
      : null;
    const fileId = rec.file_id ?? '00000000-0000-4000-8000-000000000000';
    const r = await placeCall(acc, {
      to: rec.address, audioUrl: this.audioUrl(tenantId, fileId, 'mp3'), audioWavUrl: this.audioUrl(tenantId, fileId, 'wav'),
      callbackBase: this.callbackBase(acc.id, rec.id), digits: !!v.digits, ringSeconds: v.ringSeconds ?? 30, machineDetection: !!v.machineDetection,
      reference: rec.id, providerAudioId, keys: Object.keys(v.keys ?? {}).sort(),
      extras: velipMode ? { tts: v.tts ?? null, transfer: v.transfer ?? null, retries: v.retries ?? null, dddHours: !!v.dddHours, name: rec.first_name ?? rec.name } : undefined,
    }, this.opts);
    // Cada tentativa é uma ligação nova: conta a tentativa e zera o resultado anterior (a tecla de antes continua valendo).
    await this.db.app(ctx, (q) => q.query(
      `update campaign_recipients set call_ref = $2, call_status = 'queued', call_attempts = least(call_attempts + 1, 20), call_retry_at = null,
              call_ended_at = null, call_checked_at = null, call_seconds = null where id = $1`, [rec.id, r.ref?.slice(0, 120) ?? null]));
    // WhatsApp e SMS "junto da ligação".
    await this.extras(tenantId, rec, acc, (w) => w === 'with_call');
    return r;
  }

  /** Manda o WhatsApp e o SMS cuja condição bate (cada um uma vez por destinatário). */
  private async extras(tenantId: string, rec: Recipient, acc: VoiceAccount, match: (w: ExtraWhen) => boolean, key?: KeyAction, result?: CallStatus) {
    const v = rec.voice ?? ({} as VoiceSettings);
    const vars = recipientVars(rec);
    const done: Record<string, string> = {};
    const fresh = (await this.db.app({ tenantId, userId: null }, (q) => q.query<{ call_extras: Record<string, string> }>(
      'select call_extras from campaign_recipients where id = $1', [rec.id]))).rows[0]?.call_extras ?? {};
    if (v.whatsapp?.when === 'by_result') {
      // Pelo resultado final: atendeu, caixa postal ou não atendeu nenhuma tentativa (número inexistente/falha: nada).
      const kind = result ? resultKind(result) : null;
      if (kind && !fresh.whatsapp && byResultText(v.whatsapp, kind)) {
        done.whatsapp = 'queued';
        done.whatsapp_kind = kind;
      }
    } else if (v.whatsapp && !fresh.whatsapp && (v.whatsapp.when === 'key' ? !!key?.whatsapp : match(v.whatsapp.when)) && v.whatsapp.when !== 'with_call') {
      // Depois da ligação (atendeu, não atendeu, tecla): vai para a fila e sai devagar.
      done.whatsapp = 'queued';
    } else if (v.whatsapp && !fresh.whatsapp && v.whatsapp.when === 'with_call' && match('with_call')) {
      // Junto da ligação: já sai no ritmo das ligações.
      try {
        const m = await this.messages.sendByCampaign(tenantId, rec.campaign_id, rec.contact_id, { accountId: v.whatsapp.accountId, to: rec.address, text: render(v.whatsapp.text, vars) }) as { status: string };
        done.whatsapp = m.status === 'failed' ? 'failed' : 'sent';
      } catch (e) {
        this.log.warn(`whatsapp da campanha de voz ${rec.campaign_id}: ${e instanceof Problem ? e.title : String(e)}`);
        done.whatsapp = 'failed';
      }
    }
    if (v.sms && !fresh.sms && (v.sms.when === 'key' ? !!key?.sms : match(v.sms.when))) {
      try {
        await sendSms(acc, rec.address, render(v.sms.text, vars), this.opts);
        done.sms = 'sent';
      } catch (e) {
        this.log.warn(`sms da campanha de voz ${rec.campaign_id}: ${String(e instanceof Error ? e.message : e)}`);
        done.sms = 'failed';
      }
    }
    if (Object.keys(done).length) {
      await this.db.app({ tenantId, userId: null }, (q) => q.query('update campaign_recipients set call_extras = call_extras || $2::jsonb where id = $1', [rec.id, JSON.stringify(done)]));
    }
  }

  // ---- Avisos da operadora ------------------------------------------------------------------------

  /**
   * Aviso da operadora sobre uma ligação. Devolve o que responder: XML (quando a
   * operadora pergunta o que tocar) ou um "ok".
   */
  async handle(token: string, ridIn: string, kind: string, body: unknown): Promise<{ type: 'xml' | 'json'; body: string }> {
    const ok = { type: 'json' as const, body: '{"ok":true}' };
    if (!KINDS.has(kind)) throw Problem.notFound();
    let rid = ridIn;
    const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{32})$/.exec(token);
    if (!m || !UUID.test(m[1]!) || !this.verify(`voz:${m[1]}`, m[2]!)) throw Problem.notFound();
    const providerId = m[1]!;
    const tenantId = await this.db.auth(async (q) =>
      (await q.query<{ t: string | null }>('select app.voice_provider_tenant($1) as t', [providerId])).rows[0]?.t ?? null);
    if (!tenantId) throw Problem.notFound();
    const ctx = { tenantId, userId: null };
    const acc = await this.db.app(ctx, (q) => this.account(q, tenantId, providerId));
    const ev = parseEvent(acc.provider, kind, body);

    // Endereço único da conta (ex.: "URL atendimento" da Velip): a ligação vem pelo nosso identificador (ctid) ou pelo da operadora.
    if (rid === 'conta') {
      const key = ev.reference ? ctidKey(ev.reference) : null;
      if (ev.reference && (TEST_RID.test(ev.reference) || UUID.test(ev.reference))) rid = ev.reference;
      else if (key && !key.startsWith('t')) {
        // A Velip guarda só 15 caracteres do ctid: acha a ligação pelo começo do identificador.
        const found = await this.db.app(ctx, (q) => q.query<{ id: string }>(
          `select r.id from campaign_recipients r join campaigns k on k.id = r.campaign_id
            where k.voice_provider_id = $2 and r.call_status is not null and replace(r.id::text, '-', '') like $1 || '%'
            order by r.sent_at desc limit 2`, [key, providerId]));
        if (found.rows.length !== 1) return ok;
        rid = found.rows[0]!.id;
      } else if (key?.startsWith('t')) {
        // Ligação de teste (ctid "t…"): basta saber que é teste desta operadora.
        rid = 't-00000000-0000-4000-8000-000000000000';
      } else if (ev.ref) {
        const found = await this.db.app(ctx, (q) => q.query<{ id: string }>(
          `select r.id from campaign_recipients r join campaigns k on k.id = r.campaign_id where r.call_ref = $1 and k.voice_provider_id = $2 limit 1`, [ev.ref, providerId]));
        if (!found.rows[0]) return ok;
        rid = found.rows[0].id;
      } else return ok;
    }

    // Ligação de teste: atendeu = operadora testada.
    const t = TEST_RID.exec(rid);
    if (t) {
      if (kind === 'atender') return { type: 'xml', body: answerXml(acc.provider, this.audioUrl(tenantId, t[1]!, 'mp3'), true, `${this.callbackBase(providerId, rid)}/tecla`) };
      if (kind === 'tecla') return { type: 'xml', body: HANGUP_XML };
      if (ev.status === 'answered' || ev.status === 'machine' || ev.digits) {
        await this.db.app(ctx, (q) => q.query(`update voice_providers set status = 'ok', last_error = null, tested_at = now() where id = $1`, [providerId]));
      } else if (ev.final) {
        const why: Record<string, string> = { no_answer: 'A ligação de teste não foi atendida.', busy: 'O telefone do teste estava ocupado.', failed: 'A ligação de teste falhou.', canceled: 'A ligação de teste foi cancelada.' };
        await this.db.app(ctx, (q) => q.query(`update voice_providers set last_error = $2, tested_at = now() where id = $1 and status <> 'ok'`, [providerId, why[ev.status!] ?? 'A ligação de teste falhou.']));
      }
      return ok;
    }
    if (!UUID.test(rid)) throw Problem.notFound();
    const rec = await this.db.app(ctx, (q) => this.recipient(q, rid));
    if (!rec || rec.voice_provider_id !== providerId) throw Problem.notFound();
    if (kind === 'atender') {
      await this.apply(tenantId, rec, acc, { status: ev.status });
      const fresh = await this.db.app(ctx, (q) => q.query<{ file_id: string | null }>('select file_id from campaigns where id = $1', [rec.campaign_id]));
      const fileId = fresh.rows[0]?.file_id ?? rec.file_id;
      if (!fileId) return { type: 'xml', body: HANGUP_XML };
      return { type: 'xml', body: answerXml(acc.provider, this.audioUrl(tenantId, fileId, 'mp3'), !!rec.voice?.digits, `${this.callbackBase(providerId, rid)}/tecla`) };
    }
    await this.apply(tenantId, rec, acc, ev);
    return kind === 'tecla' ? { type: 'xml', body: HANGUP_XML } : ok;
  }

  /** Aplica o que o aviso diz (cada efeito uma vez só, mesmo com aviso repetido). */
  private async apply(tenantId: string, rec: Recipient, acc: VoiceAccount, ev: CallEvent) {
    const ctx = { tenantId, userId: null };
    const r = await this.db.app(ctx, async (q) => {
      const cur = (await q.query<{ call_status: CallStatus | null; call_digits: string | null; call_ended_at: Date | null; sent_at: Date | null }>(
        'select call_status, call_digits, call_ended_at, sent_at from campaign_recipients where id = $1 for update', [rec.id])).rows[0];
      if (!cur) return null;
      const digit = ev.digits && !cur.call_digits ? ev.digits : null;
      let finish = !!ev.final && !cur.call_ended_at;
      // Atendeu (ou apertou tecla) vale mais que um "não atendeu" que chegue depois.
      let status = ev.status ?? cur.call_status ?? 'queued';
      if ((digit || cur.call_digits) && status !== 'machine') status = 'answered';
      if (cur.call_status === 'answered' && (status === 'no_answer' || status === 'failed' || status === 'canceled')) status = 'answered';
      if (cur.call_ended_at && cur.call_status) status = cur.call_status;
      const rt = rec.voice?.retries;
      if (rec.call_attempts > 0) {
        // Novas tentativas feitas pelo CRM: não atendeu/ocupado e ainda há tentativa → agenda a próxima
        // (a campanha confere o público, a pausa e o horário antes de ligar de novo). O SMS/WhatsApp de
        // "não atendeu" só sai depois da última. Caixa postal, atendeu e falha encerram na hora.
        if (finish && rt && (status === 'no_answer' || status === 'busy') && rec.call_attempts <= rt.times) {
          finish = false;
          const at = new Date(Date.now() + rt.everyMinutes * 60_000);
          await q.query(`update campaign_recipients set call_retry_at = $2, call_checked_at = $2 where id = $1`, [rec.id, at]);
        }
      } else {
        // Ligações antigas (novas tentativas feitas pela operadora): "não atendeu" é provisório até a última.
        const until = retryUntil(rec.voice, cur.sent_at);
        if (finish && status !== 'answered' && status !== 'machine' && until && Date.now() < until.getTime()) {
          finish = false;
          await q.query(`update campaign_recipients set call_checked_at = $2 where id = $1`, [rec.id, new Date(until.getTime() - 120_000)]);
        }
      }
      if (ev.recordingUrl) await q.query('update campaign_recipients set call_recording_url = $2 where id = $1', [rec.id, ev.recordingUrl.slice(0, 1000)]);
      await q.query(
        `update campaign_recipients set call_status = $2, call_digits = coalesce(call_digits, $3),
                call_seconds = case when $4::int is not null then $4 else call_seconds end,
                call_ended_at = case when $5 then now() else call_ended_at end,
                call_retry_at = case when $5 then null else call_retry_at end where id = $1`,
        [rec.id, status, digit, finish ? ev.seconds ?? null : null, finish]);
      const key = digit ? rec.voice?.keys?.[digit[0]!] : undefined;
      if (key) await this.keyActions(q, rec, digit![0]!, key);
      // Etiquetas pelo resultado final: "quando atender" (atendeu), caixa postal, não atendeu e todos com resultado.
      const tagsNow = finish ? resultTagsFor(rec, status) : [];
      if (tagsNow.length) {
        await q.query('insert into contact_tags (tenant_id, contact_id, tag_id) select app.tenant_id(), $1, g.id from tags g where g.id = any($2::uuid[]) on conflict do nothing', [rec.contact_id, tagsNow]);
      }
      return { finish, status, key };
    });
    if (!r) return;
    if (r.key) await this.extras(tenantId, rec, acc, () => false, r.key);
    if (r.finish) await this.extras(tenantId, rec, acc, (w) => (w === 'answered' ? r.status === 'answered' : w === 'not_answered' ? r.status !== 'answered' : false), undefined, r.status);
  }

  /** Tecla apertada: etiqueta, sair da lista e avisar o responsável. */
  private async keyActions(q: Q, rec: Recipient, digit: string, key: KeyAction) {
    if (key.tagId) {
      await q.query(`insert into contact_tags (tenant_id, contact_id, tag_id) select app.tenant_id(), $1, id from tags where id = $2 on conflict do nothing`, [rec.contact_id, key.tagId]);
    }
    if (key.optOut) {
      await q.query(`insert into suppression_list (tenant_id, channel, value, reason) values (app.tenant_id(), 'phone', $1, 'opt_out') on conflict do nothing`, [rec.address]);
    }
    if (key.notifyOwner && rec.owner_membership_id) {
      await q.query(
        `insert into notifications (tenant_id, membership_id, kind, title, body, link) values (app.tenant_id(), $1, 'campaign.voice_key', $2, $3, $4)`,
        [rec.owner_membership_id, `${rec.name} apertou ${digit} na ligação`, key.label || null, `/contatos/${rec.contact_id}`]);
    }
  }

  // ---- Despachante ------------------------------------------------------------------------------

  /**
   * Ligações sem resultado final: pergunta à operadora (Zenvia) e encerra as
   * que ficaram 30 minutos sem aviso (endereço do CRM fora do ar, por exemplo);
   * na central própria, 5 minutos sem aviso é ligação não atendida.
   */
  /** Último WhatsApp de depois da ligação enviado por cada número (ritmo da fila). */
  private readonly waLast = new Map<string, number>();
  static readonly WA_GAP_MS = 10_000;

  /**
   * Fila do WhatsApp de depois da ligação: no máximo um a cada 10 segundos por
   * WhatsApp e só dentro do horário da campanha, para não disparar muitos de uma vez.
   */
  async sendQueuedWhatsapp(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; recipient_id: string }>('select tenant_id, recipient_id from app.voice_queued_whatsapp(50)')).rows);
    let n = 0;
    for (const d of due) {
      const ctx = { tenantId: d.tenant_id, userId: null };
      try {
        const x = await this.db.app(ctx, async (q) => {
          const rec = await this.recipient(q, d.recipient_id);
          const k = (await q.query<{ inside: boolean }>(
            `select k.window_start is null or k.window_end is null
                    or (now() at time zone t.timezone)::time between k.window_start and k.window_end as inside
               from campaigns k join tenants t on t.id = k.tenant_id where k.id = $1`, [rec?.campaign_id])).rows[0];
          return rec ? { rec, inside: !!k?.inside } : null;
        });
        const w = x?.rec.voice?.whatsapp;
        const text = w ? (w.when === 'by_result' ? byResultText(w, (x!.rec.call_extras?.whatsapp_kind ?? '') as ResultKind) : w.text) : '';
        if (!x || !w || !text) {
          await this.db.app(ctx, (q) => q.query(`update campaign_recipients set call_extras = call_extras || '{"whatsapp": "skipped"}' where id = $1`, [d.recipient_id]));
          continue;
        }
        // Campanha pausada: o WhatsApp espera; cancelada: não sai.
        if (x.rec.campaign_status === 'canceled') {
          await this.db.app(ctx, (q) => q.query(`update campaign_recipients set call_extras = call_extras || '{"whatsapp": "skipped"}' where id = $1`, [x.rec.id]));
          continue;
        }
        if (x.rec.campaign_status === 'paused' || !x.inside) continue;
        if (Date.now() - (this.waLast.get(w.accountId) ?? 0) < VoiceService.WA_GAP_MS) continue;
        // Marca antes de enviar: nunca manda duas vezes.
        const took = await this.db.app(ctx, (q) => q.query(
          `update campaign_recipients set call_extras = call_extras || '{"whatsapp": "sending"}' where id = $1 and call_extras->>'whatsapp' = 'queued'`, [x.rec.id]));
        if (!took.rowCount) continue;
        this.waLast.set(w.accountId, Date.now());
        const vars = recipientVars(x.rec);
        let status = 'sent';
        try {
          const m = await this.messages.sendByCampaign(d.tenant_id, x.rec.campaign_id, x.rec.contact_id, { accountId: w.accountId, to: x.rec.address, text: render(text, vars) }) as { status: string };
          if (m.status === 'failed') status = 'failed';
        } catch (e) {
          this.log.warn(`whatsapp da campanha de voz ${x.rec.campaign_id}: ${e instanceof Problem ? e.title : String(e)}`);
          status = 'failed';
        }
        await this.db.app(ctx, (q) => q.query('update campaign_recipients set call_extras = call_extras || $2::jsonb where id = $1', [x.rec.id, JSON.stringify({ whatsapp: status })]));
        n++;
      } catch (err) {
        this.log.error(`whatsapp da ligação ${d.recipient_id}: ${String(err)}`);
      }
    }
    return n;
  }

  /** Lista de ligações da Velip por conta (uma consulta a cada 5 minutos, no máximo), agrupada pelo ctid. */
  private readonly velipLists = new Map<string, { at: number; from: string; calls: Map<string, Record<string, unknown>[]> }>();

  private async velipList(acc: VoiceAccount & { id: string }, oldest: Date | null, force = false): Promise<Map<string, Record<string, unknown>[]> | null> {
    const days = oldest ? Math.min(7, Math.max(0, Math.ceil((Date.now() - oldest.getTime()) / 86_400_000))) : 0;
    const from = brDate(days);
    const cached = this.velipLists.get(acc.id);
    if (!force && cached && cached.from <= from && Date.now() - cached.at < 5 * 60_000) return cached.calls;
    try {
      const calls = new Map<string, Record<string, unknown>[]>();
      for (const c of await velipCallList(acc, from, brDate(0), this.opts)) {
        const full = typeof c.ctid === 'string' || typeof c.ctid === 'number' ? ctidKey(String(c.ctid)) : null;
        const k = full && !full.startsWith('t') ? full.slice(0, CTID_MATCH) : null;
        if (k) calls.set(k, [...(calls.get(k) ?? []), c]);
      }
      this.velipLists.set(acc.id, { at: Date.now(), from, calls });
      return calls;
    } catch (err) {
      this.log.warn(`lista de ligações da Velip: ${String(err instanceof Error ? err.message : err)}`);
      return null;
    }
  }

  async poll(force = false): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; recipient_id: string }>('select tenant_id, recipient_id from app.voice_pending_calls(100)')).rows);
    return this.check(due, force, true);
  }

  /** Confere o resultado das ligações na operadora; com "timeout", encerra as que passaram do prazo sem aviso. */
  private async check(due: { tenant_id: string; recipient_id: string }[], force: boolean, timeout: boolean): Promise<number> {
    let n = 0;
    const items: { d: (typeof due)[number]; rec: Recipient; acc: VoiceAccount & { id: string }; sent: { call_ref: string | null; age: number; sent_at: Date | null; call_retry_at: Date | null } }[] = [];
    for (const d of due) {
      try {
        const ctx = { tenantId: d.tenant_id, userId: null };
        const x = await this.db.app(ctx, async (q) => {
          const rec = await this.recipient(q, d.recipient_id);
          if (!rec?.voice_provider_id) return null;
          const sent = (await q.query<{ call_ref: string | null; age: number; sent_at: Date | null; call_retry_at: Date | null }>(
            `select call_ref, extract(epoch from now() - sent_at)::int as age, sent_at, call_retry_at from campaign_recipients where id = $1`, [rec.id])).rows[0]!;
          // Esperando a próxima tentativa (quem liga de novo é a campanha): nada a conferir agora.
          if (sent.call_retry_at) return null;
          return { rec, sent, acc: await this.account(q, d.tenant_id, rec.voice_provider_id) };
        });
        if (x) items.push({ d, ...x });
      } catch (err) {
        this.log.error(`ligação ${d.recipient_id}: ${String(err)}`);
      }
    }
    // Velip: uma consulta da lista de ligações por conta, em vez de uma por ligação (limites da Velip).
    const lists = new Map<string, Map<string, Record<string, unknown>[]> | null>();
    for (const x of items) {
      if (x.acc.provider !== 'velip' || lists.has(x.acc.id)) continue;
      const oldest = items.filter((y) => y.acc.id === x.acc.id).reduce<Date | null>((m, y) => (y.sent.sent_at && (!m || y.sent.sent_at < m) ? y.sent.sent_at : m), null);
      lists.set(x.acc.id, await this.velipList(x.acc, oldest, force));
    }
    for (const x of items) {
      const d = x.d;
      try {
        const ctx = { tenantId: d.tenant_id, userId: null };
        let ev: CallEvent | null = null;
        if (x.acc.provider === 'velip') {
          const list = lists.get(x.acc.id);
          if (list) {
            const all = recipientCtidKeys(x.rec.id).flatMap((k) => list.get(k) ?? []);
            // Tentativas feitas pelo CRM: só conta a ligação atual (as anteriores já tiveram resultado).
            ev = velipPick(x.rec.call_attempts > 0 && x.sent.sent_at ? attemptsSince(all, x.sent.sent_at) : all);
          } else if (x.sent.call_ref) {
            ev = await pollCall(x.acc, x.sent.call_ref, this.opts).catch(() => null);
          }
          // Com novas tentativas, a próxima consulta desta ligação fica para daqui a 10 minutos.
          if (!ev?.final && x.rec.voice?.retries) {
            await this.db.app(ctx, (q) => q.query(`update campaign_recipients set call_checked_at = now() + interval '8 minutes' where id = $1`, [x.rec.id]));
          }
        } else if (x.sent.call_ref) ev = await pollCall(x.acc, x.sent.call_ref, this.opts).catch(() => null);
        // Central própria só avisa ligação atendida: sem aviso em 5 minutos, não atendeu.
        const sip = x.acc.provider === 'sip';
        // Com novas tentativas, espera a última acabar (mais 10 minutos de folga).
        const until = retryUntil(x.rec.voice, x.sent.sent_at);
        const limit = Math.max((sip ? 5 : 30) * 60, until ? Math.ceil((until.getTime() - (x.sent.sent_at?.getTime() ?? Date.now())) / 1000) + 600 : 0);
        if (timeout && !ev?.final && x.sent.age > limit) {
          const known = x.rec.call_status && ['answered', 'machine', 'no_answer', 'busy'].includes(x.rec.call_status) ? x.rec.call_status as CallStatus : null;
          ev = { status: known ?? (sip ? 'no_answer' : 'failed'), final: true };
          if (ev.status === 'failed') {
            await this.db.app(ctx, (q) => q.query('update campaign_recipients set reason = $2 where id = $1', [x.rec.id, SILENT_REASON]));
          }
        }
        if (ev && (ev.final || ev.digits)) {
          await this.apply(d.tenant_id, x.rec, x.acc, ev);
          n++;
        }
      } catch (err) {
        this.log.error(`ligação ${d.recipient_id}: ${String(err)}`);
      }
    }
    return n;
  }

  /**
   * Ligações encerradas por falta de aviso da operadora voltam a ser
   * conferidas (a Velip informa o resultado pela lista de ligações).
   * Sem "sendExtras", o WhatsApp/SMS de depois da ligação não sai para elas.
   */
  async recheck(tenantId: string, campaignId: string, sendExtras: boolean): Promise<{ reopened: number; updated: number; corrected: number }> {
    const ctx = { tenantId, userId: null };
    const extras = `call_extras = case when $2 then call_extras else '{"whatsapp": "skipped", "sms": "skipped"}'::jsonb || call_extras end`;
    const ids = await this.db.app(ctx, async (q) => (await q.query<{ id: string }>(
      `update campaign_recipients set call_ended_at = null, call_status = 'queued', reason = null, call_checked_at = now(), ${extras}
        where campaign_id = $1 and status = 'sent' and call_status = 'failed' and reason = $3 returning id`,
      [campaignId, sendExtras, SILENT_REASON])).rows.map((r) => r.id));
    const updated = ids.length ? await this.check(ids.map((id) => ({ tenant_id: tenantId, recipient_id: id })), true, false) : 0;

    // Encerradas como "não atendeu" (ou falha), mas a Velip registrou uma tentativa atendida: corrige.
    let corrected = 0;
    const closed = await this.db.app(ctx, async (q) => {
      const k = (await q.query<{ voice_provider_id: string | null; started_at: Date | null }>(
        'select voice_provider_id, started_at from campaigns where id = $1', [campaignId])).rows[0];
      if (!k?.voice_provider_id) return null;
      const acc = await this.account(q, tenantId, k.voice_provider_id);
      if (acc.provider !== 'velip') return null;
      const rows = (await q.query<{ id: string }>(
        `select id from campaign_recipients where campaign_id = $1 and status = 'sent' and call_ended_at is not null
            and call_status in ('no_answer', 'busy', 'failed', 'canceled')`, [campaignId])).rows;
      return { acc, started: k.started_at, ids: rows.map((r) => r.id) };
    });
    if (closed?.ids.length) {
      const list = await this.velipList(closed.acc, closed.started, !ids.length);
      const fix = list ? closed.ids.filter((id) => velipPick(recipientCtidKeys(id).flatMap((k) => list.get(k) ?? []))?.status === 'answered') : [];
      if (fix.length) {
        await this.db.app(ctx, (q) => q.query(
          `update campaign_recipients set call_ended_at = null, call_status = 'queued', reason = null, call_checked_at = now(), ${extras}
            where id = any($1::uuid[])`, [fix, sendExtras]));
        corrected = await this.check(fix.map((id) => ({ tenant_id: tenantId, recipient_id: id })), false, false);
      }
    }
    return { reopened: ids.length, updated, corrected };
  }
}
