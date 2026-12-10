'use client';
import { use, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ExternalLink, MoreHorizontal, Pause, Play, RotateCcw, Upload } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { META_URL_PARAMS, RESPONSE_FILTERS, type QualForm, type QualResponse } from '@/lib/forms';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Confirm } from '@/components/ui/confirm';
import { LoadError, Loading } from '@/components/ui/states';
import { PageHeader } from '@/components/ui/misc';
import { CopyLink, FormStatus, linkButton } from '@/components/forms/bits';
import { CrmDestination } from '@/components/forms/crm-destination';
import { FormEditor } from '@/components/forms/editor/editor';
import { FormIntegrations } from '@/components/forms/integrations';
import Link from 'next/link';

const PAGE = 50;

function LinksPanel({ form, onSaved }: { form: QualForm; onSaved: (f: QualForm) => void }) {
  const [name, setName] = useState(form.name);
  const [slug, setSlug] = useState(form.slug);
  const [shortSlug, setShortSlug] = useState(form.shortSlug ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);
  const link = form.shortUrl ?? form.url;
  const embed = `<iframe src="${link}" title="${form.name.replace(/"/g, '&quot;')}" style="width:100%;height:720px;border:0" allow="clipboard-write"></iframe>`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setSaved(false);
    try {
      onSaved(await api<QualForm>('PUT', `/api/v1/forms/${form.id}`, { name, slug, shortSlug: shortSlug.trim() || null }));
      setSaved(true);
    } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }

  return (
    <Panel title="Nome e links para divulgar" description="Use o link nos anúncios. Com os parâmetros do Meta, cada lead chega com a campanha, o conjunto e o anúncio de origem.">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 text-[13px]">{link}</code>
          <CopyLink text={link} />
          {form.status === 'published' ? <a href={link} target="_blank" rel="noreferrer" className={linkButton}><ExternalLink size={16} aria-hidden />Abrir</a> : null}
        </div>
        {form.status !== 'published' ? <Alert tone="info">O link só abre depois de publicar.</Alert> : null}
        <form onSubmit={save} className="grid gap-3 md:grid-cols-2">
          {err && !err.errors.length ? <div className="md:col-span-2"><Alert tone="error">{err.title}</Alert></div> : null}
          <Field label="Nome do formulário" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required error={err?.fieldError('name')} className="md:col-span-2" />
          <Field label="Final do link" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={61} required error={err?.fieldError('slug')}
            hint={`${form.url.slice(0, form.url.lastIndexOf('/') + 1)}${slug || '…'}`} />
          <Field label="Link curto (opcional)" value={shortSlug} onChange={(e) => setShortSlug(e.target.value.toLowerCase())} maxLength={61} error={err?.fieldError('shortSlug')}
            hint="Único em toda a plataforma. Ex.: consultoria-consorcio" />
          <div className="flex items-center gap-3 md:col-span-2">
            <Button type="submit" variant="secondary" loading={busy}>Salvar</Button>
            {saved ? <span role="status" className="text-[13px] text-ok">Salvo</span> : null}
          </div>
        </form>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Parâmetros de URL para os anúncios do Meta</span>
            <CopyLink text={META_URL_PARAMS} label="Copiar parâmetros" />
          </div>
          <code className="break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 text-[12px]">{META_URL_PARAMS}</code>
          <p className="text-[12px] text-muted">No Gerenciador de Anúncios, cole em Rastreamento › Parâmetros de URL, em cada anúncio.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Código para incorporar no seu site</span>
            <CopyLink text={embed} label="Copiar código" />
          </div>
          <code className="break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 text-[12px]">{embed}</code>
        </div>
      </div>
    </Panel>
  );
}

function situation(r: QualResponse) {
  if (r.scheduledAt) return <Badge tone="ok">Agendou</Badge>;
  if (r.status === 'completed') return r.isQualified ? <Badge tone="ok">Qualificado</Badge> : <Badge>Não qualificado</Badge>;
  if (!r.isLead) return <Badge>Sem contato</Badge>;
  return <Badge tone="warn">Parou no meio</Badge>;
}

