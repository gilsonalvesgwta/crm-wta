import type { Q } from '../infra/db.js';

/**
 * Compras de cada contato (vendas da Greenn): o que a pessoa comprou de verdade, para escolher
 * o público certo ("comprou o Louvor Fácil e ainda não comprou o bump 2").
 * Vale a venda paga e não reembolsada, ligada ao contato ou com o mesmo e-mail/telefone
 * (assim entram também as vendas antigas importadas pela planilha).
 */

/** Códigos de produto comprados (pagos e não reembolsados) pelo contato da expressão `contact`. */
export function purchasedSql(contact: string): string {
  return `(select distinct e.product_id from sales_events e
     where e.kind like 'greenn.%' and e.status in ('paid', 'trialing') and e.product_id is not null
       and (e.contact_id = ${contact}
            or (e.customer_email is not null and lower(e.customer_email) in (select ce.email from contact_emails ce where ce.contact_id = ${contact}))
            or (e.customer_phone is not null and e.customer_phone in (select cp.e164 from contact_phones cp where cp.contact_id = ${contact})))
       and not exists (select 1 from sales_events r
                        where coalesce(r.sale_id, r.contract_id, r.id::text) = coalesce(e.sale_id, e.contract_id, e.id::text)
                          and r.status in ('refunded', 'chargedback')))`;
}

export type PurchaseRule = { bought: string[]; boughtMode: 'any' | 'all'; notBought: string[] };

/** Condições SQL: comprou (algum/todos) e não comprou nenhum dos produtos. `add` põe o valor como parâmetro. */
export function purchaseCond(contact: string, r: PurchaseRule, add: (v: unknown) => string): string[] {
  const out: string[] = [];
  const bought = [...new Set(r.bought)], notBought = [...new Set(r.notBought)];
  if (bought.length) {
    out.push(r.boughtMode === 'all'
      ? `(select count(*) from ${purchasedSql(contact)} pp where pp.product_id = any(${add(bought)}::text[])) = ${add(bought.length)}`
      : `exists (select 1 from ${purchasedSql(contact)} pp where pp.product_id = any(${add(bought)}::text[]))`);
  }
  if (notBought.length) out.push(`not exists (select 1 from ${purchasedSql(contact)} pp where pp.product_id = any(${add(notBought)}::text[]))`);
  return out;
}

/** Confere a regra para um contato (passo "Só continuar se…" da automação). */
export async function checkPurchases(q: Q, contactId: string, r: PurchaseRule): Promise<{ ok: boolean; bought: string[] }> {
  const bought = (await q.query<{ product_id: string }>(`select product_id from ${purchasedSql('$1::uuid')} pp`, [contactId])).rows.map((x) => x.product_id);
  const has = new Set(bought);
  const yes = !r.bought.length || (r.boughtMode === 'all' ? r.bought.every((p) => has.has(p)) : r.bought.some((p) => has.has(p)));
  const no = !r.notBought.some((p) => has.has(p));
  return { ok: yes && no, bought };
}
