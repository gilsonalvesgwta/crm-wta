'use client';
import { useMemo, useState, type FormEvent } from 'react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useSession } from '@/components/shell/session';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { LoadError, Loading } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';
import { SUB_STATUS, dateBR, limitText } from '@/lib/plans';

type Niche = 'consorcio' | 'infoproduto' | 'imobiliaria' | 'escola' | 'outro';
type Tenant = { id: string; name: string; slug: string; status: string; timezone: string; locale: string; niche: Niche; setup?: { pipelineCreated: boolean; fieldsCreated: number } };

const NICHES: { value: Niche; title: string; desc: string }[] = [
  { value: 'consorcio', title: 'Consórcio e vendas consultivas', desc: 'Painel do funil de negócios: em negociação, ganhos, reuniões e indicadores comerciais.' },
  { value: 'infoproduto', title: 'Infoproduto', desc: 'Painel de vendas da Greenn: faturamento líquido, ticket médio, order bump, upsell, reembolso, pagamentos e ROAS.' },
  { value: 'imobiliaria', title: 'Imobiliária', desc: 'Leads de anúncios pelo WhatsApp: leads por campanha e anúncio, visitas, propostas, vendas, locações e VGV. Cria o funil “Imobiliária” e os campos do imóvel.' },
  { value: 'escola', title: 'Escola particular', desc: 'Captação de matrículas: leads por anúncio e formulário, visitas agendadas e realizadas, matrículas e conversão por série. Cria o funil “Matrículas” e os campos do aluno (série, turno, melhor dia para visita…). Esconde o que escola não usa (Organizações, Webinários, Pós-venda).' },
  { value: 'outro', title: 'Outro tipo de negócio', desc: 'Painel comercial padrão. Você pode trocar quando quiser.' },
];

