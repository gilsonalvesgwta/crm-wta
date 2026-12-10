'use client';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import type { FormDelivery, FormIntegrations as Integ, FormWebhook, QualForm } from '@/lib/forms';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { LoadError, Loading } from '@/components/ui/states';

/* eslint-disable @typescript-eslint/no-explicit-any */

const PRESETS: [string, string][] = [
  ['n8n', 'https://n8n.seudominio.com.br/webhook/...'],
  ['Make', 'https://hook.us1.make.com/...'],
  ['Zapier', 'https://hooks.zapier.com/hooks/catch/...'],
  ['Outro', 'https://...'],
];

const newId = () => `w_${Math.random().toString(36).slice(2, 10)}`;

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-[8px] border border-line p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {description ? <p className="text-[13px] text-muted">{description}</p> : null}
      {children}
    </fieldset>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

function Json({ value }: { value: unknown }) {
  return <pre tabIndex={0} className="max-h-[360px] overflow-auto rounded-[8px] bg-surface-2 p-3 font-mono text-[12px]">{JSON.stringify(value, null, 2)}</pre>;
}

type TestResult = { ok: boolean; status: number; ms: number; body: string; payload: unknown };

function WebhookCard({ w, i, events, formId, onChange, onRemove, err }: {
  w: FormWebhook; i: number; events: Record<string, string>; formId: string;
  onChange: (w: FormWebhook) => void; onRemove: () => void; err: ApiError | null;
}) {
  const [test, setTest] = useState<TestResult | null>(null);
  const [testErr, setTestErr] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const gid = useId();
  const set = (p: Partial<FormWebhook>) => onChange({ ...w, ...p });

  async function sendTest() {
    setTesting(true);
    setTest(null);
    setTestErr(null);
    try {
      setTest(await api<TestResult>('POST', `/api/v1/forms/${formId}/webhooks/test`, {
        url: w.url, webhookId: w.id, event: w.events[0] ?? 'lead.created',
        headers: w.headers.filter((h) => h.key).map((h) => ({ key: h.key, value: h.value || null })),
      }));
    } catch (x) {
      setTestErr(x instanceof ApiError ? `${x.title} ${x.errors.map((e) => e.message).join(' ')}` : 'Não foi possível enviar o teste.');
    } finally { setTesting(false); }
  }

  return (
    <section aria-label={`Webhook ${w.name || i + 1}`} className="flex flex-col gap-3 rounded-[10px] border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={w.active ? 'ok' : 'neutral'}>{w.active ? 'Ativo' : 'Pausado'}</Badge>
        <b className="flex-1 text-sm">{w.name || 'Webhook'}</b>
        <Check checked={w.active} onChange={(v) => set({ active: v })}>Ativo</Check>
        <Button type="button" variant="danger" aria-label={`Remover o webhook ${w.name}`} onClick={onRemove}><Trash2 size={16} aria-hidden /></Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Nome" value={w.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} error={err?.fieldError(`webhooks.${i}.name`)} />
        <Field label="URL do webhook" value={w.url} maxLength={2000} spellCheck={false} className="font-mono"
          onChange={(e) => set({ url: e.target.value.trim() })} placeholder="https://..." error={err?.fieldError(`webhooks.${i}.url`)} />
      </div>
      <div role="group" aria-labelledby={`${gid}-ev`} className="flex flex-col gap-1.5">
        <span id={`${gid}-ev`} className="text-[13px] font-medium">Enviar quando</span>
        <div className="grid gap-1.5 md:grid-cols-2">
          {Object.entries(events).map(([k, label]) => (
            <Check key={k} checked={w.events.includes(k)} onChange={(v) => set({ events: v ? [...w.events, k] : w.events.filter((x) => x !== k) })}>
              {label} <span className="font-mono text-[12px] text-muted">{k}</span>
            </Check>
          ))}
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-[13px] font-semibold">Cabeçalhos HTTP (autenticação){w.headers.length ? ` · ${w.headers.length}` : ''}</summary>
        <div className="mt-2 flex flex-col gap-2">
          {w.headers.map((h, j) => (
            <div key={j} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Field label="Nome do cabeçalho" value={h.key} placeholder="Authorization" spellCheck={false}
                onChange={(e) => set({ headers: w.headers.map((x, k) => (k === j ? { ...x, key: e.target.value.trim(), hasValue: false } : x)) })} />
              <Field label="Valor" type="text" autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={h.value ?? ''}
                placeholder={h.hasValue ? 'Guardado (deixe em branco para manter)' : 'Valor'}
                onChange={(e) => set({ headers: w.headers.map((x, k) => (k === j ? { ...x, value: e.target.value } : x)) })} />
              <Button type="button" variant="danger" aria-label={`Remover o cabeçalho ${h.key || j + 1}`}
                onClick={() => set({ headers: w.headers.filter((_, k) => k !== j) })}><Trash2 size={16} aria-hidden /></Button>
            </div>
          ))}
          {w.headers.length < 10 ? (
            <Button type="button" variant="secondary" className="self-start" onClick={() => set({ headers: [...w.headers, { key: '', value: '' }] })}>
              <Plus size={16} aria-hidden />Cabeçalho
            </Button>
          ) : null}
          <p className="text-[12px] text-muted">Os valores ficam guardados cifrados e não aparecem de novo na tela.</p>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" loading={testing} disabled={!/^https?:\/\//.test(w.url)} onClick={() => void sendTest()}>
          <Send size={16} aria-hidden />Enviar teste
        </Button>
        <span className="text-[12px] text-muted">Usa a última resposta real deste formulário (ou dados de exemplo).</span>
      </div>
      {testErr ? <Alert tone="error">{testErr}</Alert> : null}
      {test ? (
        <div className="flex flex-col gap-2">
          <Alert tone={test.ok ? 'success' : 'warning'}>
            {test.ok ? `Recebido! (HTTP ${test.status}, ${test.ms} ms)` : `Falhou: ${test.status ? `HTTP ${test.status}` : test.body}`}
            {test.ok && test.body ? <span className="mt-1 block font-mono text-[12px]">{test.body.slice(0, 200)}</span> : null}
          </Alert>
          <details><summary className="cursor-pointer text-[13px]">Ver dados enviados</summary><Json value={test.payload} /></details>
        </div>
      ) : null}
    </section>
  );
}