function ResponsesPanel({ formId }: { formId: string }) {
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const list = useLoad(() => api<{ total: number; items: QualResponse[] }>('GET', `/api/v1/forms/${formId}/responses?filter=${filter}&limit=${limit}`), [formId, filter, limit]);
  return (
    <Panel title="Respostas" description="Cada resposta é gravada a cada pergunta: quem parou no meio também aparece aqui, com a última pergunta que viu."
      actions={<Button variant="ghost" onClick={() => void list.reload()}><RotateCcw size={16} aria-hidden />Atualizar</Button>}>
      <div role="tablist" aria-label="Filtrar respostas" className="mb-3 flex flex-wrap gap-1.5">
        {RESPONSE_FILTERS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={filter === x.key} onClick={() => { setFilter(x.key); setLimit(PAGE); }}
            className={`h-8 rounded-full border px-3 text-[13px] font-medium ${filter === x.key ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface text-ink hover:bg-surface-2'}`}>
            {x.label}
          </button>
        ))}
      </div>
      {list.error ? <LoadError error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : !list.data.items.length ? (
        <p className="text-[13px] text-muted">Nenhuma resposta neste filtro.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-muted">{list.data.total} resposta(s)</p>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-3 font-medium">Quando</th><th className="py-2 pr-3 font-medium">Nome</th><th className="py-2 pr-3 font-medium">WhatsApp</th>
                  <th className="py-2 pr-3 font-medium">Situação</th><th className="py-2 pr-3 font-medium">Pontos</th><th className="py-2 pr-3 font-medium">Parou em</th>
                  <th className="py-2 font-medium">Anúncio</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="whitespace-nowrap py-2 pr-3">{dateTime.format(new Date(r.createdAt))}</td>
                    <td className="py-2 pr-3">
                      {r.dealId ? <Link href={`/negocios/${r.dealId}`} className="font-medium hover:underline">{r.name || 'Negócio'}</Link>
                        : r.contactId ? <Link href={`/contatos/${r.contactId}`} className="font-medium hover:underline">{r.name || 'Contato'}</Link> : r.name || '—'}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3">{r.phone || r.email || '—'}</td>
                    <td className="py-2 pr-3">{situation(r)}</td>
                    <td className="whitespace-nowrap py-2 pr-3">{r.score}{r.classification ? ` · ${r.classification}` : ''}</td>
                    <td className="max-w-[220px] truncate py-2 pr-3">{r.status === 'completed' ? 'Concluiu' : r.lastQuestion ?? '—'}</td>
                    <td className="max-w-[160px] truncate py-2">{r.utmContent || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data.total > list.data.items.length ? <Button variant="secondary" className="self-start" onClick={() => setLimit(limit + PAGE)}>Mostrar mais</Button> : null}
        </div>
      )}
    </Panel>
  );
}

const PAGE_TABS = [['editar', 'Editar formulário'], ['destino', 'Destino no CRM'], ['integracoes', 'Integrações'], ['compartilhar', 'Compartilhar'], ['respostas', 'Respostas']] as const;
type PageTab = (typeof PAGE_TABS)[number][0];

