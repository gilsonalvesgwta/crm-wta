'use client';
import { useId, type ReactNode } from 'react';
import { ShoppingBag, Ban } from 'lucide-react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

export type PurchaseRule = { bought: string[]; boughtMode: 'any' | 'all'; notBought: string[] };
type Product = { id: string; name: string; role: string | null; buyers: number };

const ROLE: Record<string, string> = { main: 'Principal', order_bump: 'Order bump', upsell: 'Upsell', downsell: 'Downsell' };

/** Produtos vendidos (Greenn) para os filtros "comprou / ainda não comprou". */
export function useProducts() {
  return useLoad(() => api<{ items: Product[] }>('GET', '/api/v1/purchases/products').then((r) => r.items));
}

/** Resumo em português: "comprou Louvor Fácil e não comprou Modo Teclado". */
export function purchaseText(r: PurchaseRule, products: Product[] | null | undefined): string {
  const name = (id: string) => products?.find((p) => p.id === id)?.name ?? `produto ${id}`;
  const parts: string[] = [];
  if (r.bought.length) parts.push(`comprou ${r.bought.map(name).join(r.boughtMode === 'all' ? ' e ' : ' ou ')}`);
  if (r.notBought.length) parts.push(`ainda não comprou ${r.notBought.map(name).join(' nem ')}`);
  return parts.join(' e ');
}

/**
 * Escolha do público pelas compras: "Comprou" (algum ou todos) e "Ainda não comprou" (nenhum destes).
 * Um produto não pode estar nos dois lados.
 */
export function PurchaseRuleFields({ value, onChange }: { value: PurchaseRule; onChange: (r: PurchaseRule) => void; idPrefix?: string }) {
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
    return <p className="text-[13px] text-muted">Nenhuma venda da Greenn ainda. Os produtos aparecem aqui depois da primeira venda (ou da importação da planilha em Configurações › Greenn).</p>;
  }
  const Side = ({ side, title, icon, help }: { side: 'bought' | 'notBought'; title: string; icon: ReactNode; help: string }) => (
    <fieldset className="min-w-0 rounded-[8px] border border-line bg-surface p-3">
      <legend className="flex items-center gap-1.5 px-1 text-[13px] font-semibold">{icon}{title}</legend>
      <p className="mb-2 text-[12px] text-muted">{help}</p>
      {side === 'bought' && value.bought.length > 1 ? (
        <div role="radiogroup" aria-label="Precisa ter comprado" className="mb-2 flex gap-3 text-[13px]">
          {(['any', 'all'] as const).map((m) => (
            <label key={m} className="flex min-h-6 items-center gap-1.5">
              <input type="radio" name={`${idPrefix}-mode`} checked={value.boughtMode === m} onChange={() => onChange({ ...value, boughtMode: m })} className="size-4" />
              {m === 'any' ? 'qualquer um deles' : 'todos eles'}
            </label>
          ))}
        </div>
      ) : null}
      <ul className="flex flex-col gap-0.5">
        {list.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-[6px] px-1.5 text-[13px] hover:bg-surface-2">
              <input type="checkbox" className="size-[18px] shrink-0 accent-[var(--primary)]" checked={value[side].includes(p.id)} onChange={() => toggle(side, p.id)} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {p.role ? <span className="shrink-0 rounded-full bg-surface-2 px-2 text-[11px] text-muted">{ROLE[p.role] ?? p.role}</span> : null}
              <span className="shrink-0 text-[11px] text-muted" title="Pessoas que compraram">{p.buyers}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-3 md:grid-cols-2">
        <Side side="bought" title="Comprou" icon={<ShoppingBag size={14} aria-hidden />} help="Precisa ter comprado (pago e não reembolsado)." />
        <Side side="notBought" title="Ainda não comprou" icon={<Ban size={14} aria-hidden />} help="Sai do público quem já comprou qualquer um destes." />
      </div>
      {value.bought.length || value.notBought.length ? (
        <p className="text-[13px]"><b>Público:</b> quem {purchaseText(value, list)}.</p>
      ) : null}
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
