'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, api } from '@/lib/api';
import { moneyInput, parseMoney, REQUIRED_LABEL, type Contact, type Deal, type Pipeline, type Stage } from '@/lib/crm';
import { useLoad } from '@/lib/use-load';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Field } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { useFields, useReasons } from './data';
import { CustomFieldInputs } from './custom-fields';
import { useSession } from '@/components/shell/session';
import type { FieldDef } from '@/lib/crm';

type StageFields = { valueCents?: number; custom?: Record<string, unknown>; contactBirthday?: { day: number; month: number; year: number | null } };

type Pending = { dealId: string; title: string; to: Stage; resolve: (d: Deal | null) => void };

/**
 * Mover negócio de etapa. Ganho e perda pedem motivo; se a etapa exigir campos
 * que faltam, a API recusa e a mensagem diz quais são.
 */
export function useMoveDeal(): { move: (dealId: string, title: string, to: Stage) => Promise<Deal | null>; dialog: ReactNode; error: string | null; clearError: () => void } {
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call(dealId: string, to: Stage, extra: { reasonId?: string | null; note?: string | null; closedAt?: string | null; fields?: StageFields } = {}): Promise<Deal> {
    return api<Deal>('POST', `/api/v1/deals/${dealId}/move`, { stageId: to.id, ...extra });
  }

  function explain(e: unknown, to: Stage): string {
    if (e instanceof ApiError) {
      if (e.type === 'stage-requirements') return `${e.title} ${e.errors.map((x) => x.message).join(' ')}`;
      if (e.type === 'transition-not-allowed') return `Este funil não permite ir direto para "${to.name}".`;
      return e.title;
    }
    return 'Não foi possível mover o negócio.';
  }

  async function move(dealId: string, title: string, to: Stage): Promise<Deal | null> {
    setError(null);
    if (to.kind !== 'open') {
      return new Promise((resolve) => setPending({ dealId, title, to, resolve }));
    }
    try {
      return await call(dealId, to);
    } catch (e) {
      setError(explain(e, to));
      return null;
    }
  }

  const dialog = (
    <Dialog open={!!pending} onClose={() => { pending?.resolve(null); setPending(null); }}
      title={pending?.to.kind === 'won' ? 'Marcar como ganho' : 'Marcar como perdido'} description={pending?.title}>
      {pending ? <OutcomeForm pending={pending} onDone={(d) => { pending.resolve(d); setPending(null); }}
        submit={(extra) => call(pending.dealId, pending.to, extra)} explain={(e) => explain(e, pending.to)} /> : null}
    </Dialog>
  );
  return { move, dialog, error, clearError: () => setError(null) };
}

/** Valor guardado de uma opção nova: o rótulo sem acento, em minúsculas. */
function optionValue(label: string): string {
  return label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'opcao';
}

/**
 * Administrador: cadastrar uma opção nova na lista (ex.: outra administradora)
 * sem sair da janela; campo de texto pode virar lista de opções.
 */
function OptionAdder({ def, onSaved }: { def: FieldDef; onSaved: (value: string | null) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      if (def.type === 'text') {
        await api('PATCH', `/api/v1/custom-fields/${def.id}`, { type: 'select' });
        await onSaved(null);
      } else {
        const l = label.trim();
        const value = def.options.find((o) => o.label.toLowerCase() === l.toLowerCase())?.value ?? optionValue(l);
        if (!def.options.some((o) => o.value === value)) {
          await api('PATCH', `/api/v1/custom-fields/${def.id}`, { options: [...def.options, { value, label: l }] });
        }
        await onSaved(value);
        setLabel('');
      }
      setOpen(false);
    } catch (e) {
      setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }
  if (def.type === 'text') {
    return (
      <span className="inline-flex items-center gap-1">
        <button type="button" disabled={busy} onClick={save} aria-label={`Transformar ${def.label} em lista de opções`} className="font-medium text-accent hover:underline">{def.label}</button>
        {err ? <span className="text-bad">{err}</span> : null}
      </span>
    );
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="self-start text-[13px] font-medium text-accent hover:underline">+ Cadastrar opção em {def.label}</button>;
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label={`Nova opção de ${def.label}`} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} className="min-w-48 flex-1" />
      <Button type="button" variant="secondary" loading={busy} disabled={!label.trim()} onClick={save}>Cadastrar</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      {err ? <p className="w-full text-[13px] text-bad">{err}</p> : null}
    </div>
  );
}

/** "15/03/1980" ou "15/03" → aniversário (ou null se inválido). */
export function parseBirthday(s: string): { day: number; month: number; year: number | null } | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?\s*$/.exec(s);
  if (!m) return null;
  const day = Number(m[1]); const month = Number(m[2]); const year = m[3] ? Number(m[3]) : null;
  const d = new Date(year ?? 2000, month - 1, day);
  return d.getMonth() === month - 1 && d.getDate() === day && (year === null || (year >= 1900 && year <= new Date().getFullYear())) ? { day, month, year } : null;
}

