import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import { Db } from '../infra/db.js';
import { ActivitiesService } from './activities.service.js';
import { ImportExportService } from './import-export.service.js';
import { AutomationsService } from '../automations/automations.service.js';
import { CampaignsService } from './campaigns.service.js';
import { VoiceService } from './voice.service.js';
import { AftersaleService } from './aftersale.service.js';
import { ContactTrashService } from './contact-trash.service.js';
import { WhatsappNamesService } from './whatsapp-names.service.js';
import { ScheduledService } from './scheduled.service.js';
import { AdsService } from './ads.service.js';
import { IgFlowEngine } from './ig-flows.engine.js';
import { StaleDealsService } from './stale-deals.service.js';
import { MetaService } from './meta.service.js';
import { FormsCrmService } from '../forms/forms-crm.service.js';
import { WebinarsPublicService } from '../webinars/webinars-public.service.js';
import { FormsHooksService } from '../forms/forms-hooks.service.js';
import { GoogleService } from './google.service.js';
import { MetaConversionsService } from './meta-conversions.service.js';

/**
 * Trabalho em segundo plano da Fase 2, dentro do processo da API: lembretes,
 * importações e extensão das séries recorrentes. O estado fica todo no banco,
 * e cada item é reservado por função com SKIP LOCKED, então várias réplicas
 * podem rodar juntas sem repetir trabalho. Na Fase 3 isto passa para o worker.
 */
@Injectable()
export class DispatcherService implements OnApplicationBootstrap, OnApplicationShutdown {
  private partitionsAt = 0;
  private readonly log = new Logger('despachante');
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private stopping = false;