export default function FormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const form = useLoad(() => api<QualForm>('GET', `/api/v1/forms/${id}`), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [archive, setArchive] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [tab, setTab] = useState<PageTab>('editar');
  const [editorKey, setEditorKey] = useState(0);
  const flush = useRef<(() => Promise<void>) | null>(null);

  async function act(path: string, label: string, done?: string) {
    setBusy(label);
    setErr(null);
    setOk(null);
    try {
      await flush.current?.();
      form.setData(await api<QualForm>('POST', `/api/v1/forms/${id}/${path}`));
      if (path === 'discard') setEditorKey((k) => k + 1);
      if (done) setOk(done);
    } catch (e) { setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível concluir.'); } finally { setBusy(null); }
  }

  async function duplicate() {
    setErr(null);
    try {
      await flush.current?.();
      const r = await api<QualForm>('POST', `/api/v1/forms/${id}/duplicate`);
      router.push(`/formularios/${r.id}`);
    } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível duplicar.'); }
  }

  async function exportJson(f: QualForm) {
    await flush.current?.();
    const cfg = JSON.parse(JSON.stringify(form.data?.config ?? f.config));
    if (cfg.tracking) { delete cfg.tracking.metaCapiToken; delete cfg.tracking.metaTestCode; }
    if (cfg.integrations) { cfg.integrations.webhooks = []; delete cfg.integrations.calendlyToken; }
    const data = { source: 'wta-forms', version: 1, exported_at: new Date().toISOString(), form: { name: f.name, slug: f.slug }, config: cfg };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `formulario-${f.slug}.json`;
    document.body.append(a);
    a.click();
    a.remove();
  }

  if (form.error) return <LoadError error={form.error} retry={form.reload} />;
  if (!form.data) return <Loading />;
  const f = form.data;
  const closed = !!f.published?.settings?.closed;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader back={{ href: '/formularios', label: 'Formulários' }}
        title={<span className="flex flex-wrap items-center gap-2">{f.name} <FormStatus status={f.status} closed={closed} /></span>}
        subtitle={f.publishedAt ? `Publicado em ${dateTime.format(new Date(f.publishedAt))}${f.hasDraftChanges ? ' · há alterações no rascunho ainda não publicadas' : ''}` : 'Rascunho: edite, confira a pré-visualização e publique.'}
        actions={(
          <>
            {f.status !== 'published' || f.hasDraftChanges ? (
              <Button loading={busy === 'publish'} onClick={() => void act('publish', 'publish', 'Publicado: as alterações já valem no link.')}><Upload size={16} aria-hidden />{f.status === 'published' ? 'Publicar alterações' : 'Publicar'}</Button>
            ) : null}
            {f.status === 'published' ? (
              closed
                ? <Button variant="secondary" loading={busy === 'resume'} onClick={() => void act('resume', 'resume')}><Play size={16} aria-hidden />Voltar a receber</Button>
                : <Button variant="secondary" loading={busy === 'pause'} onClick={() => void act('pause', 'pause')}><Pause size={16} aria-hidden />Pausar</Button>
            ) : null}
            <details className="relative">
              <summary className="inline-flex h-10 cursor-pointer list-none items-center gap-1.5 rounded-[6px] border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2">
                <MoreHorizontal size={16} aria-hidden />Mais
              </summary>
              <div className="absolute right-0 z-20 mt-1 flex w-64 flex-col rounded-[8px] border border-line bg-surface p-1 shadow-lg">
                <button type="button" className="rounded px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => void duplicate()}>Duplicar formulário</button>
                <button type="button" className="rounded px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => void exportJson(f)}>Exportar configuração (JSON)</button>
                {f.status === 'published' && f.hasDraftChanges ? <button type="button" className="rounded px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => setDiscard(true)}>Descartar alterações não publicadas</button> : null}
                {f.status === 'published' ? <button type="button" className="rounded px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => void act('unpublish', 'unpublish')}>Tirar do ar</button> : null}
                <button type="button" className="rounded px-3 py-2 text-left text-sm text-bad hover:bg-bad-soft" onClick={() => setArchive(true)}><Archive size={14} aria-hidden className="mr-1.5 inline" />Arquivar</button>
              </div>
            </details>
          </>
        )} />
      {err ? <Alert tone="error">{err}</Alert> : null}
      {ok ? <Alert tone="success">{ok}</Alert> : null}
      <div role="tablist" aria-label="Seções do formulário" className="flex flex-wrap gap-1 border-b border-line">
        {PAGE_TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { void flush.current?.(); setTab(k); }}
            className={`-mb-px h-10 border-b-2 px-3 text-sm font-medium ${tab === k ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</button>
        ))}
      </div>
      {tab === 'editar' ? <FormEditor key={`${f.id}-${editorKey}`} form={f} onSaved={(x) => form.setData(x)} flushRef={flush} onIntegrations={() => { void flush.current?.(); setTab('integracoes'); }} /> : null}
      {tab === 'destino' ? <CrmDestination key={f.id} form={f} onSaved={(x) => form.setData(x)} /> : null}
      {tab === 'integracoes' ? <FormIntegrations key={f.id} form={f} /> : null}
      {tab === 'compartilhar' ? <LinksPanel form={f} onSaved={(x) => form.setData(x)} /> : null}
      {tab === 'respostas' ? <ResponsesPanel formId={f.id} /> : null}
      <Confirm open={discard} title="Descartar as alterações não publicadas?" confirmLabel="Descartar"
        onConfirm={() => { setDiscard(false); void act('discard', 'discard', 'O rascunho voltou a ficar igual à versão publicada.'); }}
        onCancel={() => setDiscard(false)}>
        O rascunho volta a ficar igual à versão que está no ar.
      </Confirm>
      <Confirm open={archive} title={`Arquivar ${f.name}?`} confirmLabel="Arquivar"
        onConfirm={async () => {
          setArchive(false);
          try { await api('DELETE', `/api/v1/forms/${f.id}`); router.replace('/formularios'); } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível arquivar.'); }
        }}
        onCancel={() => setArchive(false)}>
        O link para de abrir e o formulário sai da lista. As respostas e os contatos que já entraram continuam no CRM.
      </Confirm>
    </div>
  );
}