function OutcomeForm({ pending, submit, onDone, explain }: {
  pending: Pending; submit: (x: { reasonId: string | null; note: string | null; closedAt: string | null; fields?: StageFields }) => Promise<Deal>; onDone: (d: Deal | null) => void; explain: (e: unknown) => string;
}) {
  const required = pending.to.requiredFields ?? [];
  const needs = required.filter((f) => f !== 'closed_at');
  const { data: defs, refresh: refreshDefs } = useFields('deal');
  const { can } = useSession();
  // Dados atuais do negócio (e do contato, para o aniversário) quando a etapa exige campos.
  const loaded = useLoad(async () => {
    if (!needs.length) return null;
    const deal = await api<Deal>('GET', `/api/v1/deals/${pending.dealId}`);
    const contact = deal.contact && required.includes('contact_birthday') ? await api<Contact>('GET', `/api/v1/contacts/${deal.contact.id}`) : null;
    return { deal, contact };
  }, [pending.dealId]);
  const [value, setValue] = useState<string | null>(null);
  const [custom, setCustom] = useState<Record<string, unknown> | null>(null);
  const [birthday, setBirthday] = useState<string | null>(null);
  const deal = loaded.data?.deal;
  const contact = loaded.data?.contact;
  const reqKeys = required.filter((f) => f.startsWith('custom.')).map((f) => f.slice(7));
  const reqDefs = (defs ?? []).filter((d) => reqKeys.includes(d.key)).map((d) => ({ ...d, required: true }));
  const valueStr = value ?? (deal && deal.valueCents > 0 ? moneyInput(deal.valueCents) : '');
  const customVal = custom ?? Object.fromEntries(reqKeys.map((k) => [k, deal?.custom?.[k] ?? null]));
  const bday = birthday ?? (contact?.birthday ? `${String(contact.birthday.day).padStart(2, '0')}/${String(contact.birthday.month).padStart(2, '0')}${contact.birthday.year ? `/${contact.birthday.year}` : ''}` : '');
  const { data: reasons } = useReasons();
  const list = (reasons ?? []).filter((r) => r.kind === pending.to.kind && r.active);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const today = localDay();
  const [closedAt, setClosedAt] = useState(today);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const needsReason = pending.to.kind === 'lost' && list.length > 0;

  async function go(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    // Campos que a etapa exige: confere antes de mandar.
    const fields: StageFields = {};
    const missing: string[] = [];
    if (required.includes('value')) {
      const c = parseMoney(valueStr);
      if (!c || c <= 0) missing.push('o valor da venda'); else fields.valueCents = c;
    }
    if (reqKeys.length) {
      fields.custom = Object.fromEntries(reqKeys.map((k) => [k, customVal[k] ?? null]));
      for (const d of reqDefs) {
        const v = customVal[d.key];
        if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) missing.push(d.label);
      }
    }
    if (required.includes('contact_birthday')) {
      if (!deal?.contact) missing.push('o contato do negócio (para o aniversário)');
      else {
        const b = parseBirthday(bday);
        if (!b) missing.push('o aniversário do cliente (dia/mês ou dia/mês/ano)'); else fields.contactBirthday = b;
      }
    }
    if (required.includes('closed_at') && !closedAt) missing.push('a data do fechamento');
    if (missing.length) { setErr(`Preencha ${missing.join(', ')}.`); return; }
    setBusy(true);
    try {
      onDone(await submit({
        reasonId: reason || null, note: note || null,
        closedAt: closedAt && (closedAt !== today || required.includes('closed_at')) ? closedAt : null,
        ...(Object.keys(fields).length ? { fields } : {}),
      }));
    } catch (e2) {
      setErr(explain(e2));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={go} className="flex flex-col gap-4">
      {err ? <Alert tone="error">{err}</Alert> : null}
      {list.length ? (
        <Select label={pending.to.kind === 'won' ? 'Motivo do ganho (opcional)' : 'Motivo da perda'} value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">{needsReason ? 'Escolha o motivo' : '—'}</option>
          {list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
      ) : null}
      {needs.length ? (
        loaded.error ? <Alert tone="error">Não foi possível carregar o negócio.</Alert> : !loaded.data ? <p className="text-[13px] text-muted">Carregando os campos…</p> : (
          <fieldset className="flex flex-col gap-4 rounded-[8px] border border-line p-3">
            <legend className="px-1 text-[13px] font-medium">Obrigatório para {pending.to.kind === 'won' ? 'marcar como ganho' : 'marcar como perdido'}</legend>
            {required.includes('value') ? <Field label="Valor da venda *" inputMode="decimal" value={valueStr} placeholder="0,00" onChange={(e) => setValue(e.target.value)} /> : null}
            {reqDefs.length ? <CustomFieldInputs defs={reqDefs} value={customVal} onChange={setCustom} /> : null}
            {can('pipelines:admin') ? reqDefs.filter((d) => d.type === 'select').map((d) => (
              <OptionAdder key={d.id} def={d} onSaved={async (value) => { await refreshDefs(); if (value) setCustom({ ...customVal, [d.key]: value }); }} />
            )) : null}
            {can('pipelines:admin') && reqDefs.some((d) => d.type === 'text') ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                <span>Transformar em lista para escolher:</span>
                {reqDefs.filter((d) => d.type === 'text').map((d) => <OptionAdder key={d.id} def={d} onSaved={async () => { await refreshDefs(); }} />)}
              </div>
            ) : null}
            {required.includes('contact_birthday') ? (deal?.contact
              ? <Field label={`Aniversário de ${deal.contact.name} *`} value={bday} placeholder="dd/mm/aaaa" onChange={(e) => setBirthday(e.target.value)} hint="Fica no cadastro do contato. O ano é opcional (dd/mm)." />
              : <Alert tone="warning">Este negócio não tem contato: vincule o contato para informar o aniversário.</Alert>) : null}
            {needs.filter((f) => !['value', 'contact_birthday'].includes(f) && !f.startsWith('custom.')).length
              ? <p className="text-[13px] text-muted">Também exige: {needs.filter((f) => !['value', 'contact_birthday'].includes(f) && !f.startsWith('custom.')).map((f) => REQUIRED_LABEL[f] ?? f).join(', ')} (preencha no negócio).</p> : null}
          </fieldset>
        )
      ) : null}
      <Field label={required.includes('closed_at') ? 'Data do fechamento *' : 'Data do fechamento'} type="date" value={closedAt} max={today} onChange={(e) => setClosedAt(e.target.value)}
        hint="Fechou antes (negócio antigo ou importado)? Escolha a data real: relatórios e metas contam no mês certo." />
      <Textarea label="Observação (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => onDone(null)}>Cancelar</Button>
        <Button type="submit" loading={busy} disabled={needsReason && !reason}>{pending.to.kind === 'won' ? 'Marcar como ganho' : 'Marcar como perdido'}</Button>
      </div>
    </form>
  );
}

