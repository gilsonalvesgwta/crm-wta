'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { CalendarCheck, CalendarClock, FileSignature, GraduationCap, Megaphone, School, Target, Users, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { money } from '@/lib/crm';
import { MetaRefresh } from './ad-spend';
import { RANGES, iso, rangeOf } from './infoproduct-dashboard';
import { Panel } from '@/components/ui/panel';
import { Alert } from '@/components/ui/alert';
import { Empty, LoadError, Loading } from '@/components/ui/states';

type AdRow = { adId: string; adName: string; campaignId: string | null; campaignName: string | null; adsetName: string | null; spendCents: number; leads: number; scheduled: number; visited: number; proposals: number; won: number; vgvCents: number };
type Metrics = {
  pipeline: { id: string; name: string } | null;
  stagesFound: { scheduled: boolean; visited: boolean; negotiation: boolean };
  totals: { leads: number; adLeads: number; spendCents: number; scheduled: number; visited: number; negotiating: number; enrolled: number; enrolledValueCents: number; lost: number };
  grades: { grade: string; leads: number; visited: number; enrolled: number }[];
  sources: { source: string; count: number }[];
  ads: AdRow[];
};

const int = (n: number) => n.toLocaleString('pt-BR');
const brl = (c: number | null) => (c === null ? '—' : money(c, 'BRL'));
const pct = (n: number | null) => (n === null ? '—' : `${(n * 100).toFixed(1).replace('.', ',')}%`);
const div = (a: number, b: number) => (b > 0 ? a / b : null);

function Card({ label, value, foot, icon }: { label: string; value: string; foot?: ReactNode; icon: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <span aria-hidden className="flex size-8 items-center justify-center rounded-[8px] bg-surface-2 text-muted">{icon}</span>
      </div>
      <p className="text-2xl font-semibold tabular-nums tracking-[-0.02em]">{value}</p>
      {foot ? <p className="text-[12px] text-muted">{foot}</p> : null}
    </div>
  );
}

/**
 * Painel da escola: do anúncio à matrícula. Leads (com o anúncio de origem), visitas
 * agendadas e realizadas, matrículas, conversão e tudo por série de interesse.
 */
