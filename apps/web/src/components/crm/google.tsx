'use client';
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Confirm } from '@/components/ui/confirm';
import { LoadError, Loading } from '@/components/ui/states';

type Conn = {
  id: string; email: string; status: 'connected' | 'error'; lastError: string | null;
  calendarEnabled: boolean; calendarId: string | null; calendarName: string | null; calendarSyncedAt: string | null;
  contactsEnabled: boolean; contactsSyncedAt: string | null; contactsBackfilled: boolean; contactsLinked: number | null; ownerName: string | null;
};
type Status = { configured: boolean; redirectUri: string; calendar: Conn | null; contacts: (Conn & { pending: number }) | null; canManageContacts: boolean };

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

function NotConfigured({ redirectUri }: { redirectUri: string }) {
  return (
    <Alert tone="info">
      A integração com o Google ainda não foi ligada no servidor. Quem administra a instalação cria a credencial no Google Cloud
      (endereço de retorno <span className="break-all font-mono">{redirectUri}</span>) e coloca GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET na stack.
    </Alert>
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
          {st.error ? <LoadError error={st.error} retry={st.reload} /> : !st.data ? <Loading /> : !st.data.configured ? <NotConfigured redirectUri={st.data.redirectUri} /> : !c ? (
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
          {st.error ? <LoadError error={st.error} retry={st.reload} /> : !st.data ? <Loading /> : !st.data.configured ? <NotConfigured redirectUri={st.data.redirectUri} /> : !c ? (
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
