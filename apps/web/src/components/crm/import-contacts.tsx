'use client';
// Importação de contatos: modo (novos, atualizar ou os dois), etiqueta da
// importação, prévia antes de importar, revisão das linhas em dúvida e
// reversão da importação.
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { fmtDateTime } from '@/lib/crm';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Panel } from '@/components/ui/panel';
import { Dialog } from '@/components/ui/dialog';
import { LoadError, Loading } from '@/components/ui/states';

export type ContactOptions = {
  mode: 'create' | 'upsert' | 'update'; updatePolicy: 'overwrite' | 'fill'; matchByName: boolean;
  useTag: boolean; tagName: string; tagUpdated: boolean;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Nome sugerido para a etiqueta: IMPORTACAO_2026_11_29_1030. */
export function suggestedTag(d = new Date()): string {
  return `IMPORTACAO_${d.getFullYear()}_${pad(d.getMonth() + 1)}_${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export const defaultImportOptions = (): ContactOptions => ({
  mode: 'upsert', updatePolicy: 'overwrite', matchByName: false, useTag: true, tagName: suggestedTag(), tagUpdated: false,
});

const MODES: { value: ContactOptions['mode']; title: string; desc: string; tag?: string }[] = [
  { value: 'upsert', title: 'Adicionar novos e atualizar existentes', desc: 'Acha quem já existe e atualiza; cria só quem ainda não existe. Não duplica.', tag: 'Recomendado' },
  { value: 'create', title: 'Somente adicionar novos', desc: 'Cria os contatos novos e não mexe em quem já existe.' },
  { value: 'update', title: 'Somente atualizar existentes', desc: 'Atualiza quem já existe e ignora quem não for achado. Não cria ninguém.' },
];

/** Opções da importação de contatos. */
export function ContactImportOptions({ value: v, onChange }: { value: ContactOptions; onChange: (o: ContactOptions) => void }) {
  const set = (p: Partial<ContactOptions>) => onChange({ ...v, ...p });
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-medium">Como importar</legend>
        <div className="grid gap-2 md:grid-cols-3">
          {MODES.map((m) => (
            <label key={m.value} className={`flex cursor-pointer gap-2.5 rounded-[8px] border p-3 ${v.mode === m.value ? 'border-primary bg-surface-2' : 'border-line'}`}>
              <input type="radio" name="modo-importacao" className="mt-0.5 size-4 accent-[var(--primary)]" checked={v.mode === m.value} onChange={() => set({ mode: m.value })} />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{m.title} {m.tag ? <Badge tone="ok">{m.tag}</Badge> : null}</span>
                <span className="text-[13px] text-muted">{m.desc}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="text-[13px] text-muted">
          Quem já existe é achado nesta ordem: <strong className="text-ink">ID do contato</strong> (coluna ID da exportação do CRM), <strong className="text-ink">e-mail</strong> e <strong className="text-ink">telefone</strong> (com ou sem o 9, com ou sem DDI).
          Se houver dúvida (dois contatos possíveis, ou o e-mail de um e o telefone de outro), a linha espera a sua revisão: nada é atualizado sozinho.
        </p>
      </fieldset>
      {v.mode !== 'create' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Select label="Ao atualizar um contato" value={v.updatePolicy} onChange={(e) => set({ updatePolicy: e.target.value as ContactOptions['updatePolicy'] })}>
            <option value="overwrite">Trocar pelo que está na planilha</option>
            <option value="fill">Só completar o que está em branco</option>
          </Select>
          <p className="self-end text-[13px] text-muted md:pb-2">Célula vazia nunca apaga nada. Telefones e e-mails novos são acrescentados, sem repetir os que o contato já tem.</p>
        </div>
      ) : null}
      {v.mode !== 'create' ? (
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={v.matchByName} onChange={(e) => set({ matchByName: e.target.checked })} />
          <span>
            <span className="font-medium">Também achar pelo nome completo</span>
            <span className="block text-[13px] text-muted">Para completar contatos que estão sem telefone e sem e-mail (por exemplo, os criados pela importação de negócios). Só vale com nome e sobrenome iguais e um único contato com esse nome; havendo dois, a linha vai para revisão.</span>
          </span>
        </label>
      ) : null}
      <fieldset className="flex flex-col gap-3 rounded-[8px] border border-line p-3">
        <legend className="px-1 text-[13px] font-medium">Etiqueta desta importação</legend>
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={v.useTag} onChange={(e) => set({ useTag: e.target.checked })} />
          Marcar os contatos novos com uma etiqueta só desta importação
        </label>
        {v.useTag ? (
          <>
            <Field label="Nome da etiqueta" value={v.tagName} maxLength={60} onChange={(e) => set({ tagName: e.target.value })}
              hint="Serve para achar e, se precisar, excluir de uma vez os contatos desta importação." className="max-w-md" />
            {v.mode !== 'create' ? (
              <label className="flex items-center gap-2.5 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={v.tagUpdated} onChange={(e) => set({ tagUpdated: e.target.checked })} />
                Colocar a etiqueta também nos contatos que já existiam e foram atualizados
              </label>
            ) : null}
          </>
        ) : null}
        <p className="text-[13px] text-muted">Com ou sem etiqueta, toda importação fica no histórico e pode ser revertida.</p>
      </fieldset>
    </div>
  );
}

export type PreviewResult = {
  total: number; mode: ContactOptions['mode'];
  counts: { create: number; update: number; skip: number; review: number; error: number; byName: number; repeated: number };
  samples: { row: number; kind: string; name: string; detail: string }[]; tagName: string | null; tagExists: boolean;
};

const KIND: Record<string, string> = { create: 'Novo', update: 'Atualizar', skip: 'Ignorar', review: 'Revisar', error: 'Erro' };

/** Prévia: o que vai acontecer, antes de gravar qualquer coisa. */
export function ImportPreview({ preview: p, total, busy, error, onBack, onConfirm }: {
  preview: PreviewResult; total: number; busy: boolean; error: string | null; onBack: () => void; onConfirm: () => void;
}) {
  const c = p.counts;
  const items: [string, number, string, string][] = [
    ['Contatos novos', c.create, 'text-ok', 'serão criados'],
    ['Serão atualizados', c.update, '', c.byName ? `${c.byName} achados pelo nome` : 'se tiverem dado novo'],
    ['Ignorados', c.skip, 'text-warn', p.mode === 'create' ? 'já existem' : p.mode === 'update' ? 'não encontrados' : ''],
    ['Possíveis duplicidades', c.review, 'text-warn', 'esperam a sua revisão'],
    ['Com erro', c.error, 'text-bad', 'não entram'],
  ];
  return (
    <Panel title="3. Confira antes de importar" description={`${total.toLocaleString('pt-BR')} linhas na planilha. Nada foi gravado ainda.`}>
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {items.map(([l, n, cls, sub]) => (
            <div key={l} className="rounded-[8px] border border-line p-3">
              <dt className="text-[12px] text-muted">{l}</dt>
              <dd className={`text-xl font-semibold tabular-nums ${cls}`}>{n.toLocaleString('pt-BR')}</dd>
              {sub ? <dd className="text-[12px] text-muted">{sub}</dd> : null}
            </div>
          ))}
        </dl>
        {c.repeated ? <p className="text-[13px] text-muted">{c.repeated.toLocaleString('pt-BR')} linha(s) repetem um contato da própria planilha: viram um contato só.</p> : null}
        <p className="text-[13px]">{p.tagName
          ? <>Etiqueta: <strong>{p.tagName}</strong>{p.tagExists ? ' (já existe; os contatos novos também vão recebê-la)' : ' (será criada)'}.</>
          : 'Sem etiqueta exclusiva (a importação continua no histórico e pode ser revertida).'}</p>
        {p.samples.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm" aria-label="Exemplos do que vai acontecer">
              <thead><tr className="border-b border-line text-[12px] text-muted"><th scope="col" className="py-2 pr-3 font-medium">Linha</th><th scope="col" className="py-2 pr-3 font-medium">Contato</th><th scope="col" className="py-2 pr-3 font-medium">O que acontece</th><th scope="col" className="py-2 font-medium">Detalhe</th></tr></thead>
              <tbody>
                {p.samples.slice(0, 30).map((s) => (
                  <tr key={`${s.kind}-${s.row}`} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3 tabular-nums">{s.row}</td><td className="py-2 pr-3">{s.name || '—'}</td>
                    <td className="py-2 pr-3">{KIND[s.kind] ?? s.kind}</td><td className="py-2 text-[13px] text-muted">{s.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="ghost" onClick={onBack}>Voltar e ajustar</Button>
          <Button loading={busy} onClick={onConfirm}>Importar {total.toLocaleString('pt-BR')} linhas</Button>
        </div>
      </div>
    </Panel>
  );
}

type Candidate = { id: string; name: string; emails: string[]; phones: string[]; deals: number; createdAt: string };
type ReviewRow = { row: number; reason: string; record: Record<string, string>; candidates: Candidate[] };

/** Linhas em dúvida: escolher qual contato atualizar, criar um novo ou ignorar. */
export function ImportReview({ importId, onChange }: { importId: string; onChange: () => void }) {
  const rows = useLoad(() => api<ReviewRow[]>('GET', `/api/v1/imports/${importId}/review`), [importId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function decide(row: number, action: 'update' | 'create' | 'skip', contactId?: string) {
    setBusy(`${row}`);
    setErr(null);
    try {
      await api('POST', `/api/v1/imports/${importId}/review/${row}`, { action, contactId: contactId ?? null });
      await rows.reload();
      onChange();
    } catch (e) {
      setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível salvar.');
    } finally {
      setBusy(null);
    }
  }
  if (rows.error) return <LoadError error={rows.error} retry={rows.reload} />;
  if (!rows.data) return <Loading />;
  if (!rows.data.length) return null;
  const show = (r: Record<string, string>) => [r.fullName ?? [r.firstName, r.lastName].filter(Boolean).join(' '), r.email, r.phone].filter(Boolean).join(' · ');
  return (
    <section aria-labelledby="revisar" className="flex flex-col gap-3 rounded-[8px] border border-line-strong p-3">
      <h3 id="revisar" className="font-semibold">Revisar possíveis duplicidades ({rows.data.length})</h3>
      <p className="text-[13px] text-muted">Estas linhas podiam ser de mais de um contato. Escolha qual atualizar, crie um novo ou ignore.</p>
      {err ? <Alert tone="error">{err}</Alert> : null}
      <ul className="flex flex-col gap-3">
        {rows.data.map((r) => (
          <li key={r.row} className="flex flex-col gap-2 rounded-[8px] border border-line p-3">
            <p className="text-sm"><span className="font-medium">Linha {r.row}:</span> {show(r.record)}</p>
            <p className="text-[13px] text-warn">{r.reason}</p>
            <div className="grid gap-2 md:grid-cols-2">
              {r.candidates.map((c) => (
                <div key={c.id} className="flex flex-col gap-1 rounded-[6px] bg-surface-2 p-2 text-[13px]">
                  <Link href={`/contatos/${c.id}`} target="_blank" className="font-medium text-accent hover:underline">{c.name}</Link>
                  <span className="text-muted">{[...c.emails, ...c.phones].join(' · ') || 'sem e-mail e telefone'}{c.deals ? ` · ${c.deals} negócio(s)` : ''}</span>
                  <Button variant="secondary" loading={busy === `${r.row}`} onClick={() => decide(r.row, 'update', c.id)}>Atualizar este</Button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" disabled={!!busy} onClick={() => decide(r.row, 'create')}>Criar contato novo</Button>
              <Button variant="ghost" disabled={!!busy} onClick={() => decide(r.row, 'skip')}>Ignorar a linha</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type RevertJob = {
  id: string; status: string; tagName: string | null; revertedAt: string | null; revertedBy: string | null; conflicts: number;
  revertReport: { removed: number; restored: number; conflicts: number; untouched: number; errors: number } | null;
};
type Summary = { created: number; updated: number; untouched: number; errors: number; canRevert: boolean };
type Conflict = { id: string; contactId: string; action: 'created' | 'updated'; name: string; row: number | null;
  conflict: { kind: string; reason: string; fields?: { field: string; before: unknown; after: unknown; current: unknown }[] } };

const FIELD: Record<string, string> = {
  first_name: 'Nome', last_name: 'Sobrenome', job_title: 'Cargo', tax_id: 'CPF / CNPJ', birth_day: 'Aniversário (dia)', birth_month: 'Aniversário (mês)',
  birth_year: 'Aniversário (ano)', organization_id: 'Organização', owner_membership_id: 'Responsável', 'address.city': 'Cidade', 'address.state': 'UF',
};
const fieldName = (f: string) => FIELD[f] ?? (f.startsWith('custom.') ? f.slice(7) : f);
const val = (v: unknown) => (v === null || v === undefined || v === '' ? '(vazio)' : Array.isArray(v) ? v.join(', ') : String(v));

/** Reverter a importação: resumo, confirmação, relatório e conflitos. */
export function RevertImport({ job, onChange }: { job: RevertJob; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const conflicts = useLoad(() => (job.revertedAt && job.conflicts ? api<Conflict[]>('GET', `/api/v1/imports/${job.id}/conflicts`) : Promise.resolve([])), [job.id, job.revertedAt, job.conflicts]);

  async function ask() {
    setErr(null);
    setOk(false);
    try {
      setSummary(await api<Summary>('GET', `/api/v1/imports/${job.id}/revert`));
      setOpen(true);
    } catch (e) {
      setErr(e instanceof ApiError ? e.title : 'Não foi possível carregar o resumo.');
    }
  }
  async function go() {
    setBusy(true);
    setErr(null);
    try {
      await api('POST', `/api/v1/imports/${job.id}/revert`, { confirm: true });
      setOpen(false);
      onChange();
    } catch (e) {
      setErr(e instanceof ApiError ? e.title : 'Não foi possível reverter.');
    } finally {
      setBusy(false);
    }
  }
  async function resolve(c: Conflict, action: 'restore' | 'keep') {
    setErr(null);
    try {
      await api('POST', `/api/v1/imports/${job.id}/conflicts/${c.id}`, { action });
      await conflicts.reload();
      onChange();
    } catch (e) {
      setErr(e instanceof ApiError ? e.title : 'Não foi possível salvar.');
    }
  }

  const r = job.revertReport;
  let body: ReactNode;
  if (job.revertedAt && r) {
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-sm">Revertida em {fmtDateTime.format(new Date(job.revertedAt))}{job.revertedBy ? ` por ${job.revertedBy}` : ''}.</p>
        <ul className="grid gap-1 text-[13px] sm:grid-cols-2">
          <li><strong>{r.removed}</strong> contato(s) criado(s) foram para a lixeira (dá para restaurar em <Link href="/contatos/lote" className="text-accent hover:underline">Contatos › Gerenciar em lote</Link>)</li>
          <li><strong>{r.restored}</strong> contato(s) atualizado(s) voltaram ao que eram</li>
          <li><strong>{r.untouched}</strong> linha(s) sem alteração ou ignoradas não foram mexidas</li>
          <li><strong>{r.conflicts}</strong> conflito(s) para revisar{r.errors ? ` · ${r.errors} linha(s) com erro não tinham mudado nada` : ''}</li>
        </ul>
        {conflicts.data?.length ? (
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">Conflitos: mudaram depois da importação</h4>
            <p className="text-[13px] text-muted">Estes contatos foram alterados depois (à mão ou por outra integração). Nada foi sobrescrito: decida um por um.</p>
            <ul className="flex flex-col gap-2">
              {conflicts.data.map((c) => (
                <li key={c.id} className="flex flex-col gap-2 rounded-[8px] border border-line p-3 text-[13px]">
                  <p><Link href={`/contatos/${c.contactId}`} className="font-medium text-accent hover:underline">{c.name}</Link>{c.row ? ` · linha ${c.row}` : ''} · {c.conflict.reason}</p>
                  {c.conflict.fields?.length ? (
                    <table className="w-full text-left" aria-label={`Valores de ${c.name}`}>
                      <thead><tr className="text-[12px] text-muted"><th scope="col" className="pr-3 font-medium">Campo</th><th scope="col" className="pr-3 font-medium">Antes da importação</th><th scope="col" className="pr-3 font-medium">A importação gravou</th><th scope="col" className="font-medium">Agora</th></tr></thead>
                      <tbody>{c.conflict.fields.map((f) => (
                        <tr key={f.field}><td className="pr-3">{fieldName(f.field)}</td><td className="pr-3">{val(f.before)}</td><td className="pr-3">{val(f.after)}</td><td>{val(f.current)}</td></tr>
                      ))}</tbody>
                    </table>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => resolve(c, 'restore')}>{c.action === 'created' ? 'Excluir mesmo assim' : 'Voltar ao valor de antes'}</Button>
                    <Button variant="ghost" onClick={() => resolve(c, 'keep')}>Manter como está agora</Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  } else if (['done', 'canceled', 'failed'].includes(job.status)) {
    body = (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted">Desfaz só o que esta importação fez: os contatos criados vão para a lixeira e os atualizados voltam ao que eram. O que mudou depois não é sobrescrito.</p>
        <Button variant="secondary" onClick={ask}><RotateCcw size={16} aria-hidden />Reverter importação</Button>
      </div>
    );
  } else return null;

  return (
    <section aria-labelledby="reverter" className="flex flex-col gap-3 border-t border-line pt-4">
      <h3 id="reverter" className="font-semibold">Reverter importação</h3>
      {err && !open ? <Alert tone="error">{err}</Alert> : null}
      {body}
      <Dialog open={open} onClose={() => setOpen(false)} title="Reverter importação" description={job.tagName ?? undefined}>
        {summary ? (
          <div className="flex flex-col gap-4">
            {err ? <Alert tone="error">{err}</Alert> : null}
            <ul className="flex flex-col gap-1 text-sm">
              <li><strong>{summary.created}</strong> contato(s) criado(s) serão removidos (vão para a lixeira)</li>
              <li><strong>{summary.updated}</strong> contato(s) atualizado(s) serão restaurados</li>
              <li><strong>{summary.untouched}</strong> linha(s) ignoradas ou sem alteração permanecem intactas</li>
            </ul>
            <p className="text-[13px] text-muted">Contato que mudou depois da importação (ou já tem negócio ou conversa) não é mexido: vira um conflito para você decidir. Uma importação revertida não pode ser revertida de novo.</p>
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={ok} onChange={(e) => setOk(e.target.checked)} />
              Entendi e quero reverter esta importação
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button variant="danger" loading={busy} disabled={!ok || !summary.canRevert} onClick={go}>Reverter</Button>
            </div>
          </div>
        ) : <Loading />}
      </Dialog>
    </section>
  );
}