function statusBadge(d: FormDelivery) {
  if (d.status === 'success') return <Badge tone="ok">OK {d.lastCode ?? ''}</Badge>;
  if (d.status === 'failed') return <Badge tone="bad">Falhou</Badge>;
  return <Badge tone="warn">{d.attempts ? `Tentando (${d.attempts})` : 'Na fila'}</Badge>;
}

const FILTERS = [['', 'Todos'], ['pending', 'Na fila'], ['failed', 'Com falha'], ['success', 'Enviados']] as const;

function History({ formId }: { formId: string }) {
  const [status, setStatus] = useState<string>('');
  const list = useLoad(() => api<{ items: FormDelivery[]; counts: Record<string, number> }>('GET', `/api/v1/forms/${formId}/deliveries${status ? `?status=${status}` : ''}`), [formId, status]);
  const [open, setOpen] = useState<any | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function retry(id: string) {
    setMsg(null);
    try {
      await api('POST', `/api/v1/forms/${formId}/deliveries/${id}/retry`, {});
      setMsg('Reenviando…');
      setTimeout(() => void list.reload(), 1500);
    } catch { setMsg('Não foi possível reenviar.'); }
  }

  return (
    <Panel title="Histórico de envios" description="Envios com falha são repetidos sozinhos (até 6 tentativas em umas 8 horas)."
      actions={<Button type="button" variant="secondary" onClick={() => void list.reload()}><RefreshCw size={16} aria-hidden />Atualizar</Button>}>
      <div role="tablist" aria-label="Filtrar envios" className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={status === k} onClick={() => setStatus(k)}
            className={`h-8 rounded-full border px-3 text-[13px] ${status === k ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface text-ink hover:bg-surface-2'}`}>
            {l}{k && list.data?.counts?.[k] ? ` (${list.data.counts[k]})` : ''}
          </button>
        ))}
      </div>
      {msg ? <Alert tone="info">{msg}</Alert> : null}
      {list.error ? <LoadError error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : !list.data.items.length ? (
        <p className="text-sm text-muted">Nenhum envio ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-muted"><tr>
              <th className="py-2 pr-3 font-medium">Quando</th><th className="py-2 pr-3 font-medium">Destino</th><th className="py-2 pr-3 font-medium">Evento</th>
              <th className="py-2 pr-3 font-medium">Lead</th><th className="py-2 pr-3 font-medium">Situação</th><th className="py-2 font-medium"><span className="sr-only">Ações</span></th>
            </tr></thead>
            <tbody>
              {list.data.items.map((d) => (
                <tr key={d.id} className="border-t border-line">
                  <td className="py-2 pr-3 whitespace-nowrap">{dateTime.format(new Date(d.createdAt))}</td>
                  <td className="py-2 pr-3">{d.targetName}</td>
                  <td className="py-2 pr-3 font-mono text-[12px]">{d.event}</td>
                  <td className="py-2 pr-3">{d.name ?? '—'}</td>
                  <td className="py-2 pr-3" title={d.lastError ?? undefined}>{statusBadge(d)}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <Button type="button" variant="ghost" onClick={() => void api<any>('GET', `/api/v1/forms/${formId}/deliveries/${d.id}`).then(setOpen)}>Detalhes</Button>
                    {d.status !== 'success' ? <Button type="button" variant="secondary" onClick={() => void retry(d.id)}>Reenviar</Button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={!!open} title={open ? `Envio — ${open.event}` : ''} onClose={() => setOpen(null)} width={760}>
        {open ? (
          <div className="flex flex-col gap-3 text-[13px]">
            <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5">
              <dt className="text-muted">Destino</dt><dd className="break-all font-mono text-[12px]">{open.url}</dd>
              <dt className="text-muted">Situação</dt>
              <dd>{open.status === 'success' ? 'Enviado' : open.status === 'failed' ? 'Falhou' : 'Na fila'} · {open.attempts} tentativa(s) · HTTP {open.lastCode ?? '—'}</dd>
              {open.nextAttemptAt ? <><dt className="text-muted">Próxima tentativa</dt><dd>{dateTime.format(new Date(open.nextAttemptAt))}</dd></> : null}
              {open.headers?.length ? <><dt className="text-muted">Cabeçalhos</dt><dd className="font-mono text-[12px]">{open.headers.join(', ')}</dd></> : null}
              {open.lastError ? <><dt className="text-muted">Erro</dt><dd>{open.lastError}</dd></> : null}
              {open.lastBody ? <><dt className="text-muted">Resposta</dt><dd className="break-all font-mono text-[12px]">{String(open.lastBody).slice(0, 500)}</dd></> : null}
            </dl>
            <span className="font-medium">Dados enviados</span>
            <Json value={open.payload} />
          </div>
        ) : null}
      </Dialog>
    </Panel>
  );
}

/** Aba "Integrações": API de Conversões do Meta, webhooks externos (n8n, Make, Zapier) e o histórico de envios. */
export function FormIntegrations({ form }: { form: QualForm }) {
  const data = useLoad(() => api<Integ>('GET', `/api/v1/forms/${form.id}/integrations`), [form.id]);
  if (data.error) return <LoadError error={data.error} retry={data.reload} />;
  if (!data.data) return <Loading />;
  return <Editor form={form} initial={data.data} onSaved={(x) => data.setData(x)} />;
}

function Editor({ form, initial, onSaved }: { form: QualForm; initial: Integ; onSaved: (x: Integ) => void }) {
  const [hooks, setHooks] = useState<FormWebhook[]>(initial.webhooks);
  const [testCode, setTestCode] = useState(initial.metaTestCode ?? '');
  const [token, setToken] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [sample, setSample] = useState<unknown>(null);
  const [menu, setMenu] = useState(false);
  const pixel = initial.pixelId ?? initial.draftPixelId;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      const body: Record<string, unknown> = {
        metaTestCode: testCode.trim() || null,
        webhooks: hooks.map((w) => ({ id: w.id, name: w.name, url: w.url, events: w.events, active: w.active,
          headers: w.headers.filter((h) => h.key).map((h) => ({ key: h.key, value: h.value || null })) })),
      };
      if (token.trim()) body.metaCapiToken = token.trim();
      else if (clearToken) body.metaCapiToken = null;
      const r = await api<Integ>('PUT', `/api/v1/forms/${form.id}/integrations`, body);
      onSaved(r);
      setHooks(r.webhooks);
      setToken('');
      setClearToken(false);
      setOk('Salvo. Vale para as próximas respostas.');
    } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }

  const add = (name: string) => {
    setMenu(false);
    setHooks([...hooks, { id: newId(), name, url: '', events: [...initial.defaultEvents], headers: [], active: true }]);
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Integrações" description="Cada evento envia as respostas, o contato, a pontuação, a situação e os dados de rastreamento para a API de Conversões do Meta e para os seus webhooks (n8n, Make, Zapier).">
        <form onSubmit={save} className="flex flex-col gap-4">
          {err ? <Alert tone="error">{err.title} {err.errors.map((x) => x.message).join(' ')}</Alert> : null}
          {ok ? <Alert tone="success">{ok}</Alert> : null}

          <Section title="Meta: API de Conversões" description="Envia os eventos também pelo servidor, com o mesmo ID do pixel (o Meta não conta duas vezes). Opcional.">
            {!pixel ? (
              <Alert tone="info">Primeiro coloque o ID do Pixel em Editar formulário › Rastreamento e publique. Sem o pixel, a API de Conversões não envia nada.</Alert>
            ) : !initial.pixelId ? (
              <Alert tone="info">O Pixel {pixel} está só no rascunho: vale depois de publicar as alterações.</Alert>
            ) : null}
            {/* Campo de texto (não de senha): o navegador não preenche aqui a senha salva do CRM. */}
            <Field label="Token da API de Conversões (opcional)" type="text" autoComplete="off" spellCheck={false} name="meta-capi-token" data-1p-ignore data-lpignore="true"
              value={token} onChange={(e) => { setToken(e.target.value); setClearToken(false); }} error={err?.fieldError('metaCapiToken')}
              placeholder={initial.capiConfigured ? 'Configurado (deixe em branco para manter)' : 'EAAG...'}
              hint="Gerenciador de Eventos › seu Pixel › Configurações › API de Conversões › Gerar token. Fica guardado só no servidor (nunca vai para o navegador)." />
            {initial.capiConfigured ? <Check checked={clearToken} onChange={setClearToken}>Desligar a API de Conversões (apagar o token)</Check> : null}
            <Field label="Código de evento de teste (opcional)" value={testCode} maxLength={60} spellCheck={false} placeholder="TEST12345"
              onChange={(e) => setTestCode(e.target.value.trim())} error={err?.fieldError('metaTestCode')}
              hint="Use só enquanto testa no Gerenciador de Eventos (aba Eventos de teste). Depois apague." />
            {pixel && !initial.capiConfigured ? (
              <Alert tone="warning">Sem o token, os eventos vão só pelo navegador. Com bloqueadores de anúncio e iPhone, isso perde de 20% a 40% das conversões. Recomendado preencher.</Alert>
            ) : null}
            {initial.pixelId && initial.capiConfigured ? (
              <Alert tone="success">Pixel e API de Conversões ativos. Vão e-mail, telefone, nome, estado (criptografados), IP, navegador, fbp e fbc, para o Meta reconhecer melhor quem respondeu.</Alert>
            ) : null}
          </Section>

          <Section title="Webhooks" description="Mande os leads em tempo real para o n8n, Make, Zapier ou outro sistema. Mesmos eventos e mesmos dados do WTA Forms.">
            {!hooks.length ? <p className="text-sm text-muted">Nenhum webhook ainda.</p> : null}
            {hooks.map((w, i) => (
              <WebhookCard key={w.id} w={w} i={i} events={initial.events} formId={form.id} err={err}
                onChange={(x) => setHooks(hooks.map((y, j) => (j === i ? x : y)))} onRemove={() => setHooks(hooks.filter((_, j) => j !== i))} />
            ))}
            {hooks.length < 10 ? (
              <div className="flex flex-col gap-2">
                <Button type="button" variant="secondary" className="self-start" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                  <Plus size={16} aria-hidden />Adicionar webhook
                </Button>
                {menu ? (
                  <div role="group" aria-label="Tipo de webhook" className="flex flex-wrap gap-2">
                    {PRESETS.map(([name]) => <Button key={name} type="button" variant="ghost" onClick={() => add(name)}>{name}</Button>)}
                  </div>
                ) : null}
              </div>
            ) : null}
            <p className="text-[12px] text-muted">“Enviar teste” usa o que está na tela; salve para os envios de verdade usarem as mudanças.</p>
          </Section>

          <Button type="submit" loading={busy} className="self-start">Salvar integrações</Button>
        </form>
      </Panel>

      <Panel title="Exemplo dos dados enviados" description="JSON (POST). Campos principais: name, phone_e164, whatsapp, email, state, is_qualified, score, classification, answers.{chave}, utm_*, tracking.*">
        {sample ? <Json value={sample} /> : (
          <Button type="button" variant="secondary" className="self-start"
            onClick={() => void api('GET', `/api/v1/forms/${form.id}/payload-sample`).then(setSample).catch(() => setSample({ erro: 'Não foi possível carregar.' }))}>
            Ver exemplo
          </Button>
        )}
      </Panel>

      <History formId={form.id} />
    </div>
  );
}
