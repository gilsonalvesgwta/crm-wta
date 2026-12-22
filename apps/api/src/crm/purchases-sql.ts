import type { Q } from '../infra/db.js';

/**
 * Compras e tentativas de compra de cada contato (avisos da Greenn), para escolher o público certo:
 * "comprou o Louvor Fácil e ainda não comprou o bump 2", "abandonou o carrinho e nunca comprou nada".
 * Vale o aviso ligado ao contato ou com o mesmo e-mail/telefone (assim entram também as vendas
 * antigas importadas pela planilha). Compra = paga e não reembolsada.
 */

/** O aviso `e` é do contato da expressão `contact` (pelo contato, e-mail ou telefone). */
function ofContact(contact: string, e = 'e'): string {
  return `(${e}.contact_id = ${contact}
            or (${e}.customer_email is not null and lower(${e}.customer_email) in (select ce.email from contact_emails ce where ce.contact_id = ${contact}))
            or (${e}.customer_phone is not null and ${e}.customer_phone in (select cp.e164 from contact_phones cp where cp.contact_id = ${contact})))`;
}

/** Códigos de produto comprados (pagos e não reembolsados) pelo contato da expressão `contact`. */
export function purchasedSql(contact: string): string {
  return `(select distinct e.product_id from sales_events e
     where e.kind like 'greenn.%' and e.status in ('paid', 'trialing') and e.product_id is not null
       and ${ofContact(contact)}
       and not exists (select 1 from sales_events r
                        where coalesce(r.sale_id, r.contract_id, r.id::text) = coalesce(e.sale_id, e.contract_id, e.id::text)
                          and r.status in ('refunded', 'chargedback')))`;
}

/** Tentativas de compra sem pagar: carrinho abandonado, PIX/boleto gerado e não pago, cartão recusado. */
export const CHECKOUT_KINDS = { abandoned: 'greenn.abandoned', unpaid: 'greenn.waiting_payment', refused: 'greenn.refused' } as const;
export type CheckoutKind = keyof typeof CHECKOUT_KINDS;

export type PurchaseRule = {
  bought: string[]; boughtMode: 'any' | 'all'; notBought: string[];
  /** Nunca comprou nenhum produto. */
  notBoughtAny?: boolean;
  /** Foi até o checkout (estes tipos) sem pagar; produtos vazios = qualquer produto; dias = só nos últimos N dias. */
  checkoutKinds?: CheckoutKind[]; checkoutProducts?: string[]; checkoutDays?: number | null;
};

export const emptyRule = (r: PurchaseRule) =>
  !r.bought.length && !r.notBought.length && !r.notBoughtAny && !(r.checkoutKinds?.length);

/** Condições SQL da regra para o contato da expressão `contact`. `add` põe o valor como parâmetro. */
export function purchaseCond(contact: string, r: PurchaseRule, add: (v: unknown) => string): string[] {
  const out: string[] = [];
  const bought = [...new Set(r.bought)], notBought = [...new Set(r.notBought)];
  if (bought.length) {
    out.push(r.boughtMode === 'all'
      ? `(select count(*) from ${purchasedSql(contact)} pp where pp.product_id = any(${add(bought)}::text[])) = ${add(bought.length)}`
      : `exists (select 1 from ${purchasedSql(contact)} pp where pp.product_id = any(${add(bought)}::text[]))`);
  }
  if (r.notBoughtAny) out.push(`not exists (select 1 from ${purchasedSql(contact)} pp)`);
  else if (notBought.length) out.push(`not exists (select 1 from ${purchasedSql(contact)} pp where pp.product_id = any(${add(notBought)}::text[]))`);
  const kinds = [...new Set(r.checkoutKinds ?? [])].map((k) => CHECKOUT_KINDS[k]).filter(Boolean);
  if (kinds.length) {
    const products = [...new Set(r.checkoutProducts ?? [])];
    out.push(`exists (select 1 from sales_events e where e.kind = any(${add(kinds)}::text[]) and ${ofContact(contact)}
      ${products.length ? `and e.product_id = any(${add(products)}::text[])` : ''}
      ${r.checkoutDays ? `and e.received_at >= now() - make_interval(days => ${add(r.checkoutDays)}::int)` : ''})`);
  }
  return out;
}

/** Confere a regra para um contato (na hora do envio da automação). */
export async function checkPurchases(q: Q, contactId: string, r: PurchaseRule): Promise<{ ok: boolean; bought: string[] }> {
  const params: unknown[] = [contactId];
  const add = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const conds = purchaseCond('$1::uuid', r, add);
  const ok = conds.length ? (await q.query<{ ok: boolean }>(`select (${conds.join(') and (')}) as ok`, params)).rows[0]!.ok : true;
  const bought = (await q.query<{ product_id: string }>(`select product_id from ${purchasedSql('$1::uuid')} pp`, [contactId])).rows.map((x) => x.product_id);
  return { ok, bought };
}
