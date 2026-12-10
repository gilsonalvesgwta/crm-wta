'use client';
import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ClipboardList, ExternalLink, FileUp, Plus } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import type { QualForm, QualFormSummary } from '@/lib/forms';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Empty, LoadError, Loading } from '@/components/ui/states';
import { PageHeader } from '@/components/ui/misc';
import { CopyLink, FormStatus, linkButton, linkPrimary } from '@/components/forms/bits';

function NewDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (f: QualForm) => void }) {
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<'consorcio' | 'blank'>('blank');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try { onCreated(await api<QualForm>('POST', '/api/v1/forms', { name, template })); } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} title="Novo formulário" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="novo-form" disabled={busy}>Criar</Button></>}>
      <form id="novo-form" onSubmit={submit} className="flex flex-col gap-4">
        {err && !err.errors.length ? <Alert tone="error">{err.title}</Alert> : null}
        <Field label="Nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required error={err?.fieldError('name')} />
        <Select label="Começar com" value={template} onChange={(e) => setTemplate(e.target.value as 'consorcio' | 'blank')}>
          <option value="blank">Formulário em branco</option>
          <option value="consorcio">Modelo Consultoria de Consórcio</option>
        </Select>
      </form>
    </Dialog>
  );
}

export default function FormsPage() {
  const router = useRouter();
  const forms = useLoad(() => api<{ items: QualFormSummary[] }>('GET', '/api/v1/forms').then((r) => r.items));
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function importFile(f: File | undefined) {
    if (!f) return;
    setErr(null);
    setOk(null);
    try {
      const json = JSON.parse(await f.text());
      const r = await api<QualForm>('POST', '/api/v1/forms/import', json);
      setOk(`"${r.name}" importado como rascunho. Confira na pré-visualização e publique quando quiser.`);
      await forms.reload();
    } catch (e) {
      setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não consegui ler o arquivo. Use o .json exportado do WTA Forms.');
    } finally {
      if (file.current) file.current.value = '';
    }
  }

  if (forms.error) return <LoadError error={forms.error} retry={forms.reload} />;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Formulários" subtitle="Formulários de qualificação com link próprio: cada resposta entra no CRM na hora, pergunta por pergunta."
        actions={(
          <>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" aria-label="Arquivo do WTA Forms (.json)"
              onChange={(e) => void importFile(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => file.current?.click()}><FileUp size={16} aria-hidden />Importar do WTA Forms</Button>
            <Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden />Novo formulário</Button>
          </>
        )} />
      {err ? <Alert tone="error">{err}</Alert> : null}
      {ok ? <Alert tone="success">{ok}</Alert> : null}
      {!forms.data ? <Loading /> : !forms.data.length ? (
        <Empty title="Nenhum formulário ainda" action={<Button onClick={() => setCreating(true)}><ClipboardList size={16} aria-hidden />Criar o primeiro</Button>}>
          Crie um formulário ou importe a configuração exportada do WTA Forms.
        </Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {forms.data.map((f) => (
            <li key={f.id} className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/formularios/${f.id}`} className="font-semibold hover:underline">{f.name}</Link>
                  <p className="text-[13px] text-muted">
                    {f.responses} resposta(s) · {f.leads} lead(s) · {f.qualified} qualificado(s)
                    {f.lastResponseAt ? ` · última ${dateTime.format(new Date(f.lastResponseAt))}` : ''}
                  </p>
                </div>
                <FormStatus status={f.status} closed={f.closed} />
              </div>
              <code className="break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 text-[13px]">{f.shortUrl ?? f.url}</code>
              <div className="flex flex-wrap gap-2">
                <Link href={`/formularios/${f.id}`} className={linkPrimary}>Abrir</Link>
                <CopyLink text={f.shortUrl ?? f.url} />
                {f.status === 'published' ? (
                  <a href={f.shortUrl ?? f.url} target="_blank" rel="noreferrer" className={linkButton}>
                    <ExternalLink size={16} aria-hidden />Ver no ar
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <NewDialog open={creating} onClose={() => setCreating(false)} onCreated={(f) => { setCreating(false); router.push(`/formularios/${f.id}`); }} />
    </div>
  );
}
