import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../access/actor.js';
import { tenantCtx } from '../access/decorators.js';
import { audit } from '../admin/audit.js';
import { CONFIG, type Config } from '../config.js';
import { SecretBox } from '../domain/secrets.js';
import { Problem } from '../http/problem.js';
import { Db, type Q } from '../infra/db.js';
import { Meta, MetaError } from '../infra/meta.js';
import { memberJson } from './fields.js';

export type SpendInput = {
  platform: 'meta' | 'google' | 'tiktok' | 'other'; description?: string | null;
  firstDay: string; lastDay: string; amountCents: number;
};

const SPEND_COLUMNS = `
  s.id, s.platform, s.description, to_char(s.first_day, 'YYYY-MM-DD') as "firstDay", to_char(s.last_day, 'YYYY-MM-DD') as "lastDay",
  s.amount_cents::text as "amountCents", s.created_at as "createdAt",
  (select json_build_object('id', a.id, 'name', a.name) from ad_accounts a where a.id = s.ad_account_id) as account,
  ${memberJson('s.created_by')} as "createdBy"`;

const ACCOUNT_COLUMNS = `
  a.id, a.platform, a.external_id as "externalId", a.name, a.currency, a.status, a.last_error as "lastError",
  a.last_sync_at as "lastSyncAt", a.created_at as "createdAt"`;

/** Intervalo entre importações automáticas do gasto. */
const SYNC_EVERY = '6 hours';

/**
 * Investimento em anúncios: lançamentos manuais (qualquer plataforma) e
 * importação automática do gasto diário de contas da Meta Ads.
 * Ver: KPIs com a empresa toda ("reports:view" da empresa). Lançar e ligar
 * contas: "reports:export".
 */