export function SchoolDashboard() {
  const [range, setRange] = useState('hoje');
  const [tick, setTick] = useState(0);
  const [group, setGroup] = useState<'ad' | 'campaign'>('campaign');
  const r = rangeOf(range);
  const to = new Date(r.to.getTime() - 86_400_000);
  const qs = `from=${iso(r.from)}&to=${iso(to)}`;
  const data = useLoad(() => api<Metrics>('GET', `/api/v1/school-metrics?${qs}`), [qs, tick]);
  const m = data.data;
  const t = m?.totals;

  const rows: AdRow[] = !m?.ads ? [] : group === 'ad' ? m.ads : [...m.ads.reduce((acc, a) => {
    const k = a.campaignId ?? a.adId;
    const cur = acc.get(k) ?? { ...a, adId: k, adName: a.campaignName ?? a.adName, adsetName: null, spendCents: 0, leads: 0, scheduled: 0, visited: 0, proposals: 0, won: 0, vgvCents: 0 };
    cur.spendCents += a.spendCents; cur.leads += a.leads; cur.scheduled += a.scheduled; cur.visited += a.visited; cur.proposals += a.proposals; cur.won += a.won; cur.vgvCents += a.vgvCents;
    acc.set(k, cur);
    return acc;
  }, new Map<string, AdRow>()).values()].sort((a, b) => b.leads - a.leads || b.spendCents - a.spendCents);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line bg-surface p-3">
        <div role="group" aria-label="Período" className="flex flex-wrap gap-1">
          {RANGES.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)}
              className={`h-9 rounded-full px-3 text-[13px] font-medium ${range === k ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-ink hover:bg-line'}`}>{label}</button>
          ))}
        </div>
        <MetaRefresh onRefreshed={() => setTick((n) => n + 1)} />
      </div>

      {data.error ? <LoadError error={data.error} retry={data.reload} />
        : !m || !t ? <Loading />
        : (
          <>
            {!m.pipeline || !m.stagesFound.scheduled ? (
              <Alert tone="warning">
                Não achamos as etapas “Visita agendada” e “Visita realizada”. Escolha “Escola” em Configurações › Empresa › Tipo de negócio para criar o funil “Matrículas”, ou dê esses nomes às etapas do seu funil.
              </Alert>
            ) : null}
            <section aria-label="Resumo da escola" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card label="Leads novos" value={int(t.leads)} icon={<Users size={16} />} foot={`${int(t.adLeads)} vieram de anúncio · custo por lead ${brl(div(t.spendCents, t.adLeads))}`} />
              <Card label="Visitas agendadas" value={int(t.scheduled)} icon={<CalendarClock size={16} />} foot={`${pct(div(t.scheduled, t.leads))} dos leads`} />
              <Card label="Visitas realizadas" value={int(t.visited)} icon={<School size={16} />} foot={`${pct(div(t.visited, t.scheduled))} das agendadas compareceram`} />
              <Card label="Matrículas" value={int(t.enrolled)} icon={<GraduationCap size={16} />} foot={`${pct(div(t.enrolled, t.visited))} de quem visitou · ${int(t.lost)} perdidos`} />
              <Card label="Em negociação" value={int(t.negotiating)} icon={<FileSignature size={16} />} foot="Chegaram em “Matrícula em negociação”" />
              <Card label="Investimento em anúncios" value={brl(t.spendCents)} icon={<Megaphone size={16} />} foot={`Custo por visita ${brl(div(t.spendCents, t.visited))}`} />
              <Card label="Custo por matrícula" value={brl(div(t.spendCents, t.enrolled))} icon={<Target size={16} />} foot="Investimento ÷ matrículas" />
              <Card label="Valor das matrículas" value={brl(t.enrolledValueCents)} icon={<Wallet size={16} />} foot="Soma do valor dos negócios matriculados" />
            </section>

            <section aria-label="Do lead à matrícula" className="rounded-[12px] border border-line bg-surface p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><CalendarCheck size={16} aria-hidden />Do lead à matrícula</h3>
              <ol className="flex flex-col gap-2">
                {([['Leads novos', t.leads], ['Visita agendada', t.scheduled], ['Visita realizada', t.visited], ['Em negociação', t.negotiating], ['Matriculado', t.enrolled]] as const).map(([label, n], i, all) => {
                  const top = Math.max(all[0]?.[1] ?? 0, 1);
                  return (
                    <li key={label} className="grid grid-cols-[130px_1fr_auto] items-center gap-2 text-[13px]">
                      <span className="text-muted">{label}</span>
                      <span className="h-6 rounded-[4px] bg-surface-2"><span className="block h-6 rounded-[4px] bg-primary/80" style={{ width: `${Math.max(n > 0 ? 4 : 0, Math.round(Math.sqrt(n / top) * 100))}%` }} /></span>
                      <span className="whitespace-nowrap tabular-nums"><b>{int(n)}</b>{i ? <span className="ml-1.5 text-[12px] text-muted">{pct(div(n, all[i - 1]?.[1] ?? 0))}</span> : null}</span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-[12px] text-muted">Lead novo é quem chegou por anúncio ou formulário, ou ganhou um negócio. Conversa comum de WhatsApp (suporte, administrativo) não conta: se for um interessado, crie o negócio dele. Conta os negócios que chegaram a cada etapa no período (pulou etapa, conta também). Mova os cards no funil “{m.pipeline?.name ?? 'Matrículas'}” para os números ficarem certos.</p>
            </section>

            <Panel title="Leads por campanha e anúncio" description="Origem do lead: o anúncio de WhatsApp que ele clicou ou o anúncio do primeiro contato (UTM)." actions={
              <div role="group" aria-label="Agrupar por" className="flex rounded-[8px] bg-surface-2 p-1">
                {(['campaign', 'ad'] as const).map((g) => (
                  <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}
                    className={`h-8 rounded-[6px] px-3 text-[13px] font-medium ${group === g ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{g === 'campaign' ? 'Campanhas' : 'Anúncios'}</button>
                ))}
              </div>
            }>
              {!rows.length ? (
                <Empty title="Nenhum anúncio no período">Conecte a conta de anúncios da Meta em KPIs › Investimento em anúncios. Leads de anúncios de WhatsApp aparecem aqui sozinhos.</Empty>
              ) : (
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela de leads por anúncio">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-[12px] text-muted">
                        <th className="py-2 pr-3 font-medium">{group === 'campaign' ? 'Campanha' : 'Anúncio'}</th>
                        {['Investimento', 'Leads', 'Custo por lead', 'Visitas agendadas', 'Visitas realizadas', 'Matrículas', 'Custo por matrícula'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-2 text-right font-medium">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((a) => (
                        <tr key={a.adId} className="border-b border-line/60">
                          <td className="max-w-[280px] py-2 pr-3">
                            <p className="font-medium">{a.adName}</p>
                            {group === 'ad' ? <p className="truncate text-[12px] text-muted">{[a.campaignName, a.adsetName].filter(Boolean).join(' · ')}</p> : null}
                          </td>
                          {[brl(a.spendCents), int(a.leads), brl(div(a.spendCents, a.leads)), int(a.scheduled), int(a.visited), int(a.won), brl(div(a.spendCents, a.won))].map((v, i) => (
                            <td key={i} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{v}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            {m.grades?.length ? (
              <Panel title="Por série de interesse" description="Leads (negócios abertos no período), visitas realizadas e matrículas de cada série.">
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela por série">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-[12px] text-muted">
                        {['Série', 'Leads', 'Visitas realizadas', 'Matrículas', 'Conversão'].map((h, i) => <th key={h} className={`px-2 py-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {m.grades.map((g) => (
                        <tr key={g.grade} className="border-b border-line/60">
                          <td className="px-2 py-2 font-medium">{g.grade}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{int(g.leads)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{int(g.visited)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{int(g.enrolled)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{pct(div(g.enrolled, g.leads))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            ) : null}

            {m.sources?.length ? (
              <Panel title="De onde vieram os leads">
                <ul className="flex flex-wrap gap-2">
                  {m.sources.map((s) => <li key={s.source} className="rounded-full bg-surface-2 px-3 py-1 text-[13px]"><b>{int(s.count)}</b> {s.source}</li>)}
                </ul>
                <p className="mt-3 text-[12px] text-muted">Quer ver o caminho completo do anúncio? Abra a aba <Link href="/inicio?visao=funil" className="text-accent hover:underline">Campanhas e anúncios</Link>.</p>
              </Panel>
            ) : null}
          </>
        )}
    </div>
  );
}
