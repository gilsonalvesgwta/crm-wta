// Leitura dos avisos (webhooks) da Greenn. Mesma regra usada na plataforma
// Português com João Paulo, que está em produção:
// - venda avulsa paga: libera (soma a duração da oferta);
// - venda reembolsada ou contestada: encerra na hora;
// - contrato (assinatura) pago ou em teste: libera até o fim do período do contrato;
// - contrato não pago ou cancelado: vale até o fim do período já pago;
// - o resto (aguardando pagamento, recusado, carrinho abandonado) só fica registrado.
// Os campos seguem a documentação pública da Greenn; a confirmação com um aviso
// real fica registrada em docs/INTEGRATIONS.md.

import { createHash, timingSafeEqual } from 'node:crypto';

export type GreennEventType = 'sale' | 'contract' | 'lead';

export type GreennEvent = {
  type: GreennEventType;
  status: string | null;
  productId: string | null;
  productName: string | null;
  subscription: boolean;
  saleId: string | null;
  contractId: string | null;
  periodEnd: string | null;
  customer: { email: string; name: string; phone: string | null } | null;
};

export type GreennRead = { ok: true; event: GreennEvent } | { ok: false; reason: string };

/** liberar | encerrar (na hora) | ate_fim (vale até o fim do período) | nenhuma */
export type GreennAction = 'grant' | 'revoke' | 'until_period_end' | 'none';

