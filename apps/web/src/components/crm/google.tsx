'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Field } from '@/components/ui/field';
import { Confirm } from '@/components/ui/confirm';
import { LoadError, Loading } from '@/components/ui/states';

type Conn = {
  id: string; email: string; status: 'connected' | 'error'; lastError: string | null;
  calendarEnabled: boolean; calendarId: string | null; calendarName: string | null; calendarSyncedAt: string | null;
  contactsEnabled: boolean; contactsSyncedAt: string | null; contactsBackfilled: boolean; contactsLinked: number | null; ownerName: string | null;
};
type Status = { configured: boolean; credential: { clientId: string; updatedAt: string } | null; redirectUri: string; calendar: Conn | null; contacts: (Conn & { pending: number }) | null; canManageContacts: boolean };

/** Mensagem da volta do login do Google (?google=ok|erro&msg=…). */
function useReturn(): { tone: 'success' | 'error'; text: string } | null {
  const [r, setR] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const g = p.get('google');
    if (!g) return;
    setR(g === 'ok' ? { tone: 'success', text: 'Conta Google conectada.' } : { tone: 'error', text: p.get('msg') || 'Não foi possível conectar.' });
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, []);
  return r;
}

async function connect(purpose: 'calendar' | 'contacts', setErr: (s: string) => void) {
  try {
    const r = await api<{ url: string }>('POST', '/api/v1/google/connect', { purpose });
    window.location.href = r.url;
  } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível abrir o Google.'); }
}

function NotConfigured() {
  return (
    <Alert tone="info">
      A empresa ainda não cadastrou a credencial do Google. Quem administra as integrações cadastra em Configurações › API e n8n › Google.
    </Alert>
  );
}

/** Configurações › Integrações › Google: credencial do projeto no Google Cloud da empresa (só desta empresa). */
export function GoogleCredentialPanel() {
  const st = useLoad(() => api<Status>('GET', '/api/v1/google'));
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const cred = st.data?.credential ?? null;
  useEffect(() => { if (cred) setClientId(cred.clientId); }, [cred?.clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      st.setData(await api<Status>('PUT', '/api/v1/google/credential', { clientId: clientId.trim(), clientSecret: secret.trim() || null }));
      setSecret('');
      setOk('Credencial salva. Agora cada pessoa conecta a agenda em Conta e segurança, e os contatos são ligados aqui embaixo.');
    } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }

  return (
    <section id="google-credencial">
      <Panel title="Google (credencial da empresa)" description="Para usar o Google Agenda e o Google Contatos, a empresa cadastra a credencial do próprio projeto no Google Cloud. Ela vale só para esta empresa; a chave secreta fica guardada cifrada e não aparece de novo.">
        {st.error ? <LoadError error={st.error} retry={st.reload} /> : !st.data ? <Loading /> : (
          <form onSubmit={save} className="flex flex-col gap-3">
            {err ? <Alert tone="error">{err.title} {err.errors.map((x) => x.message).join(' ')}</Alert> : null}
            {ok ? <Alert tone="success">{ok}</Alert> : null}
            <div className="flex flex-col gap-1 text-[13px]">
              <span className="font-medium">Endereço de retorno (URI de redirecionamento) para colar no Google Cloud</span>
              <span className="break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 font-mono text-[12px]">{st.data.redirectUri}</span>
            </div>
            <Field label="ID do cliente" value={clientId} onChange={(e) => setClientId(e.target.value)} spellCheck={false} autoComplete="off"
              placeholder="123456789-abc.apps.googleusercontent.com" error={err?.fieldError('clientId')} />
            {/* Campo de texto (não de senha): o navegador não preenche aqui a senha salva do CRM. */}
            <Field label="Chave secreta do cliente" type="text" autoComplete="off" spellCheck={false} name="google-client-secret" data-1p-ignore data-lpignore="true"
              value={secret} onChange={(e) => setSecret(e.target.value)} error={err?.fieldError('clientSecret')}
              placeholder={cred ? 'Guardada (deixe em branco para manter)' : 'GOCSPX-...'} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" loading={busy}>{cred ? 'Salvar credencial' : 'Cadastrar credencial'}</Button>
              {cred ? <Button type="button" variant="danger" onClick={() => setOff(true)}>Remover</Button> : null}
              {cred ? <span className="text-[12px] text-muted">Cadastrada em {dateTime.format(new Date(cred.updatedAt))}</span> : null}
            </div>
          </form>
        )}
      </Panel>
      <Confirm open={off} title="Remover a credencial do Google?" confirmLabel="Remover" onCancel={() => setOff(false)}
        onConfirm={() => { setOff(false); void api<Status>('DELETE', '/api/v1/google/credential').then((x) => st.setData(x)); }}>
        As agendas e os contatos ligados ao Google param de sincronizar até cadastrar outra credencial.
      </Confirm>
    </section>
  );
}

