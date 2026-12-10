'use client';
// Construtor de condições (E/OU, grupos): o mesmo formato de regra do WTA Forms.
import { useId, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { BR, E, qTitle, SmallButton, type Ctx } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const sel = 'h-9 w-full rounded-[6px] border border-line bg-surface px-2 text-[13px] text-ink';

type Opts = { fields: any[]; score?: boolean; qualified?: boolean; nested?: boolean; onRemove?: () => void };

export function CondBuilder({ group, ctx, ...opts }: { group: any; ctx: Ctx } & Opts) {
  const id = useId();
  group.items = group.items || [];
  const defaultCond = () => {
    const q = opts.fields[opts.fields.length - 1];
    if (!q) return opts.score ? { q: '@score', cmp: 'gte', value: 50 } : { q: '@qualified', cmp: 'eq', value: true };
    return { q: q.id, cmp: E.operatorsFor(q)[0], value: E.hasOptions(q) || q.type === 'state' ? [] : '' };
  };
  return (
    <div className={`flex flex-col gap-2 rounded-[8px] border border-line p-3 ${opts.nested ? 'bg-surface-2' : 'bg-surface'}`}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span>{opts.nested ? 'Grupo:' : 'Quando'}</span>
        <select aria-label="Tipo de combinação" id={id} className="h-8 rounded-[6px] border border-line bg-surface px-2 text-[13px] font-semibold" value={group.op === 'or' ? 'or' : 'and'}
          onChange={(e) => { group.op = e.target.value; ctx.changed(); }}>
          <option value="and">TODAS</option>
          <option value="or">QUALQUER UMA</option>
        </select>
        <span>destas condições forem verdadeiras</span>
        <div className="flex-1" />
        {opts.onRemove ? <SmallButton tone="ghost" label="Remover grupo" onClick={opts.onRemove}><X size={14} aria-hidden /></SmallButton> : null}
      </div>
      {!group.items.length ? <p className="text-[12px] text-muted">Nenhuma condição ainda.</p> : null}
      {group.items.map((it: any, i: number) => (
        <div key={i} className="flex flex-col gap-2">
          {i > 0 ? <span className="text-[12px] font-semibold uppercase text-muted">{group.op === 'or' ? 'ou' : 'e'}</span> : null}
          {it.items
            ? <CondBuilder group={it} ctx={ctx} {...opts} nested onRemove={() => { group.items.splice(i, 1); ctx.changed(); }} />
            : <CondRow c={it} ctx={ctx} opts={opts} onRemove={() => { group.items.splice(i, 1); ctx.changed(); }} />}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <SmallButton onClick={() => { group.items.push(defaultCond()); ctx.changed(); }}><Plus size={14} aria-hidden />Condição</SmallButton>
        {!opts.nested ? (
          <SmallButton tone="ghost" onClick={() => { group.items.push({ op: group.op === 'or' ? 'and' : 'or', items: [defaultCond()] }); ctx.changed(); }}>
            <Plus size={14} aria-hidden />Grupo ({group.op === 'or' ? 'E' : 'OU'})
          </SmallButton>
        ) : null}
      </div>
    </div>
  );
}

function Chips({ list, c, ctx }: { list: [string, string][]; c: any; ctx: Ctx }) {
  if (!Array.isArray(c.value)) c.value = c.value ? [c.value] : [];
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Valores">
      {list.map(([v, l]) => {
        const on = c.value.includes(v);
        return (
          <button key={v} type="button" aria-pressed={on} title={l}
            onClick={() => { const i = c.value.indexOf(v); if (i >= 0) c.value.splice(i, 1); else c.value.push(v); ctx.changed(); }}
            className={`h-7 max-w-[240px] truncate rounded-full border px-2.5 text-[12px] ${on ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface hover:bg-surface-2'}`}>
            {l}
          </button>
        );
      })}
    </div>
  );
}

function CondRow({ c, ctx, opts, onRemove }: { c: any; ctx: Ctx; opts: Opts; onRemove: () => void }) {
  const fields = opts.fields;
  if (!c.q) c.q = fields[0]?.id ?? (opts.score ? '@score' : '@qualified');
  const q = fields.find((x) => x.id === c.q);
  const ops: string[] = E.operatorsFor(c.q && String(c.q).startsWith('@') ? c.q : q);
  if (!ops.includes(c.cmp)) c.cmp = ops[0];
  const list = ['in', 'not_in'].includes(c.cmp);
  const states: [string, string][] = BR.STATES.map((s: any) => [s.uf, s.uf]).concat([['EX', 'Exterior']]);
  let value: ReactNode = null;
  if (c.cmp === 'answered' || c.cmp === 'not_answered') value = null;
  else if (c.q === '@qualified') {
    value = (
      <select aria-label="Valor" className={sel} value={c.value === false ? 'false' : 'true'} onChange={(e) => { c.value = e.target.value === 'true'; ctx.changed(); }}>
        <option value="true">Sim</option><option value="false">Não</option>
      </select>
    );
  } else if (q && E.hasOptions(q) && list) value = <Chips list={(q.options || []).map((o: any) => [o.id, o.label])} c={c} ctx={ctx} />;
  else if (q && q.type === 'state' && list) value = <Chips list={states} c={c} ctx={ctx} />;
  else if (q && q.type === 'contact') {
    if (!c.field && q.fields?.[0]) c.field = q.fields[0].key;
    const stateField = (q.fields || []).find((f: any) => f.key === c.field && f.type === 'state');
    value = (
      <div className="flex flex-col gap-1.5">
        <select aria-label="Campo" className={sel} value={c.field ?? ''} onChange={(e) => { c.field = e.target.value; ctx.changed(); }}>
          {(q.fields || []).map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
        {list && stateField ? <Chips list={states} c={c} ctx={ctx} />
          : <input aria-label="Valor" className={sel} placeholder="valor" value={c.value ?? ''} onChange={(e) => { c.value = e.target.value; ctx.changed(); }} />}
      </div>
    );
  } else {
    const numeric = ['gt', 'gte', 'lt', 'lte'].includes(c.cmp);
    value = (
      <div className="flex flex-col gap-1">
        <input aria-label="Valor" type={numeric || (q && E.hasOptions(q)) ? 'number' : 'text'} className={sel} placeholder={q && E.hasOptions(q) ? 'valor numérico' : 'valor'}
          value={Array.isArray(c.value) ? '' : c.value ?? ''} onChange={(e) => { c.value = e.target.value; ctx.changed(); }} />
        {q && E.hasOptions(q) ? <span className="text-[11px] text-muted">Compara com o campo &ldquo;valor&rdquo; das opções.</span> : null}
      </div>
    );
  }
  return (
    <div className="grid items-start gap-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_auto]">
      <select aria-label="Pergunta" className={sel} value={c.q}
        onChange={(e) => {
          c.q = e.target.value;
          const nq = fields.find((x) => x.id === c.q);
          c.cmp = E.operatorsFor(String(c.q).startsWith('@') ? c.q : nq)[0];
          c.value = c.q === '@qualified' ? true : nq && (E.hasOptions(nq) || nq.type === 'state') ? [] : '';
          delete c.field;
          ctx.changed();
        }}>
        {fields.map((x) => <option key={x.id} value={x.id}>{qTitle(ctx.cfg, x)}</option>)}
        {opts.score ? <option value="@score">★ Pontuação total</option> : null}
        {opts.qualified ? <option value="@qualified">✓ Lead qualificado</option> : null}
      </select>
      <select aria-label="Comparação" className={sel} value={c.cmp}
        onChange={(e) => {
          const was = ['in', 'not_in'].includes(c.cmp);
          c.cmp = e.target.value;
          if (was !== ['in', 'not_in'].includes(c.cmp)) c.value = ['in', 'not_in'].includes(c.cmp) ? [] : '';
          ctx.changed();
        }}>
        {ops.map((o) => <option key={o} value={o}>{c.q === '@qualified' ? 'é' : E.OPERATOR_LABELS[o]}</option>)}
      </select>
      <div>{value}</div>
      <SmallButton tone="ghost" label="Remover condição" onClick={onRemove}><X size={14} aria-hidden /></SmallButton>
    </div>
  );
}