export default function CompanyPage() {
  const { reload: reloadSession } = useSession();
  const { data, error, loading, reload, setData } = useLoad(() => api<Tenant>('GET', '/api/v1/tenant'));
  const zones = useMemo(() => Intl.supportedValuesOf('timeZone'), []);
  const [form, setForm] = useState<{ name: string; timezone: string; locale: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);

  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} retry={reload} />;
  const v = form ?? { name: data!.name, timezone: data!.timezone, locale: data!.locale };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    setSaved(false);
    try {
      const t = await api<Tenant>('PATCH', '/api/v1/tenant', v);
      setData(t);
      setForm(null);
      setSaved(true);
      void reloadSession();
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2 : new ApiError(0, 'error', 'Não foi possível salvar.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
    <Panel title="Dados da empresa" description={`Identificador: ${data!.slug}`}>
      <form onSubmit={submit} noValidate className="flex max-w-lg flex-col gap-4">
        {saved ? <Alert tone="success">Alterações salvas.</Alert> : null}
        {err && err.errors.length === 0 ? <Alert tone="error">{err.title}</Alert> : null}
        <Field label="Nome" value={v.name} onChange={(e) => setForm({ ...v, name: e.target.value })} error={err?.fieldError('name')} />
        <Select label="Fuso horário" value={v.timezone} onChange={(e) => setForm({ ...v, timezone: e.target.value })} error={err?.fieldError('timezone')}>
          {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
        </Select>
        <p className="-mt-2 text-[13px] text-muted">Usado em agendamentos, lembretes e relatórios da empresa.</p>
        <Select label="Idioma" value={v.locale} onChange={(e) => setForm({ ...v, locale: e.target.value })}>
          <option value="pt-BR">Português (Brasil)</option>
          <option value="en-US">Inglês</option>
          <option value="es">Espanhol</option>
        </Select>
        <Button type="submit" loading={saving} disabled={!form} className="self-start">Salvar</Button>
      </form>
    </Panel>
    <NichePanel current={data!.niche} onSaved={(t) => { setData(t); void reloadSession(); }} />
    <PlanPanel />
    <ResetPanel company={data!.name} />
    </div>
  );
}

type Subscription = {
  plan: string | null; status: string | null; currentPeriodEnd: string | null;
  limits: { key: string; label: string; value: unknown; used: number | null }[] | null;
};

/** Plano contratado, vigência e uso dos limites. Só leitura: quem muda é a plataforma ou a Greenn. */
function PlanPanel() {
  const { data, error, reload } = useLoad(() => api<Subscription>('GET', '/api/v1/subscription'));
  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return null;
  const st = data.status ? SUB_STATUS[data.status] : null;
  return (
    <Panel title="Plano" description="Para mudar de plano, fale com o suporte da WTA.">
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
        <div><dt className="text-[13px] text-muted">Plano</dt><dd className="font-medium">{data.plan ?? 'Sem plano (sem limites)'}</dd></div>
        <div><dt className="text-[13px] text-muted">Situação</dt><dd>{st ? <Badge tone={st.tone}>{st.label}</Badge> : '—'}</dd></div>
        <div><dt className="text-[13px] text-muted">Vigência até</dt><dd className="font-medium">{data.currentPeriodEnd ? dateBR(data.currentPeriodEnd) : 'Sem data de término'}</dd></div>
      </dl>
      {data.limits ? (
        <table className="mt-5 w-full text-left text-sm">
          <thead><tr className="border-b border-line text-[13px] text-muted"><th className="py-2 font-medium">Recurso</th><th className="py-2 font-medium">Limite</th><th className="py-2 font-medium">Em uso</th></tr></thead>
          <tbody>
            {data.limits.map((l) => (
              <tr key={l.key} className="border-b border-line last:border-0">
                <td className="py-2">{l.label}</td>
                <td className="py-2">{limitText(l.value)}</td>
                <td className="py-2">{l.used ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Panel>
  );
}

/** Tipo de negócio: adapta o painel inicial. Trocar não apaga nada. */
function NichePanel({ current, onSaved }: { current: Niche; onSaved: (t: Tenant) => void }) {
  const [busy, setBusy] = useState<Niche | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  async function pick(n: Niche) {
    if (n === current) return;
    setBusy(n);
    setErr(null);
    setDone(null);
    try {
      const t = await api<Tenant>('PATCH', '/api/v1/tenant', { niche: n });
      if (t.setup) {
        const parts = [t.setup.pipelineCreated ? (n === 'escola' ? 'o funil “Matrículas” (Novo lead › Em atendimento › Visita agendada › Visita realizada › Matrícula em negociação › Matriculado)' : 'o funil “Imobiliária” (Novo lead › Em atendimento › Visita agendada › Visita feita › Proposta › Fechado)') : null,
          t.setup.fieldsCreated ? (n === 'escola' ? `${t.setup.fieldsCreated} campo(s) do aluno no negócio (nome do aluno, série, turno, melhor dia e data da visita, escola atual, ano letivo)` : `${t.setup.fieldsCreated} campo(s) do imóvel no negócio (compra ou locação, tipo, bairro, faixa de valor, código)`) : null].filter(Boolean);
        setDone(parts.length ? `Pronto! Criamos ${parts.join(' e ')}.` : 'Pronto! O funil e os campos já existiam e ficaram como estavam.');
      }
      onSaved(t);
    }
    catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível salvar.'); }
    finally { setBusy(null); }
  }
  return (
    <Panel title="Tipo de negócio" description="O painel inicial se adapta ao seu nicho. Trocar não apaga nenhum dado: muda o painel inicial e deixa à vista só os campos do nicho (os de outro nicho ficam arquivados, com os valores guardados).">
      {err ? <Alert tone="error">{err}</Alert> : null}
      {done ? <Alert tone="success">{done}</Alert> : null}
      <div role="radiogroup" aria-label="Tipo de negócio" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {NICHES.map((n) => (
          <button key={n.value} type="button" role="radio" aria-checked={current === n.value} disabled={!!busy} onClick={() => void pick(n.value)}
            className={`flex flex-col gap-1 rounded-[12px] border p-4 text-left transition-colors ${current === n.value ? 'border-primary bg-accent-soft' : 'border-line hover:bg-surface-2'}`}>
            <span className="text-sm font-semibold">{n.title}{busy === n.value ? '…' : ''}</span>
            <span className="text-[13px] text-muted">{n.desc}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
}

type ResetCounts = { contacts: number; deals: number; leads: number; organizations: number; conversations: number; formResponses: number };

/** Apaga de vez os dados de teste (contatos, negócios, leads, conversas). As configurações ficam. */
function ResetPanel({ company }: { company: string }) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<ResetCounts | null>(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

  const [loading, setLoading] = useState(false);
  async function start() {
    setErr(null); setDone(null); setConfirm(''); setLoading(true);
    try { setCounts(await api<ResetCounts>('GET', '/api/v1/tenant/reset-data')); setOpen(true); }
    catch (e) {
      setErr(e instanceof ApiError
        ? (e.status === 404 ? 'O servidor ainda está na versão anterior. Atualize o serviço crmwta_api no Portainer e tente de novo.' : e.title)
        : 'Não foi possível falar com o servidor. Tente de novo.');
    } finally { setLoading(false); }
  }
  async function run() {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ deleted: { contacts: number; deals: number; leads: number } }>('POST', '/api/v1/tenant/reset-data', { confirm });
      setDone(`Pronto! Apagamos ${r.deleted.contacts} contato(s), ${r.deleted.deals} negócio(s) e ${r.deleted.leads} lead(s). As configurações continuam iguais.`);
      setOpen(false);
    } catch (e) { setErr(e instanceof ApiError ? (e.fieldError('confirm') ?? e.title) : 'Não foi possível apagar.'); }
    finally { setBusy(false); }
  }
  const items = counts ? ([
    [counts.contacts, 'contato(s)'], [counts.deals, 'negócio(s)'], [counts.leads, 'lead(s)'], [counts.organizations, 'organização(ões)'],
    [counts.conversations, 'conversa(s) com as mensagens'], [counts.formResponses, 'resposta(s) de formulário'],
  ] as const) : [];

  return (
    <Panel title="Zerar dados de teste" description="Para começar do zero depois dos testes. Apaga de vez contatos, negócios, leads, conversas e respostas de formulário, com as anotações e tarefas deles.">
      {done ? <Alert tone="success">{done}</Alert> : null}
      {err ? <Alert tone="error">{err}</Alert> : null}
      <p className="text-[13px] text-muted">Continuam como estão: funis, campos, etiquetas, formulários, canais de WhatsApp e Instagram, automações, campanhas, usuários, integração com a Meta e vendas da Greenn.</p>
      {!open ? <Button type="button" variant="danger" className="self-start" loading={loading} onClick={() => void start()}>Zerar dados de teste</Button> : (
        <div className="flex max-w-lg flex-col gap-3 rounded-[12px] border border-line bg-bad-soft p-4">
          <p className="text-sm font-semibold">Isto não pode ser desfeito. Vamos apagar:</p>
          <ul className="list-disc pl-5 text-sm">{items.map(([n, label]) => <li key={label}><b>{n}</b> {label}</li>)}</ul>
          <Field label={`Para confirmar, digite o nome da empresa: ${company}`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" className="!bg-bad !text-white" loading={busy} disabled={norm(confirm) !== norm(company)} onClick={() => void run()}>Apagar tudo de vez</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
