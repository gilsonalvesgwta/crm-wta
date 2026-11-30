'use client';
// Buscar uma vez, bem devagar, o nome do WhatsApp dos contatos que estão sem
// nome (salvos com o número, "sem nome"...). Cada contato é consultado uma vez.
import { useEffect, useState } from 'react';
import { Pause, Play, UserSearch } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { fmtDateTime } from '@/lib/crm';
import { useSession } from '@/components/shell/session';
import { PageHeader } from '@/components/ui/misc';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { LoadError, Loading } from '@/components/ui/states';

type Job = {
  id: string; status: 'running' | 'paused' | 'done'; total: number; checked: number; updated: number; intervalS: number;
  nextAt: string; lastError: string | null; createdAt: string; finishedAt: string | null; accountName: string; startedBy: string | null;
};
type State = { job: Job | null; eligible: number; accounts: { id: string; name: string; status: string }[] };

const STATUS: Record<Job['status'], { label: string; tone: 'ok' | 'warn' | 'neutral' }> = {
  running: { label: 'Em andamento', tone: 'ok' }, paused: { label: 'Pausada', tone: 'warn' }, done: { label: 'Concluída', tone: 'neutral' },
};

export default function WhatsappNamesPage() {
  const { can } = useSession();
  const [s, setS] = useState<State | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [accountId, setAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    try {
      const r = await api<State>('GET', '/api/v1/whatsapp-names');
      setS(r);
      setAccountId((a) => a || r.accounts.find((x) => x.status === 'connected')?.id || '');
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'error', 'Não foi possível carregar.'));
    }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (s?.job?.status !== 'running') return;
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [s?.job?.status]);

  async function act(path: string, body?: unknown) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ job: Job; eligible: number }>('POST', `/api/v1/whatsapp-names${path}`, body);
      setS((x) => (x ? { ...x, ...r } : x));
    } catch (e) {
      setMsg(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível concluir.');
    } finally {
      setBusy(false);
    }
  }

  if (!can('contacts:edit')) return <div className="mx-auto max-w-3xl"><LoadError error={new ApiError(403, 'forbidden', '')} /></div>;
  if (err) return <LoadError error={err} retry={load} />;
  if (!s) return <Loading />;
  const j = s.job;
  const pct = j?.total ? Math.min(100, Math.round((j.checked / j.total) * 100)) : 0;
  const left = j ? Math.max(0, j.total - j.checked) : s.eligible;
  const hours = (n: number, every: number) => {
    const min = Math.ceil((n * every) / 60);
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <PageHeader back={{ href: '/contatos', label: 'Contatos' }} title="Buscar nomes no WhatsApp"
        subtitle="Completa uma única vez os contatos que estão sem nome (salvos com o número, “sem nome”, “Cliente”...) com o nome que a pessoa usa no WhatsApp." />
      {msg ? <Alert tone="error">{msg}</Alert> : null}
      {!j ? (
        <Panel title="Antes de começar">
          <div className="flex flex-col gap-4">
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              <li><strong>{s.eligible.toLocaleString('pt-BR')}</strong> contato(s) com telefone estão sem nome.</li>
              <li>Bem devagar para proteger o número: <strong>um contato a cada 20 segundos</strong> (cerca de {hours(s.eligible, 20)} no total). Pode fechar a tela: continua sozinho.</li>
              <li>Cada contato é consultado <strong>uma vez só</strong>. Quem já tem nome não é mexido.</li>
              <li>Depois disso, o nome só é buscado de novo quando a pessoa começa uma conversa nova e ainda estiver sem nome.</li>
              <li>Se a pessoa não tem nome no WhatsApp, o contato continua como está.</li>
            </ul>
            {s.accounts.length ? (
              <Select label="WhatsApp usado na busca" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="max-w-sm">
                {s.accounts.map((a) => <option key={a.id} value={a.id} disabled={a.status !== 'connected'}>{a.name}{a.status !== 'connected' ? ' (desconectado)' : ''}</option>)}
              </Select>
            ) : <Alert tone="info">Conecte um WhatsApp por QR code em Configurações › Canais para usar a busca.</Alert>}
            <div className="flex justify-end">
              <Button loading={busy} disabled={!accountId || !s.eligible} onClick={() => void act('', { accountId })}><UserSearch size={16} aria-hidden />Começar a busca</Button>
            </div>
          </div>
        </Panel>
      ) : (
        <Panel title="Busca de nomes" actions={<Badge tone={STATUS[j.status].tone}>{STATUS[j.status].label}</Badge>}
          description={`Pelo WhatsApp ${j.accountName} · começou em ${fmtDateTime.format(new Date(j.createdAt))}${j.startedBy ? ` por ${j.startedBy}` : ''}`}>
          <div className="flex flex-col gap-4">
            <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Andamento da busca" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            <dl className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-[8px] border border-line p-3"><dt className="text-[12px] text-muted">Consultados</dt><dd className="text-xl font-semibold tabular-nums">{j.checked.toLocaleString('pt-BR')} / {j.total.toLocaleString('pt-BR')}</dd></div>
              <div className="rounded-[8px] border border-line p-3"><dt className="text-[12px] text-muted">Nomes completados</dt><dd className="text-xl font-semibold tabular-nums text-ok">{j.updated.toLocaleString('pt-BR')}</dd></div>
              <div className="rounded-[8px] border border-line p-3"><dt className="text-[12px] text-muted">Falta</dt><dd className="text-xl font-semibold tabular-nums">{j.status === 'done' ? '—' : hours(left, j.intervalS)}</dd></div>
            </dl>
            {j.lastError ? <Alert tone="warning">{j.lastError}</Alert> : null}
            {j.status === 'done' ? <p className="text-sm">Concluída em {j.finishedAt ? fmtDateTime.format(new Date(j.finishedAt)) : ''}. Daqui para frente, o nome é buscado quando a pessoa começa uma conversa nova.</p> : null}
            {j.status !== 'done' ? (
              <div className="flex justify-end gap-2">
                {j.status === 'running'
                  ? <Button variant="secondary" loading={busy} onClick={() => void act('/pause')}><Pause size={16} aria-hidden />Pausar</Button>
                  : <Button loading={busy} onClick={() => void act('/resume')}><Play size={16} aria-hidden />Continuar</Button>}
              </div>
            ) : null}
          </div>
        </Panel>
      )}
    </div>
  );
}
