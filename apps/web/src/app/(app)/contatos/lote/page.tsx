'use client';
// Gerenciar contatos em lote: excluir os contatos de uma etiqueta (todos ou só
// os criados por uma importação) e a lixeira, com restauração.
import { useState } from 'react';
import Link from 'next/link';
import { RotateCcw, Trash2 } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { fmtDateTime, phone } from '@/lib/crm';
import { useSession } from '@/components/shell/session';
import { useTags } from '@/components/crm/data';
import { PageHeader } from '@/components/ui/misc';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { Field } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { LoadError, Loading } from '@/components/ui/states';

type Preview = {
  tag: { id: string; name: string }; count: number; kept: number;
  sample: { id: string; name: string; phone: string | null; email: string | null; deals: number; createdAt: string }[];
  imports: { id: string; createdAt: string; fileName: string; createdCount: number }[];
};
type Deletion = {
  id: string; kind: 'tag' | 'import' | 'revert'; tagName: string | null; importId: string | null; contactCount: number; createdAt: string; createdBy: string | null;
  restoredAt: string | null; restoredCount: number; restoredBy: string | null; purgedAt: string | null; fileName: string | null; inTrash: number; purgeAt: string;
};

const err = (e: unknown, f: string) => (e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : f);

export default function BatchPage() {
  const { can } = useSession();
  const [refresh, setRefresh] = useState(0);
  if (!can('contacts:delete')) return <div className="mx-auto max-w-5xl"><LoadError error={new ApiError(403, 'forbidden', '')} /></div>;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <PageHeader back={{ href: '/contatos', label: 'Contatos' }} title="Gerenciar contatos em lote"
        subtitle="Excluir de uma vez os contatos de uma etiqueta (por exemplo, a etiqueta de uma importação que deu errado). Os excluídos ficam na lixeira e podem voltar." />
      <BulkDelete onDone={() => setRefresh((n) => n + 1)} />
      <Trash refresh={refresh} />
    </div>
  );
}

