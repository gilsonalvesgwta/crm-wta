'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, MonitorPlay, Plus } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { STATUS_LABEL, brl, type Webinar, type WebinarSummary } from '@/lib/webinars';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Empty, LoadError, Loading } from '@/components/ui/states';
import { PageHeader } from '@/components/ui/misc';
import { CopyLink, linkButton, linkPrimary } from '@/components/forms/bits';

function NewDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (w: Webinar) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try { onCreated(await api<Webinar>('POST', '/api/v1/webinars', { name })); } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} title="Novo webinário" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="novo-webinario" disabled={busy}>Criar</Button></>}>
      <form id="novo-webinario" onSubmit={submit} className="flex flex-col gap-4">
        {err && !err.errors.length ? <Alert tone="error">{err.title}</Alert> : null}
        <Field label="Nome do webinário" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required
          placeholder="Ex.: Aula — Como comprar seu imóvel com consórcio" error={err?.fieldError('name')}
          hint="O link é criado a partir do nome. Dá para mudar depois." />
      </form>
    </Dialog>
  );
}

export default function WebinarsPage() {
  const router = useRouter();
  const list = useLoad(() => api<{ items: WebinarSummary[] }>('GET', '/api/v1/webinars').then((r) => r.items));
  const [creating, setCreating] = useState(false);
  if (list.error) return <LoadError error={list.error} retry={list.reload} />;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Webinários" subtitle="Aulas gravadas que rodam sozinhas em horários fixos ou na hora do clique, com chat, oferta, teste A/B e cada inscrito no CRM."
        actions={<Button onClick={() => setCreating(true)}><Plus size={16} aria-hidden />Novo webinário</Button>} />
      {!list.data ? <Loading /> : !list.data.length ? (
        <Empty title="Nenhum webinário ainda" action={<Button onClick={() => setCreating(true)}><MonitorPlay size={16} aria-hidden />Criar o primeiro</Button>}>
          Grave a aula uma vez, coloque no YouTube (não listado) ou no Bunny e configure os horários, o chat e a oferta.
        </Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.data.map((w) => {
            const st = STATUS_LABEL[w.status];
            const conv = w.attended ? Math.round((w.purchased / w.attended) * 1000) / 10 : 0;
            return (
              <li key={w.id} className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/webinarios/${w.id}`} className="font-semibold hover:underline">{w.name}</Link>
                    <p className="text-[13px] text-muted">
                      {w.registered} inscrito(s) · {w.attended} assistiram · {w.purchased} compra(s){w.revenueCents ? ` · ${brl(w.revenueCents)}` : ''}{w.attended ? ` · ${conv}% de conversão` : ''}
                    </p>
                    {w.nextSession ? <p className="text-[13px] text-muted">Próxima sessão com inscritos: {dateTime.format(new Date(w.nextSession))}</p> : null}
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </div>
                <code className="break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 text-[13px]">{w.url}</code>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/webinarios/${w.id}`} className={linkPrimary}>Abrir</Link>
                  <CopyLink text={w.url} />
                  {w.status === 'published' ? <a href={w.url} target="_blank" rel="noreferrer" className={linkButton}><ExternalLink size={16} aria-hidden />Ver no ar</a> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <NewDialog open={creating} onClose={() => setCreating(false)} onCreated={(w) => { setCreating(false); router.push(`/webinarios/${w.id}`); }} />
    </div>
  );
}