/** Minha conta › Google Agenda: compromissos do CRM no Google e eventos do Google no CRM. */
export function GoogleCalendarPanel() {
  const st = useLoad(() => api<Status>('GET', '/api/v1/google'));
  const back = useReturn();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const c = st.data?.calendar ?? null;
  const cals = useLoad(() => (c ? api<{ items: { id: string; name: string; primary: boolean }[] }>('GET', '/api/v1/google/calendars').then((r) => r.items) : Promise.resolve([])), [c?.id]);

  async function run(key: string, fn: () => Promise<Status>) {
    setBusy(key);
    setErr(null);
    try { st.setData(await fn()); } catch (e) { setErr(e instanceof ApiError ? `${e.title} ${e.errors.map((x) => x.message).join(' ')}` : 'Não foi possível.'); } finally { setBusy(null); }
  }

  return (
    <section id="google">
      <Panel title="Google Agenda" description="Os seus compromissos do CRM (reuniões, ligações e visitas) vão para a agenda do Google escolhida, e os eventos dessa agenda entram na sua Agenda do CRM, ocupando o horário (a Agenda do CRM nos formulários não oferece horário ocupado). Eventos do Google não contam nos KPIs.">
        <div className="flex flex-col gap-3">
          {back ? <Alert tone={back.tone}>{back.text}</Alert> : null}
          {err ? <Alert tone="error">{err}</Alert> : null}
          {st.error ? <LoadError error={st.error} retry={st.reload} /> : !st.data ? <Loading /> : !st.data.configured ? <NotConfigured /> : !c ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">Nenhuma conta Google conectada.</p>
              <Button type="button" className="self-start" onClick={() => void connect('calendar', setErr)}>Conectar Google Agenda</Button>
              <p className="text-[12px] text-muted">Se aparecer &quot;O Google não verificou este app&quot;, clique em Avançado › Acessar CRM WTA.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Conta: <b>{c.email}</b></span>
                {c.status === 'error' ? <Badge tone="bad">Com erro</Badge> : c.calendarEnabled ? <Badge tone="ok">Sincronizando</Badge> : <Badge>Pausada</Badge>}
                {c.calendarSyncedAt ? <span className="text-[12px] text-muted">Última leitura: {dateTime.format(new Date(c.calendarSyncedAt))}</span> : null}
              </div>
              {c.lastError ? <Alert tone="warning">{c.lastError}</Alert> : null}
              {cals.error ? <LoadError error={cals.error} retry={cals.reload} /> : (
                <Select label="Agenda do Google" value={c.calendarId ?? 'primary'}
                  onChange={(e) => { const it = (cals.data ?? []).find((x) => x.id === e.target.value); void run('cal', () => api('PUT', '/api/v1/google/calendar', { calendarId: e.target.value, calendarName: it?.name ?? null, enabled: true })); }}
>
                  {!(cals.data ?? []).some((x) => x.id === c.calendarId) ? <option value={c.calendarId ?? 'primary'}>{c.calendarName ?? 'Agenda principal'}</option> : null}
                  {(cals.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}{x.primary ? ' (principal)' : ''}</option>)}
                </Select>
              )}
              <p className="text-[12px] text-muted">Trocar de agenda tira do CRM os eventos que vieram da agenda anterior.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" loading={busy === 'sync'} onClick={() => void run('sync', () => api('POST', '/api/v1/google/sync', { purpose: 'calendar' }))}>
                  <RefreshCw size={16} aria-hidden />Sincronizar agora
                </Button>
                {c.calendarEnabled
                  ? <Button type="button" variant="secondary" loading={busy === 'pause'} onClick={() => void run('pause', () => api('PUT', '/api/v1/google/calendar', { enabled: false }))}>Pausar</Button>
                  : <Button type="button" loading={busy === 'pause'} onClick={() => void run('pause', () => api('PUT', '/api/v1/google/calendar', { enabled: true }))}>Retomar</Button>}
                <Button type="button" variant="secondary" onClick={() => void connect('calendar', setErr)}>Trocar de conta</Button>
                <Button type="button" variant="danger" onClick={() => setOff(true)}>Desconectar</Button>
              </div>
              <p className="text-[12px] text-muted">A sincronização roda sozinha a cada minuto. Mudar o horário de um compromisso do CRM no Google também muda no CRM.</p>
            </div>
          )}
        </div>
      </Panel>
      <Confirm open={off} title="Desconectar o Google Agenda?" confirmLabel="Desconectar" onCancel={() => setOff(false)}
        onConfirm={() => { setOff(false); void run('off', () => api('DELETE', '/api/v1/google?purpose=calendar')); }}>
        Os eventos que vieram do Google deixam de ocupar a sua agenda no CRM. O que já foi para o Google continua lá.
      </Confirm>
    </section>
  );
}

