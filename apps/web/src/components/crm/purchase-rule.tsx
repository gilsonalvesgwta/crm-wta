'use client';
import { useId, type ReactNode } from 'react';
import { ShoppingBag, ShoppingCart, Ban } from 'lucide-react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

export type CheckoutKind = 'abandoned' | 'unpaid' | 'refused';
export type PurchaseRule = {
  bought: string[]; boughtMode: 'any' | 'all'; notBought: string[];
  notBoughtAny?: boolean; checkoutKinds?: CheckoutKind[]; checkoutProducts?: string[]; checkoutDays?: number | null;
};
type Product = { id: string; name: string; role: string | null; buyers: number };

const ROLE: Record<string, string> = { main: 'Principal', order_bump: 'Order bump', upsell: 'Upsell', downsell: 'Downsell' };
const KINDS: [CheckoutKind, string][] = [['abandoned', 'Abandonou o carrinho'], ['unpaid', 'Gerou PIX ou boleto e não pagou'], ['refused', 'Teve o cartão recusado']];

export const hasPurchaseRule = (r: PurchaseRule) => r.bought.length > 0 || r.notBought.length > 0 || !!r.notBoughtAny || !!r.checkoutKinds?.length;

/** Produtos vendidos (Greenn) para os filtros "comprou / ainda não comprou". */
export function useProducts() {
  return useLoad(() => api<{ items: Product[] }>('GET', '/api/v1/purchases/products').then((r) => r.items));
}

/** Resumo em português: "abandonou o carrinho de Louvor Fácil e nunca comprou nada". */
export function purchaseText(r: PurchaseRule, products: Product[] | null | undefined): string {
  const name = (id: string) => products?.find((p) => p.id === id)?.name ?? `produto ${id}`;
  const parts: string[] = [];
  const kinds = r.checkoutKinds ?? [];
  if (kinds.length) {
    const what = kinds.map((k) => ({ abandoned: 'abandonou o carrinho', unpaid: 'gerou PIX/boleto e não pagou', refused: 'teve o cartão recusado' })[k]).join(' ou ');
    const prods = r.checkoutProducts?.length ? ` de ${r.checkoutProducts.map(name).join(' ou ')}` : '';
    parts.push(`${what}${prods}${r.checkoutDays ? ` nos últimos ${r.checkoutDays} dias` : ''}`);
  }
  if (r.bought.length) parts.push(`comprou ${r.bought.map(name).join(r.boughtMode === 'all' ? ' e ' : ' ou ')}`);
  if (r.notBoughtAny) parts.push('nunca comprou nenhum produto');
  else if (r.notBought.length) parts.push(`ainda não comprou ${r.notBought.map(name).join(' nem ')}`);
  return parts.join(' e ');
}

function ProductList({ list, checked, onToggle, disabled }: { list: Product[]; checked: string[]; onToggle: (id: string) => void; disabled?: boolean }) {
  return (
    <ul className={`flex flex-col gap-0.5 ${disabled ? 'opacity-50' : ''}`}>
      {list.map((p) => (
        <li key={p.id}>
          <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-[6px] px-1.5 text-[13px] hover:bg-surface-2">
            <input type="checkbox" disabled={disabled} className="size-[18px] shrink-0 accent-[var(--primary)]" checked={checked.includes(p.id)} onChange={() => onToggle(p.id)} />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            {p.role ? <span className="shrink-0 rounded-full bg-surface-2 px-2 text-[11px] text-muted">{ROLE[p.role] ?? p.role}</span> : null}
          </label>
        </li>
      ))}
    </ul>
  );
}

function Box({ title, icon, help, children }: { title: string; icon: ReactNode; help: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-[8px] border border-line bg-surface p-3">
      <legend className="flex items-center gap-1.5 px-1 text-[13px] font-semibold">{icon}{title}</legend>
      <p className="mb-2 text-[12px] text-muted">{help}</p>
      {children}
    </fieldset>
  );
}

/**
 * Público pelas compras: "Foi ao checkout e não pagou" (só nas campanhas), "Comprou" (algum ou todos)
 * e "Ainda não comprou" (estes produtos, ou nenhum produto). Um produto não fica nos dois lados.
 */
