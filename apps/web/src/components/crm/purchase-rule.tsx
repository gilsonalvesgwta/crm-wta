'use client';
import { useId } from 'react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';

export type PurchaseRule = { bought: string[]; boughtMode: 'any' | 'all'; notBought: string[] };
type Product = { id: string; name: string; role: string | null; buyers: number };
const ROLE: Record<string, string> = { main: 'Principal', order_bump: 'Order bump', upsell: 'Upsell', downsell: 'Downsell' };

/** Produtos da Greenn para "comprou / não comprou" (com o papel de cada um). */
export function useSaleProducts() {
  return useLoad(() => api<{ items: Product[] }>('GET', '/api/v1/purchases/products').then((r) => r.items));
}

/** Frase curta da regra: "comprou Louvor Fácil e não comprou Modo Teclado". */
export function purchaseSentence(r: PurchaseRule, products: Product[] | undefined): string {
  const name = (id: string) => products?.find((p) => p.id === id)?.name ?? id;
  const parts: string[] = [];
  if (r.bought.length) parts.push(`comprou ${r.bought.map(name).join(r.boughtMode === 'all' ? ' e ' : ' ou ')}`);
  if (r.notBought.length) parts.push(`não comprou ${r.notBought.map(name).join(' nem ')}`);
  return parts.join(' e ') || 'escolha os produtos';
}

/**
 * Escolha do público pelas compras: marque o que a pessoa comprou e o que ela ainda não comprou.
 * Ex.: comprou "Louvor Fácil" e não comprou "Modo Teclado" → oferecer o Modo Teclado.
 */
export function PurchaseRuleFields({ value, onChange }: { value: PurchaseRule; onChange: (r: PurchaseRule) => void }) {
  const idPrefix = useId();
  const products = useSaleProducts();
  const list = products.data ?? [];
  const toggle = (key: 'bought' | 'notBought', id: string) => {
    const other = key === 'bought' ? 'notBought' : 'bought';
    const has = value[key].includes(id);
    onChange({ ...value, [key]: has ? value[key].filter((x) => x !== id) : [...value[key], id], [other]: value[other].filter((x) => x !== id) });
  };
  if (products.error) return <p className="text-[13px] text-bad">Não foi possível carregar os produtos.</p>;
  if (!products.data) return <p className="text-[13px] text-muted">Carregando produtos…</p>;
  if (!list.length) return <p className="text-[13px] text-muted">Nenhuma venda da Greenn ainda. Os produtos aparecem aqui depois da primeira venda (ou da importação da planilha).</p>;
  const col = (key: 'bought' | 'notBought', title: string, help: string) => (
    <fieldset className="min-w-0 rounded-[10px] border border-line p-3">
      <legend className="px-1 text-[13px] font-semibold">{title}</legend>
      <p className="mb-2 text-[12px] text-muted">{help}</p>
      {key === 'bought' && value.bought.length > 1 ? (
        <div role="radiogroup" aria-label="Como combinar" className="mb-2 flex gap-3 text-[12px]">
          {(['any', 'all'] as const).map((m) => (
            <label key={m} className="flex min-h-6 items-center gap-1.5">
              <input type="radio" name={`${idPrefix}-mode`} checked={value.boughtMode === m} onChange={() => onChange({ ...value, boughtMode: m })} className="size-4" />
              {m === 'any' ? 'qualquer um deles' : 'todos eles'}
            </label>
          ))}
        </div>
      ) : null}
      <ul className="flex flex-col gap-1">
        {list.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-[6px] px-1 text-[13px] hover:bg-surface-2">
              <input type="checkbox" className="size-[18px] shrink-0 accent-[var(--primary)]" checked={value[key].includes(p.id)} onChange={() => toggle(key, p.id)} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {p.role ? <span className="shrink-0 rounded-full bg-surface-2 px-2 text-[11px] text-muted">{ROLE[p.role] ?? p.role}</span> : null}
              <span className="shrink-0 text-[11px] text-muted" title="Compradores">{p.buyers}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-3 md:grid-cols-2">
        {col('bought', 'Comprou', 'A pessoa precisa ter comprado.')}
        {col('notBought', 'Ainda não comprou', 'Quem já comprou algum destes fica de fora.')}
      </div>
      <p className="rounded-[8px] bg-surface-2 px-3 py-2 text-[13px]"><b>Público:</b> quem {purchaseSentence(value, list)}.</p>
    </div>
  );
}

type Purchase = { productId: string; productName: string | null; role: string | null; paidAt: string; amountCents: number | null; method: string | null; refunded: boolean };

/** Compras do contato na Greenn (aparece na ficha do contato quando há alguma). */
export function ContactPurchases({ contactId }: { contactId: string }) {
  const r = useLoad(() => api<{ items: Purchase[] }>('GET', `/api/v1/contacts/${contactId}/purchases`).then((x) => x.items), [contactId]);
  if (!r.data?.length) return null;
  const brl = (c: number | null) => (c == null ? '' : (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
  const valid = r.data.filter((p) => !p.refunded);
  return (
    <section aria-label="Compras" className="rounded-[10px] border border-line bg-surface">
      <header className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
        <h2 className="text-[15px] font-semibold">Compras ({valid.length})</h2>
        <span className="text-[13px] text-muted">{brl(valid.reduce((n, p) => n + (p.amountCents ?? 0), 0))}</span>
      </header>
      <ul className="flex flex-col px-5 py-2">
        {r.data.map((p, i) => (
          <li key={`${p.productId}-${p.paidAt}-${i}`} className="flex items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0">
            <div className="min-w-0">
              <p className={`truncate text-sm font-medium ${p.refunded ? 'text-muted line-through' : ''}`}>{p.productName?.trim() || `Produto ${p.productId}`}</p>
              <p className="text-[12px] text-muted">
                {new Date(p.paidAt).toLocaleDateString('pt-BR')}{p.role ? ` · ${ROLE[p.role] ?? p.role}` : ''}{p.method ? ` · ${p.method}` : ''}{p.refunded ? ' · reembolsada' : ''}
              </p>
            </div>
            <span className="shrink-0 text-sm tabular-nums">{brl(p.amountCents)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