  constructor(
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(Db) private readonly db: Db,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
    @Inject(ImportExportService) private readonly imports: ImportExportService,
    @Inject(AutomationsService) private readonly automations: AutomationsService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(VoiceService) private readonly voice: VoiceService,
    @Inject(AftersaleService) private readonly aftersale: AftersaleService,
    @Inject(ScheduledService) private readonly scheduled: ScheduledService,
    @Inject(MetaService) private readonly meta: MetaService,
    @Inject(AdsService) private readonly ads: AdsService,
    @Inject(IgFlowEngine) private readonly igFlows: IgFlowEngine,
    @Inject(StaleDealsService) private readonly stale: StaleDealsService,
    @Inject(ContactTrashService) private readonly trash: ContactTrashService,
    @Inject(WhatsappNamesService) private readonly names: WhatsappNamesService,
    @Inject(FormsCrmService) private readonly forms: FormsCrmService,
    @Inject(WebinarsPublicService) private readonly webinars: WebinarsPublicService,
    @Inject(FormsHooksService) private readonly formHooks: FormsHooksService,
    @Inject(GoogleService) private readonly google: GoogleService,
    @Inject(MetaConversionsService) private readonly metaConversions: MetaConversionsService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.cfg.DISPATCH_INTERVAL_S <= 0) return;
    this.timer = setInterval(() => {
      if (!this.running) {
        this.running = this.runOnce().then(() => undefined).catch((err) => this.log.error(String(err instanceof Error ? err.stack : err))).finally(() => {
          this.running = null;
        });
      }
    }, this.cfg.DISPATCH_INTERVAL_S * 1000);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }

  /** Uma rodada completa. Exposto para os testes. */
  async runOnce(budgetMs = 10_000): Promise<{ reminders: number; importBatches: number; seriesExtended: number; expired: number; automations: { created: number; executed: number }; campaigns: { sent: number }; scheduled: number }> {
    // Partes mensais do histórico (auditoria e acessos): sem a do mês, nada grava. Garante os próximos 12 meses.
    if (Date.now() - this.partitionsAt > 3600_000) {
      await this.db.dispatch((q) => q.query('select app.ensure_partitions_ahead()'))
        .then(() => { this.partitionsAt = Date.now(); })
        .catch((err) => this.log.error(`partes mensais do histórico: ${String(err)}`));
    }
    const started = Date.now();
    const reminders = await this.reminders();
    let importBatches = 0;
    while (!this.stopping && Date.now() - started < budgetMs) {
      const claimed = await this.db.dispatch(async (q) =>
        (await q.query<{ tenant_id: string; import_id: string }>('select tenant_id, import_id from app.claim_import(120)')).rows[0]);
      if (!claimed) break;
      let done = false;
      while (!done && !this.stopping && Date.now() - started < budgetMs) {
        done = await this.imports.processBatch(claimed.tenant_id, claimed.import_id);
        importBatches++;
      }
      if (!done) {
        // Sem tempo nesta rodada: libera a trava para continuar na próxima.
        await this.db.app({ tenantId: claimed.tenant_id, userId: null }, (q) =>
          q.query('update imports set locked_until = now() where id = $1', [claimed.import_id]));
      }
    }
    const seriesExtended = await this.extendSeries();
    // Assinatura vencida suspende a empresa.
    const expired = await this.db.dispatch(async (q) => (await q.query('select tenant_id from app.expire_subscriptions()')).rowCount ?? 0);
    if (expired) this.log.log(`${expired} assinatura(s) vencida(s): empresa(s) suspensa(s)`);
    const automations = await this.automations.dispatch(Math.max(2000, budgetMs - (Date.now() - started)));
    const scheduled = await this.scheduled.dispatch(Math.max(2000, budgetMs - (Date.now() - started)));
    const campaigns = await this.campaigns.dispatch(Math.max(2000, budgetMs - (Date.now() - started)));
    await this.meta.refreshInstagramTokens().catch((err) => this.log.error(`renovação de tokens: ${String(err)}`));
    await this.ads.dispatch().catch((err) => this.log.error(`importação de anúncios: ${String(err)}`));
    await this.igFlows.dispatch().catch((err) => this.log.error(`fluxos do Instagram: ${String(err)}`));
    await this.stale.dispatch().catch((err) => this.log.error(`negócios parados: ${String(err)}`));
    await this.voice.poll().catch((err) => this.log.error(`ligações: ${String(err)}`));
    await this.voice.sendQueuedWhatsapp().catch((err) => this.log.error(`WhatsApp das ligações: ${String(err)}`));
    await this.aftersale.dispatch().catch((err) => this.log.error(`pós-venda: ${String(err)}`));
    await this.trash.purgeExpired().catch((err) => this.log.error(`lixeira de contatos: ${String(err)}`));
    await this.names.dispatch().catch((err) => this.log.error(`nomes do WhatsApp: ${String(err)}`));
    await this.forms.sweepAbandoned().catch((err) => this.log.error(`formulários (parou no meio): ${String(err)}`));
    await this.forms.pollCalendly().catch((err) => this.log.error(`formulários (Calendly): ${String(err)}`));
    await this.webinars.classifyEnded().catch((err) => this.log.error(`webinários (sessões encerradas): ${String(err)}`));
    await this.formHooks.dispatch().catch((err) => this.log.error(`formulários (webhooks e API de Conversões): ${String(err)}`));
    await this.google.dispatch().catch((err) => this.log.error(`Google (agenda e contatos): ${String(err)}`));
    await this.metaConversions.dispatch().catch((err) => this.log.error(`compras devolvidas à Meta: ${String(err)}`));
    await this.metaConversions.tokenNotices().catch((err) => this.log.error(`aviso de vencimento da Meta: ${String(err)}`));
    return { reminders, importBatches, seriesExtended, expired, automations, campaigns, scheduled };
  }

  private async reminders(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; activity_id: string }>('select tenant_id, activity_id from app.claim_due_reminders(200)')).rows);
    for (const d of due) {
      await this.db.app({ tenantId: d.tenant_id, userId: null }, async (q) => {
        const a = await q.query<{ owner_membership_id: string; title: string; starts_at: Date; timezone: string }>(
          `select a.owner_membership_id, a.title, a.starts_at, t.timezone from activities a join tenants t on t.id = a.tenant_id where a.id = $1`,
          [d.activity_id]);
        const row = a.rows[0];
        if (!row) return;
        const when = new Intl.DateTimeFormat('pt-BR', { timeZone: row.timezone, dateStyle: 'short', timeStyle: 'short' }).format(row.starts_at);
        await q.query(
          `insert into notifications (tenant_id, membership_id, kind, title, body, link, activity_id)
           values (app.tenant_id(), $1, 'activity.reminder', $2, $3, $4, $5)`,
          [row.owner_membership_id, row.title, `Começa ${when}`, `/agenda?atividade=${d.activity_id}`, d.activity_id]);
      });
    }
    return due.length;
  }

  private async extendSeries(): Promise<number> {
    // Estende quando faltam menos de 11 meses de ocorrências criadas.
    const until = new Date(Date.now() + 335 * 86_400_000);
    const list = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; series_id: string }>('select tenant_id, series_id from app.series_needing_extension($1, 50)', [until])).rows);
    let n = 0;
    for (const s of list) {
      n += await this.db.app({ tenantId: s.tenant_id, userId: null }, (q) => this.activities.extendSeries(q, s.series_id));
    }
    return n;
  }
}