function obj(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function str(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

function id(v: unknown): string | null {
  const s = str(v);
  return s && /^[0-9A-Za-z_-]{1,40}$/.test(s) ? s : null;
}

export function readGreennEvent(body: unknown): GreennRead {
  const root = obj(body);
  if (!root) return { ok: false, reason: 'corpo_invalido' };
  const type = str(root.type);
  if (type !== 'sale' && type !== 'contract' && type !== 'lead') return { ok: false, reason: 'tipo_desconhecido' };
  const product = obj(root.product);
  const sale = obj(root.sale) ?? obj(root.currentSale);
  const contract = obj(root.contract);
  const person = obj(root.client) ?? obj(root.lead);

  let customer: GreennEvent['customer'] = null;
  const rawEmail = person ? str(person.email) : null;
  if (rawEmail) {
    const email = rawEmail.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, reason: 'email_invalido' };
    customer = { email, name: (person && str(person.name)) ?? '', phone: person ? str(person.cellphone) : null };
  }
  const event: GreennEvent = {
    type,
    status: str(root.currentStatus),
    productId: product ? id(product.id) : null,
    productName: product ? str(product.name) : null,
    subscription: (product ? str(product.type) ?? '' : '').toUpperCase() === 'SUBSCRIPTION',
    saleId: sale ? id(sale.id) : null,
    contractId: contract ? id(contract.id) : null,
    periodEnd: contract ? str(contract.current_period_end) : null,
    customer,
  };
  if (type !== 'lead') {
    if (!event.productId) return { ok: false, reason: 'produto_ausente' };
    if (!event.customer) return { ok: false, reason: 'cliente_ausente' };
    if (type === 'sale' && !event.saleId) return { ok: false, reason: 'venda_ausente' };
    if (type === 'contract' && !event.contractId) return { ok: false, reason: 'contrato_ausente' };
  }
  return { ok: true, event };
}

export function greennAction(e: GreennEvent): GreennAction {
  if (e.type === 'sale') {
    if (e.status === 'paid' && !e.subscription) return 'grant';
    if (e.status === 'refunded' || e.status === 'chargedback') return 'revoke';
    return 'none';
  }
  if (e.type === 'contract') {
    if (e.status === 'paid' || e.status === 'trialing') return 'grant';
    if (e.status === 'unpaid' || e.status === 'canceled') return 'until_period_end';
    return 'none';
  }
  return 'none';
}

/** Data do fim do período ("2026-11-08 12:00:00", horário de Brasília) como instante. */
export function parsePeriodEnd(s: string | null): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? '23'}:${m[5] ?? '59'}:${m[6] ?? '59'}-03:00`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Impressão digital do aviso: o mesmo aviso reenviado não é aplicado de novo. */
export function fingerprint(e: GreennEvent): string {
  return createHash('sha256')
    .update([e.type, e.status, e.productId, e.saleId, e.contractId, e.periodEnd, e.customer?.email].join('|'))
    .digest('hex');
}

/** Compara o segredo do endereço sem revelar, pelo tempo de resposta, quanto acertou. */
export function secretMatches(received: string, expected: string): boolean {
  if (!expected) return false;
  const a = createHash('sha256').update(received).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

// ---- Vendas da empresa (webhook por empresa, gatilhos das automações) ---------

/** Gatilho das automações para o aviso de venda de uma empresa (null: só registra). */
export function greennSaleKind(e: GreennEvent): string | null {
  if (e.type === 'lead') return 'greenn.abandoned';
  if (e.type === 'sale') {
    switch (e.status) {
      case 'paid': return 'greenn.paid';
      case 'waiting_payment': return 'greenn.waiting_payment';
      case 'refused': return 'greenn.refused';
      case 'refunded': case 'chargedback': return 'greenn.refunded';
      case 'abandoned': return 'greenn.abandoned';
      default: return null;
    }
  }
  if (e.status === 'paid' || e.status === 'trialing') return 'greenn.subscription_active';
  if (e.status === 'unpaid' || e.status === 'canceled' || e.status === 'ended') return 'greenn.subscription_canceled';
  return null;
}

export type GreennUtm = { source: string | null; medium: string | null; campaign: string | null; content: string | null };
export type GreennExtras = { amountCents: number | null; method: string | null; phone: string | null; name: string | null; email: string | null; utm: GreennUtm };

/** Valor, forma de pagamento e o contato (também do carrinho abandonado, que pode vir sem e-mail). */
export function greennExtras(body: unknown): GreennExtras {
  const root = obj(body) ?? {};
  const sale = obj(root.sale) ?? obj(root.currentSale) ?? {};
  const person = obj(root.client) ?? obj(root.lead) ?? {};
  let amountCents: number | null = null;
  for (const k of ['total', 'amount', 'price', 'value']) {
    const raw = sale[k];
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : NaN;
    if (Number.isFinite(n) && n >= 0 && n < 1e9) { amountCents = Math.round(n * 100); break; }
  }
  const email = str(person.email)?.toLowerCase() ?? null;
  return {
    amountCents,
    method: str(sale.method)?.slice(0, 40) ?? null,
    phone: (str(person.cellphone) ?? str(person.phone))?.slice(0, 40) ?? null,
    name: str(person.name)?.slice(0, 200) ?? null,
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.slice(0, 254) : null,
    utm: findUtm(body),
  };
}

/**
 * UTM da venda, onde quer que o checkout mande (utm_source… em qualquer nível do aviso,
 * ou numa lista de {key, value}). Sem UTM: tudo vazio.
 */
export function findUtm(body: unknown): GreennUtm {
  const out: GreennUtm = { source: null, medium: null, campaign: null, content: null };
  const keys: Record<string, keyof GreennUtm> = { utm_source: 'source', utm_medium: 'medium', utm_campaign: 'campaign', utm_content: 'content' };
  const take = (k: string, v: unknown) => {
    const f = keys[k.toLowerCase()];
    const s = str(v);
    if (f && s && !out[f]) out[f] = s.slice(0, 200);
  };
  const walk = (v: unknown, depth: number) => {
    if (depth > 5 || v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v.slice(0, 50)) walk(x, depth + 1); return; }
    const o = v as Record<string, unknown>;
    // Lista de metadados: { key: "utm_source", value: "facebook" }.
    const k = str(o.key) ?? str(o.name) ?? str(o.meta_key);
    if (k) take(k, o.value ?? o.meta_value);
    for (const [kk, vv] of Object.entries(o)) {
      if (typeof vv === 'object') walk(vv, depth + 1); else take(kk, vv);
    }
  };
  walk(body, 0);
  return out;
}

const METHODS: Record<string, string> = {
  CREDIT_CARD: 'cartão de crédito', TWO_CREDIT_CARDS: 'dois cartões', PIX: 'Pix', BOLETO: 'boleto', PAYPAL: 'PayPal',
};

/** "PIX" → "Pix", "CREDIT_CARD" → "cartão de crédito". */
export function greennMethodLabel(m: string | null): string {
  if (!m) return '';
  return METHODS[m.toUpperCase()] ?? m.toLowerCase().replace(/_/g, ' ');
}

/** Impressão digital do aviso de venda (inclui a empresa: o mesmo aviso em duas empresas conta para as duas). */
export function saleFingerprint(e: GreennEvent, x: GreennExtras): string {
  return createHash('sha256')
    .update(['venda', e.type, e.status, e.productId, e.saleId, e.contractId, e.periodEnd, e.customer?.email ?? x.email, x.phone].join('|'))
    .digest('hex');
}

/** Quem vai comprar: o que o checkout da Greenn já abre preenchido. */
export type CheckoutBuyer = { name?: string | null; email?: string | null; phone?: string | null };

/**
 * Celular para o checkout: só números, com DDD e o nono dígito (ex.: 47988929539).
 * Aceita +55 com ou sem o 9 (o WhatsApp às vezes manda sem). Outro país: número completo.
 */
export function checkoutPhone(e164: string | null | undefined): string | null {
  const d = (e164 ?? '').replace(/\D/g, '');
  if (!d) return null;
  const br = /^55(\d{2})(\d{8,9})$/.exec(d);
  if (!br) return d.length >= 8 && d.length <= 15 ? d : null;
  const [, ddd, rest] = br as unknown as [string, string, string];
  return rest.length === 8 && /^[6-9]/.test(rest) ? `${ddd}9${rest}` : `${ddd}${rest}`;
}

/**
 * Links de checkout da Greenn (payfast.greenn.com.br, greenn.com.br) num texto: acrescenta
 * nome (fn), e-mail (em) e celular (ph) de quem vai comprar, para o checkout abrir preenchido.
 * O que já estiver no link fica como está; dado vazio não entra.
 */
export function prefillGreennLinks(text: string, who: CheckoutBuyer): string {
  if (!text || !/greenn\.com\.br/i.test(text)) return text;
  const fill: [string, string | null][] = [
    ['fn', who.name?.trim() || null],
    ['em', who.email?.trim() || null],
    ['ph', checkoutPhone(who.phone)],
  ];
  return text.replace(/https?:\/\/[^\s<>"')\]]+/gi, (raw) => {
    // Pontuação no fim da frase não faz parte do link.
    const tail = /[.,;:!?]+$/.exec(raw)?.[0] ?? '';
    const link = tail ? raw.slice(0, -tail.length) : raw;
    let u: URL;
    try { u = new URL(link); } catch { return raw; }
    if (!/(^|\.)greenn\.com\.br$/i.test(u.hostname) || /^\/ajuda\b/.test(u.pathname)) return raw;
    let changed = false;
    for (const [k, v] of fill) {
      if (v && !u.searchParams.has(k)) { u.searchParams.set(k, v); changed = true; }
    }
    return changed ? u.toString() + tail : raw;
  });
}
