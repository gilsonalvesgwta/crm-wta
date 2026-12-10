'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { money } from '@/lib/crm';
import { Panel } from '@/components/ui/panel';
import { LoadError, Loading } from '@/components/ui/states';

type AdRow = {
  adId: string; adName: string | null; adsetName: string | null; campaignName: string | null;
  spendCents: number; impressions: number; clicks: number; leads: number; qualified: number; scheduled: number; sales: number; revenueCents: number;
};
type ByAd = { from: string; to: string; accounts: number; adsSyncedAt: string | null; items: AdRow[] };

const per = (cents: number, n: number) => (n > 0 && cents > 0 ? money(Math.round(cents / n)) : '—');
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—');

const SORTS = [
  ['spendCents', 'Investimento'], ['leads', 'Leads'], ['qualified', 'Qualificados'], ['cpq', 'Menor custo por qualificado'],
] as const;

/** KPIs por anúncio da Meta: quanto custou cada lead, lead qualificado, agendamento e venda. */
export function AdsByAdPanel({ from, to }: { from: string; to: string }) {
  const data = useLoad(() => api<ByAd>('GET', `/api/v1/ads/by-ad?from=${from}&to=${to}`), [from, to]);
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('spendCents');
  const r = data.data;
  if (data.error) return <LoadError error={data.error} retry={data.reload} />;
  if (!r) return <Loading />;
  if (!r.accounts) return null;
  const items = [...r.items].sort((a, b) => {
    if (sort === 'cpq') {
      const x = a.qualified ? a.spendCents / a.qualified : Infinity, y = b.qualified ? b.spendCents / b.qualified : Infinity;
      return x - y || b.spendCents - a.spendCents;
    }
    return b[sort] - a[sort];
  });
  const tot = r.items.reduce((s, x) => ({
    spendCents: s.spendCents + x.spendCents, leads: s.leads + x.leads, qualified: s.qualified + x.qualified, scheduled: s.scheduled + x.scheduled,
    sales: s.sales + x.sales, revenueCents: s.revenueCents + x.revenueCents, clicks: s.clicks + x.clicks, impressions: s.impressions + x.impressions,
  }), { spendCents: 0, leads: 0, qualified: 0, scheduled: 0, sales: 0, revenueCents: 0, clicks: 0, impressions: 0 });
  return (
    <Panel title="Por anúncio (Meta Ads)"
      description="Investimento importado da Meta por anúncio, com os leads que vieram de cada um (pelo ad_id ou pelo nome do anúncio no utm_content), os qualificados e agendados dos formulários do CRM e as vendas.">
      {!r.items.length ? (
        <p className="text-[13px] text-muted">
          {r.adsSyncedAt ? 'Nenhum anúncio com gasto ou lead no período.' : 'O gasto por anúncio aparece depois da próxima importação da conta da Meta (a cada 6 horas, ou em "Importar agora").'}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div role="tablist" aria-label="Ordenar anúncios" className="flex flex-wrap gap-1.5">
            {SORTS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={sort === k} onClick={() => setSort(k)}
                className={`h-8 rounded-full border px-3 text-[13px] font-medium ${sort === k ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface text-ink hover:bg-surface-2'}`}>{l}</button>
            ))}
          </div>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[1080px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-3 font-medium">Anúncio</th>
                  <th className="py-2 pr-3 text-right font-medium">Investimento</th>
                  <th className="py-2 pr-3 text-right font-medium">Cliques (CTR)</th>
                  <th className="py-2 pr-3 text-right font-medium">Leads</th>
                  <th className="py-2 pr-3 text-right font-medium">Custo por lead</th>
                  <th className="py-2 pr-3 text-right font-medium">Qualificados</th>
                  <th className="py-2 pr-3 text-right font-medium">Custo por qualificado</th>
                  <th className="py-2 pr-3 text-right font-medium">Agendados</th>
                  <th className="py-2 pr-3 text-right font-medium">Custo por agendamento</th>
                  <th className="py-2 text-right font-medium">Vendas</th>
                </tr>
              </thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x.adId} className="border-b border-line last:border-0">
                    <td className="max-w-[300px] py-2 pr-3">
                      <span className="block truncate font-medium" title={x.adName ?? x.adId}>{x.adName ?? `Anúncio ${x.adId}`}</span>
                      <span className="block truncate text-[12px] text-muted">{[x.campaignName, x.adsetName].filter(Boolean).join(' › ') || '—'}</span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.spendCents ? money(x.spendCents) : '—'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.clicks} <span className="text-muted">({pct(x.clicks, x.impressions)})</span></td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.leads}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{per(x.spendCents, x.leads)}</td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{x.qualified}</td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{per(x.spendCents, x.qualified)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{x.scheduled}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{per(x.spendCents, x.scheduled)}</td>
                    <td className="py-2 text-right tabular-nums">{x.sales}{x.revenueCents ? <span className="block text-[12px] text-muted">{money(x.revenueCents)}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line font-semibold">
                  <td className="py-2 pr-3">Total dos anúncios</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{money(tot.spendCents)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{tot.clicks} <span className="font-normal text-muted">({pct(tot.clicks, tot.impressions)})</span></td>
                  <td className="py-2 pr-3 text-right tabular-nums">{tot.leads}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{per(tot.spendCents, tot.leads)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{tot.qualified}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{per(tot.spendCents, tot.qualified)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{tot.scheduled}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{per(tot.spendCents, tot.scheduled)}</td>
                  <td className="py-2 text-right tabular-nums">{tot.sales}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-[12px] text-muted">
            Para os leads serem ligados ao anúncio, use nos anúncios os parâmetros de URL do formulário (Compartilhar › Parâmetros de URL para os anúncios do Meta), que levam o ad_id e o nome do anúncio.
          </p>
        </div>
      )}
    </Panel>
  );
}