export function PurchaseRuleFields({ value, onChange, checkout = false }: { value: PurchaseRule; onChange: (r: PurchaseRule) => void; checkout?: boolean }) {
  const idPrefix = useId();
  const products = useProducts();
  const list = products.data ?? [];
  const toggle = (side: 'bought' | 'notBought', id: string) => {
    const other = side === 'bought' ? 'notBought' : 'bought';
    const on = value[side].includes(id);
    onChange({ ...value, [side]: on ? value[side].filter((x) => x !== id) : [...value[side], id], [other]: value[other].filter((x) => x !== id) });
  };
  if (products.error) return <p className="text-[13px] text-bad">Não foi possível carregar os produtos.</p>;
  if (!products.data) return <p className="text-[13px] text-muted">Carregando produtos…</p>;
  if (!list.length) {
    return <p className="text-[13px] text-muted">Nenhum aviso da Greenn ainda. Os produtos aparecem aqui depois do primeiro aviso (ou da importação da planilha em Configurações › Greenn).</p>;
  }
  const kinds = value.checkoutKinds ?? [];
  const cProducts = value.checkoutProducts ?? [];
  return (
    <div className="flex flex-col gap-3">
      {checkout ? (
        <Box title="Foi até o checkout e não pagou" icon={<ShoppingCart size={14} aria-hidden />}
          help="Pessoas que chegaram na compra mas não finalizaram. Marque um ou mais. Sem nada marcado, este filtro não vale.">
          <div className="flex flex-col gap-1">
            {KINDS.map(([k, label]) => (
              <label key={k} className="flex min-h-8 items-center gap-2 text-[13px]">
                <input type="checkbox" className="size-[18px] shrink-0 accent-[var(--primary)]" checked={kinds.includes(k)}
                  onChange={() => onChange({ ...value, checkoutKinds: kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k] })} />
                {label}
              </label>
            ))}
          </div>
          {kinds.length ? (
            <div className="mt-3 grid gap-3 md:grid-cols-[1fr_200px]">
              <div>
                <p className="mb-1 text-[12px] font-medium">De qual produto? <span className="font-normal text-muted">(nenhum marcado = qualquer produto)</span></p>
                <ProductList list={list} checked={cProducts} onToggle={(id) => onChange({ ...value, checkoutProducts: cProducts.includes(id) ? cProducts.filter((x) => x !== id) : [...cProducts, id] })} />
              </div>
              <label className="flex flex-col gap-1 text-[12px] font-medium">
                Nos últimos (dias)
                <input type="number" min={1} max={365} inputMode="numeric" placeholder="Qualquer época" value={value.checkoutDays ?? ''}
                  onChange={(e) => { const n = Math.round(Number(e.target.value)); onChange({ ...value, checkoutDays: e.target.value && n >= 1 ? Math.min(n, 365) : null }); }}
                  className="h-10 rounded-[6px] border border-line-strong bg-surface px-3 text-sm font-normal" />
                <span className="font-normal text-muted">Vazio = qualquer época.</span>
              </label>
            </div>
          ) : null}
        </Box>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <Box title="Comprou" icon={<ShoppingBag size={14} aria-hidden />} help="Precisa ter comprado (pago e não reembolsado). Nada marcado = não importa.">
          {value.bought.length > 1 ? (
            <div role="radiogroup" aria-label="Precisa ter comprado" className="mb-2 flex gap-3 text-[13px]">
              {(['any', 'all'] as const).map((m) => (
                <label key={m} className="flex min-h-6 items-center gap-1.5">
                  <input type="radio" name={`${idPrefix}-mode`} checked={value.boughtMode === m} onChange={() => onChange({ ...value, boughtMode: m })} className="size-4" />
                  {m === 'any' ? 'qualquer um deles' : 'todos eles'}
                </label>
              ))}
            </div>
          ) : null}
          <ProductList list={list} checked={value.bought} disabled={!!value.notBoughtAny} onToggle={(id) => toggle('bought', id)} />
        </Box>
        <Box title="Ainda não comprou" icon={<Ban size={14} aria-hidden />} help="Sai do público quem já comprou (pago e não reembolsado).">
          <label className="mb-2 flex min-h-9 items-center gap-2 rounded-[6px] bg-surface-2 px-2 text-[13px] font-medium">
            <input type="checkbox" className="size-[18px] shrink-0 accent-[var(--primary)]" checked={!!value.notBoughtAny}
              onChange={(e) => onChange({ ...value, notBoughtAny: e.target.checked, bought: e.target.checked ? [] : value.bought, notBought: e.target.checked ? [] : value.notBought })} />
            Nenhum produto (nunca comprou nada)
          </label>
          <ProductList list={list} checked={value.notBought} disabled={!!value.notBoughtAny} onToggle={(id) => toggle('notBought', id)} />
        </Box>
      </div>
      {hasPurchaseRule(value) ? <p className="rounded-[8px] bg-surface-2 px-3 py-2 text-[13px]"><b>Quem recebe:</b> quem {purchaseText(value, list)}.</p> : null}
    </div>
  );
}

type ContactPurchase = { productId: string; productName: string | null; role: string | null; paidAt: string; amountCents: number | null; method: string | null; refunded: boolean };

/** Ficha do contato: tudo o que a pessoa comprou na Greenn (some quando não há compra). */
export function ContactPurchasesPanel({ contactId }: { contactId: string }) {
  const r = useLoad(() => api<{ items: ContactPurchase[] }>('GET', `/api/v1/contacts/${contactId}/purchases`).then((x) => x.items).catch(() => []), [contactId]);
  const items = r.data ?? [];
  if (!items.length) return null;
  const paid = items.filter((x) => !x.refunded);
  const total = paid.reduce((n, x) => n + (x.amountCents ?? 0), 0);
  return (
    <section aria-label="Compras" className="rounded-[10px] border border-line bg-surface">
      <header className="flex items-baseline justify-between gap-2 border-b border-line px-5 py-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><ShoppingBag size={16} aria-hidden />Compras ({paid.length})</h2>
        <span className="text-[13px] text-muted">{(total / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no total</span>
      </header>
      <ul className="flex flex-col px-5 py-2">
        {items.map((p, i) => (
          <li key={`${p.productId}-${i}`} className="flex items-center gap-2 border-b border-line py-2 text-[13px] last:border-0">
            <span className={`min-w-0 flex-1 truncate font-medium ${p.refunded ? 'text-muted line-through' : ''}`}>{p.productName?.trim() || `Produto ${p.productId}`}</span>
            {p.role ? <span className="shrink-0 rounded-full bg-surface-2 px-2 text-[11px] text-muted">{ROLE[p.role] ?? p.role}</span> : null}
            {p.refunded ? <span className="shrink-0 rounded-full bg-bad-soft px-2 text-[11px] text-bad">Reembolsado</span> : null}
            <span className="shrink-0 tabular-nums text-muted">{p.amountCents != null ? (p.amountCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : ''}</span>
            <span className="shrink-0 text-[12px] text-muted">{new Date(p.paidAt).toLocaleDateString('pt-BR')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