function BulkDelete({ onDone }: { onDone: () => void }) {
  const { data: tags } = useTags();
  const [tagId, setTagId] = useState('');
  const [mode, setMode] = useState<'import' | 'tag'>('import');
  const [importId, setImportId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function load(t: string, m: typeof mode, imp: string) {
    setPreview(null);
    setMsg(null);
    if (!t) return;
    setLoading(true);
    try {
      // Modo "só os criados pela importação": sem importação escolhida, primeiro descobre as importações desta etiqueta.
      const p = await api<Preview>('POST', '/api/v1/contact-batch/preview', { tagId: t, importId: m === 'import' && imp ? imp : null });
      if (m === 'import' && !imp && p.imports[0]) {
        setImportId(p.imports[0].id);
        setPreview(await api<Preview>('POST', '/api/v1/contact-batch/preview', { tagId: t, importId: p.imports[0].id }));
      } else setPreview(p);
    } catch (e) {
      setMsg({ tone: 'error', text: err(e, 'Não foi possível carregar.') });
    } finally {
      setLoading(false);
    }
  }

  async function remove() {
    if (!preview) return;
    setBusy(true);
    try {
      const r = await api<{ deleted: number }>('POST', '/api/v1/contact-batch/delete', {
        tagId, importId: mode === 'import' ? importId || null : null, confirm, expected: preview.count,
      });
      setOpen(false);
      setConfirm('');
      setMsg({ tone: 'success', text: `${r.deleted.toLocaleString('pt-BR')} contato(s) foram para a lixeira. Dá para restaurar logo abaixo.` });
      setPreview(null);
      onDone();
    } catch (e) {
      setMsg({ tone: 'error', text: err(e, 'Não foi possível excluir.') });
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const noImport = mode === 'import' && preview && !preview.imports.length;
  return (
    <Panel title="Excluir contatos por etiqueta">
      <div className="flex flex-col gap-4">
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        <div className="grid gap-4 md:grid-cols-2">
          <Select label="Etiqueta" value={tagId} onChange={(e) => { setTagId(e.target.value); setImportId(''); void load(e.target.value, mode, ''); }}>
            <option value="">Escolha a etiqueta</option>
            {(tags ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Select label="Quais contatos" value={mode} onChange={(e) => { const m = e.target.value as typeof mode; setMode(m); void load(tagId, m, importId); }}>
            <option value="import">Só os criados pela importação (recomendado)</option>
            <option value="tag">Todos os contatos com a etiqueta</option>
          </Select>
        </div>
        {mode === 'import' && preview && preview.imports.length > 1 ? (
          <Select label="Importação" value={importId} onChange={(e) => { setImportId(e.target.value); void load(tagId, mode, e.target.value); }} className="max-w-md">
            {preview.imports.map((i) => <option key={i.id} value={i.id}>{i.fileName} · {fmtDateTime.format(new Date(i.createdAt))} · {i.createdCount} criados</option>)}
          </Select>
        ) : null}
        <p className="text-[13px] text-muted">
          {mode === 'import'
            ? 'Exclui só os contatos que a importação criou. Quem já existia antes e só recebeu a etiqueta (ou foi atualizado) fica.'
            : 'Exclui todos os contatos com a etiqueta, inclusive os que já existiam antes de receber a etiqueta.'}
        </p>
        {loading ? <Loading /> : null}
        {noImport ? <Alert tone="info">Esta etiqueta não é de nenhuma importação. Para excluir os contatos dela, escolha “Todos os contatos com a etiqueta”.</Alert> : null}
        {preview && !noImport ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">Contatos encontrados: <strong className="text-lg tabular-nums">{preview.count.toLocaleString('pt-BR')}</strong>
              {mode === 'import' && preview.kept ? <span className="text-muted"> · {preview.kept.toLocaleString('pt-BR')} com a etiqueta que já existiam ficam</span> : null}</p>
            {preview.sample.length ? (
              <div className="max-h-80 overflow-auto rounded-[8px] border border-line">
                <table className="w-full min-w-[560px] text-left text-sm" aria-label="Contatos que serão excluídos">
                  <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-[12px] text-muted"><th scope="col" className="px-3 py-2 font-medium">Nome</th><th scope="col" className="px-3 py-2 font-medium">Telefone</th><th scope="col" className="px-3 py-2 font-medium">E-mail</th><th scope="col" className="px-3 py-2 font-medium">Criado em</th></tr></thead>
                  <tbody>
                    {preview.sample.map((c) => (
                      <tr key={c.id} className="border-b border-line last:border-0">
                        <td className="px-3 py-2"><Link href={`/contatos/${c.id}`} className="text-accent hover:underline">{c.name}</Link>{c.deals ? <Badge tone="warn">{c.deals} negócio(s)</Badge> : null}</td>
                        <td className="px-3 py-2">{c.phone ? phone(c.phone) : '—'}</td><td className="px-3 py-2">{c.email ?? '—'}</td>
                        <td className="px-3 py-2 text-[13px] text-muted">{fmtDateTime.format(new Date(c.createdAt))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {preview.count > preview.sample.length ? <p className="text-[13px] text-muted">Mostrando {preview.sample.length} de {preview.count.toLocaleString('pt-BR')}.</p> : null}
            <div className="flex justify-end">
              <Button variant="danger" disabled={!preview.count} onClick={() => { setConfirm(''); setOpen(true); }}><Trash2 size={16} aria-hidden />Excluir {preview.count.toLocaleString('pt-BR')} contato(s)</Button>
            </div>
          </div>
        ) : null}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Excluir contatos" description={preview?.tag.name}>
        {preview ? (
          <div className="flex flex-col gap-4">
            <Alert tone="warning">Esta operação vai excluir <strong>{preview.count.toLocaleString('pt-BR')}</strong> contato(s) {mode === 'import' ? 'criados pela importação' : 'com esta etiqueta'}. Eles vão para a lixeira e podem ser restaurados durante o prazo da lixeira.</Alert>
            <Field label={`Digite o nome da etiqueta (${preview.tag.name}) para confirmar`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button variant="danger" loading={busy} disabled={confirm.trim().toLowerCase() !== preview.tag.name.trim().toLowerCase()} onClick={remove}>Excluir contatos</Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </Panel>
  );
}

const KIND: Record<Deletion['kind'], string> = { tag: 'Por etiqueta', import: 'Criados pela importação', revert: 'Importação revertida' };

function Trash({ refresh }: { refresh: number }) {
  const data = useLoad(() => api<{ days: number; deletions: Deletion[] }>('GET', '/api/v1/contact-trash'), [refresh]);
  const [days, setDays] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [purging, setPurging] = useState<Deletion | null>(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  async function restore(d: Deletion) {
    setBusy(d.id);
    setMsg(null);
    try {
      const r = await api<{ restored: number; sharedPhones: number }>('POST', `/api/v1/contact-trash/${d.id}/restore`, {});
      setMsg({ tone: 'success', text: `${r.restored.toLocaleString('pt-BR')} contato(s) restaurado(s).${r.sharedPhones ? ` ${r.sharedPhones} telefone(s) também estão em outro contato criado depois: confira os duplicados.` : ''}` });
      await data.reload();
    } catch (e) {
      setMsg({ tone: 'error', text: err(e, 'Não foi possível restaurar.') });
    } finally {
      setBusy(null);
    }
  }
  async function purge() {
    if (!purging) return;
    setBusy(purging.id);
    try {
      const r = await api<{ purged: number }>('POST', `/api/v1/contact-trash/${purging.id}/purge`, { confirm });
      setMsg({ tone: 'success', text: `${r.purged.toLocaleString('pt-BR')} contato(s) apagado(s) de vez.` });
      setPurging(null);
      await data.reload();
    } catch (e) {
      setMsg({ tone: 'error', text: err(e, 'Não foi possível apagar.') });
    } finally {
      setBusy(null);
    }
  }
  async function saveDays() {
    try {
      await api('PUT', '/api/v1/contact-trash/settings', { days: Number(days) });
      setMsg({ tone: 'success', text: `A lixeira guarda os contatos por ${days} dias.` });
      setDays('');
      await data.reload();
    } catch (e) {
      setMsg({ tone: 'error', text: err(e, 'Não foi possível salvar.') });
    }
  }

  return (
    <Panel title="Lixeira de contatos" description={data.data ? `Contatos excluídos em lote ficam aqui por ${data.data.days} dias e depois são apagados de vez.` : undefined}>
      <div className="flex flex-col gap-4">
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        {data.error ? <LoadError error={data.error} retry={data.reload} /> : !data.data ? <Loading /> : !data.data.deletions.length ? <p className="text-[13px] text-muted">Nenhuma exclusão em lote.</p> : (
          <ul className="flex flex-col">
            {data.data.deletions.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0">
                <div className="flex flex-col gap-0.5 text-[13px]">
                  <p className="text-sm font-medium">{d.contactCount.toLocaleString('pt-BR')} contato(s) · {KIND[d.kind]}{d.tagName ? ` · ${d.tagName}` : ''}</p>
                  <p className="text-muted">{fmtDateTime.format(new Date(d.createdAt))}{d.createdBy ? ` por ${d.createdBy}` : ''}{d.fileName ? ` · ${d.fileName}` : ''}</p>
                  {d.restoredCount ? <p className="text-muted">{d.restoredCount.toLocaleString('pt-BR')} restaurado(s){d.restoredBy ? ` por ${d.restoredBy}` : ''}</p> : null}
                  {d.inTrash ? <p className="text-muted">{d.inTrash.toLocaleString('pt-BR')} na lixeira até {fmtDateTime.format(new Date(d.purgeAt))}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  {d.inTrash ? <>
                    <Button variant="secondary" loading={busy === d.id} onClick={() => restore(d)}><RotateCcw size={16} aria-hidden />Restaurar</Button>
                    <Button variant="ghost" onClick={() => { setConfirm(''); setPurging(d); }}>Excluir definitivamente</Button>
                  </> : <Badge tone={d.purgedAt && !d.restoredAt ? 'neutral' : 'ok'}>{d.restoredAt ? 'Restaurada' : d.purgedAt ? 'Apagada de vez' : 'Vazia'}</Badge>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
          <Field label="Guardar na lixeira por (dias)" type="number" min={1} max={365} value={days} placeholder={String(data.data?.days ?? 30)} onChange={(e) => setDays(e.target.value)} className="w-56" />
          <Button variant="secondary" disabled={!days || Number(days) < 1 || Number(days) > 365} onClick={saveDays}>Salvar prazo</Button>
        </div>
      </div>
      <Dialog open={!!purging} onClose={() => setPurging(null)} title="Excluir definitivamente" description={purging ? `${purging.inTrash} contato(s)` : undefined}>
        <div className="flex flex-col gap-4">
          <Alert tone="error">Os contatos, as conversas e o histórico deles serão apagados para sempre. Não dá para desfazer.</Alert>
          <Field label="Digite EXCLUIR DEFINITIVAMENTE para confirmar" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPurging(null)}>Cancelar</Button>
            <Button variant="danger" loading={!!busy} disabled={confirm.trim().toUpperCase() !== 'EXCLUIR DEFINITIVAMENTE'} onClick={purge}>Apagar de vez</Button>
          </div>
        </div>
      </Dialog>
    </Panel>
  );
}
