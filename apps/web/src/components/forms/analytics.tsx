'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { money } from '@/lib/crm';
import type { FormAnalytics } from '@/lib/forms';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { LoadError, Loading } from '@/components/ui/states';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 86_400_000));
const inputCls = 'h-10 rounded-[6px] border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-primary';

const DIMS: [string, string][] = [
  ['utm_content', 'Anúncio'], ['utm_campaign', 'Campanha'], ['utm_term', 'Conjunto'], ['utm_source', 'Origem'], ['device', 'Aparelho'], ['state', 'Estado'],
];

function Kpi({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[10px] border border-line bg-surface p-3">
      <span className="text-[12px] font-medium text-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      {sub ? <span className="text-[12px] text-muted">{sub}</span> : null}
    </div>
  );
}

/** Visitas (barras), leads (linha) e qualificados (tracejada) por dia. */
function Chart({ series }: { series: FormAnalytics['series'] }) {
  const W = 1000, H = 220, pad = 28;
  const max = Math.max(1, ...series.map((s) => Math.max(s.views, s.leads)));
  const bw = (W - pad * 2) / Math.max(series.length, 1);
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const line = (k: 'leads' | 'qualified') => series.map((s, i) => `${i ? 'L' : 'M'}${pad + i * bw + bw / 2},${y(s[k])}`).join('');
  const step = Math.ceil(series.length / 10);
  const total = series.reduce((a, s) => ({ v: a.v + s.views, l: a.l + s.leads, q: a.q + s.qualified }), { v: 0, l: 0, q: 0 });
  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[220px] w-full" role="img"
        aria-label={`Por dia: ${total.v} visitas, ${total.l} leads e ${total.q} qualificados no período`}>
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} className="stroke-line" />
        {series.map((s, i) => (
          <rect key={s.day} x={pad + i * bw + bw * 0.18} y={y(s.views)} width={bw * 0.64} height={H - pad - y(s.views)} rx={3} className="fill-surface-2">
            <title>{`${s.day}: ${s.views} visitas, ${s.leads} leads, ${s.qualified} qualificados`}</title>
          </rect>
        ))}
        <path d={line('leads')} fill="none" className="stroke-primary" strokeWidth={2.5} />
        <path d={line('qualified')} fill="none" className="stroke-ok" strokeWidth={2.5} strokeDasharray="5 4" />
        {series.map((s, i) => (series.length <= 14 || i % step === 0
          ? <text key={s.day} x={pad + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize={11} className="fill-muted">{`${s.day.slice(8, 10)}/${s.day.slice(5, 7)}`}</text>
          : null))}
        <text x={pad} y={14} fontSize={11} className="fill-muted">{`máx. ${max}`}</text>
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block size-3 rounded-sm bg-surface-2 ring-1 ring-line" />Visitas</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 bg-primary" />Leads</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 border-t-2 border-dashed border-ok" />Qualificados</span>
      </figcaption>
    </figure>
  );
}