/** Configurações › Integrações › Google Contatos: os contatos do CRM no Google (e no celular). */
export function GoogleContactsPanel() {
  const st = useLoad(() => api<Status>('GET', '/api/v1/google'));
  const back = useReturn();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const c = st.data?.contacts ?? null;

  async function run(key: string, fn: () => Promise<Status>) {
    setBusy(key);
    setErr(null);
    try { st.setData(await fn()); } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível.'); } finally { setBusy(null); }
  }

  return (
    <section id="google">
      <Panel title="Google Contatos" description="Cada contato do CRM com telefone vai para os contatos da conta Google escolhida (e aparece com nome no celular e no WhatsApp). Mudanças de nome, telefone e e-mail no CRM são atualizadas. Na primeira vez, quem já está no Google é só ligado, sem duplicar. Contatos apagados no CRM continuam no Google.">
        <div className="flex flex-col gap-3">
          {back ? <Alert tone={back.tone}>{back.text}</Alert> : null}
          {err ? <Alert tone="error">{err}</Alert> : null}
          {st.error ? <LoadError error={st.error} retry={st.reload} /> : !st.data ? <Loading /> : !st.data.configured ? <NotConfigured /> : !c ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">Nenhuma conta Google recebendo os contatos.</p>
              {st.data.canManageContacts ? <Button type="button" className="self-start" onClick={() => void connect('contacts', setErr)}>Conectar Google Contatos</Button> : null}
              <p className="text-[12px] text-muted">Entre com a conta Google do celular que deve receber os contatos.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Conta: <b>{c.email}</b>{c.ownerName ? ` (ligada por ${c.ownerName})` : ''}</span>
                {c.status === 'error' ? <Badge tone="bad">Com erro</Badge> : c.contactsEnabled ? <Badge tone="ok">Enviando</Badge> : <Badge>Pausada</Badge>}
              </div>
              <p className="text-[13px]">
                <b>{c.contactsLinked ?? 0}</b> contato(s) no Google{c.pending ? <> · <b>{c.pending}</b> na fila (vão aos poucos, uns 60 por minuto)</> : ' · todos enviados'}
                {c.contactsSyncedAt ? <span className="text-muted"> · último envio {dateTime.format(new Date(c.contactsSyncedAt))}</span> : null}
              </p>
              {c.lastError ? <Alert tone="warning">{c.lastError}</Alert> : null}
              {st.data.canManageContacts ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" loading={busy === 'sync'} onClick={() => void run('sync', () => api('POST', '/api/v1/google/sync', { purpose: 'contacts' }))}>
                    <RefreshCw size={16} aria-hidden />Enviar agora
                  </Button>
                  {c.contactsEnabled
                    ? <Button type="button" variant="secondary" loading={busy === 'pause'} onClick={() => void run('pause', () => api('PUT', '/api/v1/google/contacts', { enabled: false }))}>Pausar</Button>
                    : <Button type="button" loading={busy === 'pause'} onClick={() => void run('pause', () => api('PUT', '/api/v1/google/contacts', { enabled: true }))}>Retomar</Button>}
                  <Button type="button" variant="secondary" onClick={() => void connect('contacts', setErr)}>Trocar de conta</Button>
                  <Button type="button" variant="danger" onClick={() => setOff(true)}>Desconectar</Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </Panel>
      <Confirm open={off} title="Desconectar o Google Contatos?" confirmLabel="Desconectar" onCancel={() => setOff(false)}
        onConfirm={() => { setOff(false); void run('off', () => api('DELETE', '/api/v1/google?purpose=contacts')); }}>
        Os contatos novos deixam de ir para o Google. Os que já estão lá continuam.
      </Confirm>
    </section>
  );
}