/** Hoje (AAAA-MM-DD) no horário local. */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Corrige a data em que um negócio ganho ou perdido fechou. */
export function ClosedAtDialog({ deal, onClose, onDone }: { deal: Deal; onClose: () => void; onDone: (d: Deal) => void }) {
  const today = localDay();
  const [day, setDay] = useState(deal.closedAt ? localDay(new Date(deal.closedAt)) : today);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      onDone(await api<Deal>('PATCH', `/api/v1/deals/${deal.id}/closed-at`, { closedAt: day }));
    } catch (e2) {
      setErr(e2 instanceof ApiError ? (e2.errors[0]?.message ?? e2.title) : 'Não foi possível salvar.');
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Data do fechamento" description={deal.title}>
      <form onSubmit={go} className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label={deal.status === 'won' ? 'Ganho em' : 'Perdido em'} type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)}
          hint="Relatórios, metas e o pós-venda passam a contar a partir desta data." />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={!day}>Salvar</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Transferir o negócio para outro funil, já na etapa escolhida. */
export function TransferDealDialog({ open, deal, pipelines, onClose, onDone }: {
  open: boolean; deal: Deal; pipelines: Pipeline[]; onClose: () => void; onDone: (d: Deal) => void;
}) {
  const targets = pipelines.filter((p) => !p.archived && p.id !== deal.pipeline.id);
  const [pipelineId, setPipelineId] = useState('');
  const [stageId, setStageId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const target = targets.find((p) => p.id === pipelineId) ?? null;
  const stages = (target?.stages ?? []).filter((s) => s.kind === 'open');
  function pick(id: string) {
    setPipelineId(id);
    setStageId(targets.find((p) => p.id === id)?.stages.find((s) => s.kind === 'open')?.id ?? '');
  }
  async function go(e: FormEvent) {
    e.preventDefault();
    if (!pipelineId || !stageId) return;
    setBusy(true);
    setErr(null);
    try {
      onDone(await api<Deal>('POST', `/api/v1/deals/${deal.id}/move`, { pipelineId, stageId }));
      setPipelineId(''); setStageId('');
    } catch (e2) {
      setErr(e2 instanceof ApiError ? (e2.type === 'stage-requirements' ? `${e2.title} ${e2.errors.map((x) => x.message).join(' ')}` : e2.title) : 'Não foi possível transferir.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Transferir para outro funil" description={deal.title}>
      <form onSubmit={go} className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err}</Alert> : null}
        {!targets.length ? <Alert tone="info">Não há outro funil ativo. Crie um em Configurações › Funis.</Alert> : null}
        <p className="text-[13px] text-muted">Hoje em <strong className="text-ink">{deal.pipeline.name}</strong> › {deal.stage.name}. O histórico, as atividades e os arquivos vão junto.</p>
        <Select label="Funil de destino" value={pipelineId} onChange={(e) => pick(e.target.value)}>
          <option value="">Escolha o funil</option>
          {targets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select label="Etapa" value={stageId} onChange={(e) => setStageId(e.target.value)} disabled={!target}>
          {!target ? <option value="">Escolha o funil primeiro</option> : null}
          {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        {deal.status !== 'open' ? <p className="text-[13px] text-muted">O negócio está {deal.status === 'won' ? 'ganho' : 'perdido'}: ao transferir, ele volta a ficar em andamento.</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={!pipelineId || !stageId}>Transferir</Button>
        </div>
      </form>
    </Dialog>
  );
}