function Bar({ value, max, tone = 'bg-primary' }: { value: number; max: number; tone?: string }) {
  return (
    <span className="block h-4 w-full overflow-hidden rounded-[4px] bg-surface-2" aria-hidden>
      <i className={`block h-full ${tone}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </span>
  );
}

/** Aba "Análise": funil, origem dos melhores leads, desistência por pergunta e como responderam. */
export function FormAnalyticsPanel({ formId, onLeads }: { formId: string; onLeads?: (utmContent: string) => void }) {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(daysAgo(0));
  const [dim, setDim] = useState('utm_content');
  const data = useLoad(() => api<FormAnalytics>('GET', `/api/v1/forms/${formId}/analytics?from=${from}&to=${to}`), [formId, from, to]);
  const quick = (n: number) => { setFrom(daysAgo(n - 1)); setTo(daysAgo(0)); };
  const r = data.data;
  const t = r?.totals;
  const rows = r?.dimensions[dim] ?? [];
  const hasSpend = rows.some((x) => x.spendCents);
  const per = (c: number | undefined, n: number) => (c && n ? money(Math.round(c / n)) : '—');
  const best = dim.startsWith('utm') ? rows.filter((x) => x.leads >= 3 && x.value !== '(sem valor)').sort((a, b) => b.qualified / b.leads - a.qualified / a.leads)[0] : undefined;
  const maxReach = r ? Math.max(1, t!.starts, ...r.funnel.map((f) => f.reached)) : 1;

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Análise" description="Funil, desistência por pergunta e qual anúncio traz lead qualificado.">
        <div className="flex flex-wrap items-end gap-2">
          <div role="group" aria-label="Período rápido" className="inline-flex gap-1">
            {[7, 30, 90].map((n) => <Button key={n} type="button" variant="secondary" onClick={() => quick(n)}>{n} dias</Button>)}
          </div>
          <label className="flex flex-col gap-1 text-[13px] font-medium">De
            <input type="date" className={inputCls} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">Até
            <input type="date" className={inputCls} value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
          </label>
        </div>
      </Panel>
      {data.error ? <LoadError error={data.error} retry={data.reload} /> : !r || !t ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Visitas" value={t.views} />
            <Kpi label="Iniciaram" value={t.starts} sub={`${pct(t.starts, t.views)} das visitas`} />
            <Kpi label="Leads" value={t.leads} sub={`${pct(t.leads, t.starts)} de quem iniciou`} />
            <Kpi label="Qualificados" value={t.qualified} sub={`${pct(t.qualified, t.leads)} dos leads`} />
            <Kpi label="Concluíram" value={t.completed} sub={`${pct(t.completed, t.starts)} de quem iniciou`} />
            <Kpi label="Agendaram" value={t.scheduled} sub={`${pct(t.scheduled, t.qualified)} dos qualificados`} />
          </div>

          <Panel title="Por dia"><Chart series={r.series} /></Panel>

          <Panel title="De onde vêm os melhores leads" description="Compare promessas e anúncios pela taxa de qualificação, não só pelo volume.">
            <div role="tablist" aria-label="Agrupar por" className="mb-3 flex flex-wrap gap-1.5">
              {DIMS.map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={dim === k} onClick={() => setDim(k)}
                  className={`h-8 rounded-full border px-3 text-[13px] font-medium ${dim === k ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface text-ink hover:bg-surface-2'}`}>{l}</button>
              ))}
            </div>
            {best ? <div className="mb-3"><Alert tone="success">Melhor taxa de qualificação: <b>{best.value}</b> — {pct(best.qualified, best.leads)} dos leads qualificados ({best.qualified} de {best.leads}).</Alert></div> : null}
            {!rows.length ? <p className="text-[13px] text-muted">Sem dados no período.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-[13px]">
                  <thead className="text-muted"><tr className="border-b border-line">
                    <th className="py-2 pr-3 font-medium">{DIMS.find((d) => d[0] === dim)?.[1]}</th>
                    <th className="py-2 pr-3 text-right font-medium">Iniciaram</th><th className="py-2 pr-3 text-right font-medium">Leads</th>
                    <th className="py-2 pr-3 text-right font-medium">Qualificados</th><th className="py-2 pr-3 text-right font-medium">% qualif.</th>
                    <th className="py-2 pr-3 text-right font-medium">Agendaram</th><th className="py-2 pr-3 text-right font-medium">Concluíram</th>
                    {hasSpend ? <><th className="py-2 pr-3 text-right font-medium">Investimento</th><th className="py-2 pr-3 text-right font-medium">Custo por lead</th><th className="py-2 pr-3 text-right font-medium">Custo por qualificado</th></> : null}
                    <th className="py-2 font-medium"><span className="sr-only">Ações</span></th>
                  </tr></thead>
                  <tbody>
                    {rows.map((x) => (
                      <tr key={x.value} className="border-b border-line last:border-0">
                        <td className="max-w-[280px] truncate py-2 pr-3 font-medium">{x.value}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{x.starts}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{x.leads}</td>
                        <td className="py-2 pr-3 text-right font-semibold tabular-nums">{x.qualified}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{x.leads ? pct(x.qualified, x.leads) : '—'}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{x.scheduled}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{x.completed}</td>
                        {hasSpend ? <>
                          <td className="py-2 pr-3 text-right tabular-nums">{x.spendCents ? money(x.spendCents) : '—'}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{per(x.spendCents, x.leads)}</td>
                          <td className="py-2 pr-3 text-right font-semibold tabular-nums">{per(x.spendCents, x.qualified)}</td>
                        </> : null}
                        <td className="py-2 text-right">
                          {dim === 'utm_content' && x.value !== '(sem valor)' && onLeads
                            ? <Button type="button" variant="ghost" aria-label={`Ver os leads do anúncio ${x.value}`} onClick={() => onLeads(x.value)}>Ver leads</Button> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Funil por pergunta" description="Quantas pessoas chegaram em cada pergunta. Quedas grandes indicam perguntas para revisar.">
            <ol className="flex flex-col gap-2">
              {r.funnel.map((f, i) => {
                const prev = i ? r.funnel[i - 1]!.reached : null;
                const drop = prev ? Math.round(((prev - f.reached) / prev) * 100) : 0;
                return (
                  <li key={f.id} className="grid grid-cols-[minmax(140px,1.3fr)_2fr_90px] items-center gap-3 text-[13px]">
                    <span className="truncate" title={f.title}><span className="text-muted">{i + 1}. </span>{f.title.replace(/\*\*/g, '')}</span>
                    <Bar value={f.reached} max={maxReach} />
                    <span className="text-right"><b className="tabular-nums">{f.reached}</b> · {pct(f.reached, maxReach)}{drop > 0 ? <span className="block text-[12px] text-bad">−{drop}% aqui</span> : null}</span>
                  </li>
                );
              })}
            </ol>
          </Panel>

          {r.distribution.length ? (
            <section aria-labelledby="an-dist" className="flex flex-col gap-3">
              <h2 id="an-dist" className="text-base font-semibold">Como as pessoas responderam</h2>
              <div className="grid gap-3 lg:grid-cols-2">
                {r.distribution.map((q) => {
                  const total = q.options.reduce((s, o) => s + o.count, 0) || 1;
                  return (
                    <Panel key={q.id} title={q.title.replace(/\*\*/g, '')}>
                      <ul className="flex flex-col gap-1.5">
                        {q.options.slice(0, 12).map((o) => (
                          <li key={o.label} className="grid grid-cols-[minmax(120px,1.4fr)_1.4fr_70px] items-center gap-2 text-[13px]">
                            <span className="truncate" title={o.label}>{o.label}</span>
                            <Bar value={o.count} max={total} tone="bg-ok" />
                            <span className="text-right tabular-nums"><b>{o.count}</b> · {Math.round((o.count / total) * 100)}%</span>
                          </li>
                        ))}
                      </ul>
                    </Panel>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