@Injectable()
export class AdsService {
  private readonly log = new Logger('anuncios');
  private readonly box: SecretBox;

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CONFIG) cfg: Config,
    @Inject(Meta) private readonly meta: Meta,
  ) {
    this.box = new SecretBox(cfg.masterKeys, cfg.currentKey);
  }

  static assertCompanyView(actor: Actor): void {
    if (actor.permissions.get('reports:view') !== 'tenant') {
      throw Problem.forbidden('Os KPIs mostram a empresa toda: precisa ver relatórios da empresa inteira.');
    }
  }

  // ---- Lançamentos -----------------------------------------------------------------

  /** Lançamentos que tocam o período (datas AAAA-MM-DD). */
  async list(actor: Actor, from: string, to: string) {
    AdsService.assertCompanyView(actor);
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(
      `select ${SPEND_COLUMNS} from ad_spend s where s.first_day <= $2::date and s.last_day >= $1::date
        order by s.ad_account_id is not null, s.first_day desc, s.created_at desc limit 500`, [from, to])).rows
      .map((r) => ({ ...r, amountCents: Number(r.amountCents) })));
  }

  async create(actor: Actor, b: SpendInput) {
    return this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query<{ id: string }>(
        `insert into ad_spend (tenant_id, platform, description, first_day, last_day, amount_cents, created_by)
         values (app.tenant_id(), $1, $2, $3, $4, $5, $6) returning id`,
        [b.platform, b.description?.trim() || null, b.firstDay, b.lastDay, b.amountCents, actor.membershipId]);
      await audit(q, actor, 'ad_spend.create', 'ad_spend', r.rows[0]!.id, { platform: b.platform, amountCents: b.amountCents, firstDay: b.firstDay, lastDay: b.lastDay });
      return this.one(q, r.rows[0]!.id);
    });
  }

  async update(actor: Actor, id: string, b: SpendInput) {
    return this.db.app(tenantCtx(actor), async (q) => {
      await this.manual(q, id);
      await q.query(
        `update ad_spend set platform = $2, description = $3, first_day = $4, last_day = $5, amount_cents = $6 where id = $1`,
        [id, b.platform, b.description?.trim() || null, b.firstDay, b.lastDay, b.amountCents]);
      await audit(q, actor, 'ad_spend.update', 'ad_spend', id, { platform: b.platform, amountCents: b.amountCents, firstDay: b.firstDay, lastDay: b.lastDay });
      return this.one(q, id);
    });
  }

  async remove(actor: Actor, id: string): Promise<void> {
    await this.db.app(tenantCtx(actor), async (q) => {
      await this.manual(q, id);
      await q.query('delete from ad_spend where id = $1', [id]);
      await audit(q, actor, 'ad_spend.delete', 'ad_spend', id, {});
    });
  }

  private async manual(q: Q, id: string): Promise<void> {
    const r = (await q.query<{ ad_account_id: string | null }>('select ad_account_id from ad_spend where id = $1 for update', [id])).rows[0];
    if (!r) throw Problem.notFound('Lançamento não encontrado.');
    if (r.ad_account_id) throw new Problem(409, 'Este gasto vem da importação automática da Meta e não pode ser mudado aqui.', 'imported');
  }

  private async one(q: Q, id: string) {
    const r = (await q.query(`select ${SPEND_COLUMNS} from ad_spend s where s.id = $1`, [id])).rows[0]!;
    return { ...r, amountCents: Number(r.amountCents) };
  }

  // ---- Por anúncio ---------------------------------------------------------------------

  /**
   * KPIs por anúncio da Meta no período (dias no fuso da empresa): investimento, impressões
   * e cliques importados; leads (contatos cujo primeiro contato veio do anúncio, pelo ad_id
   * ou pelo nome do anúncio no utm_content); qualificados e agendados dos formulários do CRM;
   * vendas (negócios ganhos de quem veio do anúncio). Os custos saem desses números.
   */
  async byAd(actor: Actor, from: string, to: string) {
    AdsService.assertCompanyView(actor);
    return this.db.app(tenantCtx(actor), async (q) => {
      const rows = (await q.query<Record<string, string | null>>(
        `with tz as (select timezone as z from tenants where id = app.tenant_id()),
         lim as (select ($1::date)::timestamp at time zone (select z from tz) as t0, ($2::date + 1)::timestamp at time zone (select z from tz) as t1),
         names as (select distinct on (ad_name) ad_name, ad_id from ad_insights where ad_name is not null order by ad_name, day desc),
         info as (select distinct on (ad_id) ad_id, ad_name, adset_name, campaign_name from ad_insights order by ad_id, day desc),
         ins as (select ad_id, sum(spend_cents) as spend, sum(impressions) as impressions, sum(clicks) as clicks
                   from ad_insights where day between $1::date and $2::date group by ad_id),
         ft as (select distinct on (t.contact_id) t.contact_id, t.occurred_at,
                       coalesce(nullif(t.click_ids->>'ad_id', ''), (select n.ad_id from names n where n.ad_name = t.content)) as ad_id
                  from attribution_touches t order by t.contact_id, t.occurred_at, t.id),
         lds as (select ft.ad_id, count(*) as n from ft join contacts c on c.id = ft.contact_id
                    where ft.ad_id is not null and c.anonymized_at is null and c.deleted_at is null
                      and ft.occurred_at >= (select t0 from lim) and ft.occurred_at < (select t1 from lim)
                      and not exists (select 1 from kpi_exclusions x where x.kind = 'contact' and x.record_id = ft.contact_id)
                    group by 1),
         resp as (select coalesce(nullif(r.tracking->>'ad_id', ''), (select n.ad_id from names n where n.ad_name = r.tracking->>'utm_content')) as ad_id,
                         r.is_lead, r.is_qualified, r.scheduled_at
                    from qual_form_responses r where r.created_at >= (select t0 from lim) and r.created_at < (select t1 from lim)),
         fq as (select ad_id, count(*) filter (where is_lead and is_qualified) as qualified, count(*) filter (where scheduled_at is not null) as scheduled
                  from resp where ad_id is not null group by 1),
         won as (select ft.ad_id, count(*) as n, sum(d.value_cents) as revenue from deals d
                   join ft on ft.contact_id = coalesce(d.contact_id, (select l.contact_id from leads l where l.id = d.lead_id))
                  where d.status = 'won' and d.closed_at >= (select t0 from lim) and d.closed_at < (select t1 from lim) and ft.ad_id is not null
                    and not exists (select 1 from kpi_exclusions x where x.kind = 'deal' and x.record_id = d.id)
                  group by 1),
         keys as (select ad_id from ins union select ad_id from lds union select ad_id from fq union select ad_id from won)
         select k.ad_id as "adId", i.ad_name as "adName", i.adset_name as "adsetName", i.campaign_name as "campaignName",
                coalesce(s.spend, 0)::text as "spendCents", coalesce(s.impressions, 0)::text as impressions, coalesce(s.clicks, 0)::text as clicks,
                coalesce(l.n, 0)::text as leads, coalesce(f.qualified, 0)::text as qualified, coalesce(f.scheduled, 0)::text as scheduled,
                coalesce(w.n, 0)::text as sales, coalesce(w.revenue, 0)::text as "revenueCents"
           from keys k left join info i on i.ad_id = k.ad_id left join ins s on s.ad_id = k.ad_id left join lds l on l.ad_id = k.ad_id
           left join fq f on f.ad_id = k.ad_id left join won w on w.ad_id = k.ad_id
          order by coalesce(s.spend, 0) desc, coalesce(l.n, 0) desc limit 300`, [from, to])).rows;
      const items = rows.map((r) => ({
        adId: r.adId, adName: r.adName, adsetName: r.adsetName, campaignName: r.campaignName,
        spendCents: Number(r.spendCents), impressions: Number(r.impressions), clicks: Number(r.clicks), leads: Number(r.leads),
        qualified: Number(r.qualified), scheduled: Number(r.scheduled), sales: Number(r.sales), revenueCents: Number(r.revenueCents),
      }));
      const accounts = (await q.query<{ n: number; synced: Date | null }>(
        `select count(*)::int as n, max(ads_synced_at) as synced from ad_accounts where platform = 'meta'`)).rows[0]!;
      return { from, to, accounts: accounts.n, adsSyncedAt: accounts.synced, items };
    });
  }

  // ---- Contas da Meta Ads ------------------------------------------------------------

  async accounts(actor: Actor) {
    AdsService.assertCompanyView(actor);
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(`select ${ACCOUNT_COLUMNS} from ad_accounts a order by a.created_at`)).rows);
  }

  /** Liga uma conta de anúncios da Meta: confere o token, guarda cifrado e importa os últimos 90 dias. */
  async connectMeta(actor: Actor, input: { accountId: string; token: string }) {
    const accountId = input.accountId.trim().replace(/^act_/i, '');
    if (!/^[0-9]{5,25}$/.test(accountId)) {
      throw Problem.badRequest('Confira o id da conta.', [{ field: 'accountId', message: 'Use o número da conta de anúncios (ex.: act_1234567890 ou 1234567890).' }]);
    }
    let info: Awaited<ReturnType<Meta['adAccount']>>;
    try {
      info = await this.meta.adAccount(accountId, input.token.trim());
    } catch (err) {
      const msg = err instanceof MetaError ? err.message : 'Não foi possível falar com a Meta.';
      throw Problem.badRequest('A Meta não aceitou a conta ou o token.', [{ field: 'token', message: msg }]);
    }
    const id = await this.db.app(tenantCtx(actor), async (q) => {
      const dup = await q.query("select 1 from ad_accounts where platform = 'meta' and external_id = $1", [accountId]);
      if (dup.rowCount) throw Problem.badRequest('Conta já ligada.', [{ field: 'accountId', message: 'Esta conta de anúncios já está ligada.' }]);
      const r = await q.query<{ id: string }>(
        `insert into ad_accounts (tenant_id, platform, external_id, name, currency, secret, created_by)
         values (app.tenant_id(), 'meta', $1, $2, $3, '\\x00', $4) returning id`,
        [accountId, (info.name ?? `Conta ${accountId}`).slice(0, 200), info.currency && /^[A-Z]{3}$/.test(info.currency) ? info.currency : null, actor.membershipId]);
      const newId = r.rows[0]!.id;
      await q.query('update ad_accounts set secret = $2 where id = $1', [newId, this.seal(newId, input.token.trim())]);
      await audit(q, actor, 'ad_account.connect', 'ad_account', newId, { platform: 'meta', externalId: accountId });
      return newId;
    });
    await this.sync(actor.tenantId!, id);
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(`select ${ACCOUNT_COLUMNS} from ad_accounts a where a.id = $1`, [id])).rows[0]);
  }

  async syncNow(actor: Actor, id: string) {
    await this.db.app(tenantCtx(actor), async (q) => {
      if (!(await q.query('select 1 from ad_accounts where id = $1', [id])).rowCount) throw Problem.notFound('Conta não encontrada.');
    });
    await this.sync(actor.tenantId!, id);
    return this.db.app(tenantCtx(actor), async (q) => (await q.query(`select ${ACCOUNT_COLUMNS} from ad_accounts a where a.id = $1`, [id])).rows[0]);
  }

  /**
   * Atualiza as contas da Meta ao abrir o painel: só as que não importam há mais de
   * 15 minutos (ou 1 minuto, quando a pessoa clica em "Atualizar"), para não pedir à Meta
   * a cada clique. Devolve as contas com o horário da última importação.
   */
  async refresh(actor: Actor, force: boolean) {
    const maxAge = force ? '1 minute' : '15 minutes';
    const due = await this.db.app(tenantCtx(actor), async (q) => (await q.query<{ id: string }>(
      `select id from ad_accounts where last_sync_at is null or last_sync_at < now() - interval '${maxAge}' order by created_at`)).rows);
    for (const d of due) await this.sync(actor.tenantId!, d.id);
    const accounts = await this.db.app(tenantCtx(actor), async (q) => (await q.query(`select ${ACCOUNT_COLUMNS} from ad_accounts a order by a.created_at`)).rows);
    return { refreshed: due.length, accounts };
  }

  /** Desliga a conta. O gasto importado dela sai junto. */
  async disconnect(actor: Actor, id: string): Promise<void> {
    await this.db.app(tenantCtx(actor), async (q) => {
      const r = await q.query('delete from ad_accounts where id = $1', [id]);
      if (!r.rowCount) throw Problem.notFound('Conta não encontrada.');
      await audit(q, actor, 'ad_account.disconnect', 'ad_account', id, {});
    });
  }

  /** Importação automática: contas vencidas, uma rodada do despachante. */
  async dispatch(): Promise<number> {
    const due = await this.db.dispatch(async (q) =>
      (await q.query<{ tenant_id: string; account_id: string }>('select tenant_id, account_id from app.ad_sync_due(10)')).rows);
    for (const d of due) await this.sync(d.tenant_id, d.account_id);
    return due.length;
  }

  /**
   * Importa o gasto diário: na primeira vez, 90 dias; depois, os últimos 7
   * (a Meta ainda ajusta os dias recentes). Os dias importados são trocados.
   */
  private async sync(tenantId: string, accountId: string): Promise<void> {
    const ctx = { tenantId, userId: null };
    const a = await this.db.app(ctx, async (q) => (await q.query(
      `select a.id, a.external_id, a.secret, a.last_sync_at, a.ads_synced_at, t.timezone as tz from ad_accounts a join tenants t on t.id = a.tenant_id where a.id = $1`,
      [accountId])).rows[0] as { id: string; external_id: string; secret: Buffer; last_sync_at: Date | null; ads_synced_at: Date | null; tz: string } | undefined);
    if (!a) return;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: a.tz }).format(new Date());
    const since = new Intl.DateTimeFormat('en-CA', { timeZone: a.tz }).format(new Date(Date.now() - (a.last_sync_at ? 7 : 90) * 86_400_000));
    try {
      const days = await this.meta.adSpendByDay(a.external_id, this.open(a.id, a.secret), since, today);
      await this.db.app(ctx, async (q) => {
        await q.query('delete from ad_spend where ad_account_id = $1 and first_day between $2::date and $3::date', [a.id, since, today]);
        for (const d of days) {
          if (d.spend <= 0) continue;
          await q.query(
            `insert into ad_spend (tenant_id, platform, ad_account_id, first_day, last_day, amount_cents)
             values (app.tenant_id(), 'meta', $1, $2, $2, $3)
             on conflict (ad_account_id, first_day) where ad_account_id is not null do update set amount_cents = excluded.amount_cents`,
            [a.id, d.day, Math.round(d.spend * 100)]);
        }
        await q.query(
          `update ad_accounts set status = 'connected', last_error = null, last_sync_at = now(), sync_after = now() + interval '${SYNC_EVERY}' where id = $1`, [a.id]);
      });
      await this.syncAds(ctx, a, today);
    } catch (err) {
      const msg = err instanceof MetaError ? err.message : 'Falha ao importar o gasto da Meta.';
      this.log.warn(`importação de anúncios (${a.id}): ${msg}`);
      await this.db.app(ctx, (q) => q.query(
        `update ad_accounts set status = 'error', last_error = $2, sync_after = now() + interval '1 hour' where id = $1`, [a.id, msg.slice(0, 1000)]));
    }
  }

  /**
   * Gasto por anúncio e por dia (KPIs por anúncio): na primeira vez, 90 dias; depois, os
   * últimos 7. Falha aqui não atrapalha o gasto da conta (só fica no registro).
   */
  private async syncAds(ctx: { tenantId: string; userId: null }, a: { id: string; external_id: string; secret: Buffer; ads_synced_at: Date | null; tz: string }, today: string) {
    const since = new Intl.DateTimeFormat('en-CA', { timeZone: a.tz }).format(new Date(Date.now() - (a.ads_synced_at ? 7 : 90) * 86_400_000));
    try {
      const rows = await this.meta.adInsightsByDay(a.external_id, this.open(a.id, a.secret), since, today);
      await this.db.app(ctx, async (q) => {
        await q.query('delete from ad_insights where ad_account_id = $1 and day between $2::date and $3::date', [a.id, since, today]);
        for (const r of rows) {
          if (r.spend <= 0 && r.impressions <= 0) continue;
          const t = (v: string | null) => (v ? v.slice(0, 400) : null);
          await q.query(
            `insert into ad_insights (tenant_id, ad_account_id, day, ad_id, ad_name, adset_id, adset_name, campaign_id, campaign_name, spend_cents, impressions, clicks,
                                      objective, landing_page_views, leads, add_to_cart, checkouts, add_payment_info, meta_purchases, meta_purchase_cents, conversations, video_views)
             values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
             on conflict (ad_account_id, day, ad_id) do update set ad_name = excluded.ad_name, adset_id = excluded.adset_id, adset_name = excluded.adset_name,
               campaign_id = excluded.campaign_id, campaign_name = excluded.campaign_name, spend_cents = excluded.spend_cents,
               impressions = excluded.impressions, clicks = excluded.clicks, objective = excluded.objective,
               landing_page_views = excluded.landing_page_views, leads = excluded.leads, add_to_cart = excluded.add_to_cart, checkouts = excluded.checkouts,
               add_payment_info = excluded.add_payment_info, meta_purchases = excluded.meta_purchases, meta_purchase_cents = excluded.meta_purchase_cents,
               conversations = excluded.conversations, video_views = excluded.video_views`,
            [a.id, r.day, r.adId, t(r.adName), r.adsetId?.slice(0, 30) ?? null, t(r.adsetName), r.campaignId?.slice(0, 30) ?? null, t(r.campaignName),
              Math.round(r.spend * 100), Math.round(r.impressions), Math.round(r.clicks), r.objective,
              Math.round(r.landingPageViews), Math.round(r.leads), Math.round(r.addToCart), Math.round(r.checkouts), Math.round(r.addPaymentInfo),
              Math.round(r.metaPurchases), Math.round(r.metaPurchaseValue * 100), Math.round(r.conversations), Math.round(r.videoViews)]);
        }
        await q.query('update ad_accounts set ads_synced_at = now() where id = $1', [a.id]);
      });
    } catch (err) {
      this.log.warn(`gasto por anúncio (${a.id}): ${err instanceof MetaError ? err.message : String(err)}`);
      return;
    }
    // Público (idade e gênero) para o painel do cliente. Falha aqui não atrapalha o resto.
    try {
      const token = this.open(a.id, a.secret);
      const rows = [...await this.meta.audienceByDay(a.external_id, token, since, today, 'age'), ...await this.meta.audienceByDay(a.external_id, token, since, today, 'gender')];
      await this.db.app(ctx, async (q) => {
        await q.query('delete from ad_audience where ad_account_id = $1 and day between $2::date and $3::date', [a.id, since, today]);
        for (const r of rows) {
          if (r.spend <= 0 && r.impressions <= 0) continue;
          await q.query(
            `insert into ad_audience (tenant_id, ad_account_id, day, dimension, value, spend_cents, impressions, clicks, meta_purchases, meta_purchase_cents)
             values (app.tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
             on conflict (ad_account_id, day, dimension, value) do update set spend_cents = excluded.spend_cents, impressions = excluded.impressions,
               clicks = excluded.clicks, meta_purchases = excluded.meta_purchases, meta_purchase_cents = excluded.meta_purchase_cents`,
            [a.id, r.day, r.dimension, r.value, Math.round(r.spend * 100), Math.round(r.impressions), Math.round(r.clicks), Math.round(r.metaPurchases), Math.round(r.metaPurchaseValue * 100)]);
        }
      });
    } catch (err) {
      this.log.warn(`público dos anúncios (${a.id}): ${err instanceof MetaError ? err.message : String(err)}`);
    }
  }

  private seal(id: string, token: string): Buffer {
    return this.box.seal(Buffer.from(token, 'utf8'), `ads:${id}`);
  }

  private open(id: string, sealed: Buffer): string {
    return this.box.open(sealed, `ads:${id}`).toString('utf8');
  }
}
