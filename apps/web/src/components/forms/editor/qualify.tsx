'use client';
// Aba Qualificação: regra de lead qualificado, momento do evento, pontuação por resposta, faixas e simulador.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { CondBuilder } from './conditions';
import { BR, Box, E, qTitle, SelectIn, SmallButton, Toggle, type Ctx } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function QualifyTab({ ctx }: { ctx: Ctx }) {
  const c = ctx.cfg;
  c.scoring = c.scoring || { enabled: false, classes: [] };
  c.scoring.classes = c.scoring.classes || [];
  c.qualification = c.qualification || { enabled: false, rule: { op: 'and', items: [] } };
  if (!c.qualification.rule) c.qualification.rule = { op: 'and', items: [] };
  if (!c.qualification.timing) c.qualification.timing = 'complete';
  const choiceQs = c.questions.filter((q: any) => E.hasOptions(q));
  const max = choiceQs.reduce((s: number, q: any) => s + (q.type === 'multiple'
    ? (q.options || []).reduce((a: number, o: any) => a + Math.max(0, Number(o.points) || 0), 0)
    : Math.max(0, ...(q.options || []).map((o: any) => Number(o.points) || 0))), 0);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,1fr)]">
      <div className="flex flex-col gap-4">
        <Box title="Regra de lead qualificado" aside={<Toggle obj={c.qualification} k="enabled" label="Ativa" ctx={ctx} />}>
          <p className="text-[13px] text-muted">Quando verdadeira, o lead fica &ldquo;qualificado&rdquo;, dispara o evento, muda de etapa no CRM e pode ir para a tela de agendamento.</p>
          {c.qualification.enabled ? (
            <>
              <SelectIn obj={c.qualification} k="timing" label="Quando disparar o Lead Qualificado" ctx={ctx}
                options={[['complete', 'Só quando terminar o formulário (recomendado)'], ['asap', 'Assim que a regra for atendida, mesmo no meio']]}
                hint="O evento de Lead sempre sai assim que a pessoa informa nome e WhatsApp. O de Lead Qualificado só para quem se enquadra na regra." />
              <CondBuilder group={c.qualification.rule} ctx={ctx} fields={c.questions.filter((q: any) => q.type !== 'statement')} score />
              <p className="text-[12px] text-muted">Dica: misture respostas e pontuação. Ex.: parcela a partir de R$1.000 OU reserva a partir de R$50 mil, E prazo diferente de &ldquo;apenas pesquisando&rdquo;.</p>
            </>
          ) : null}
        </Box>
        <Box title="Pontuação das respostas" aside={<Toggle obj={c.scoring} k="enabled" label="Ativa" ctx={ctx} />}>
          <p className="text-[13px] text-muted">Pontuação máxima possível: {max} pontos.</p>
          {c.scoring.enabled ? (
            <div className="flex flex-col gap-4">
              {choiceQs.map((q: any) => (
                <div key={q.id} className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold">{qTitle(c, q)}</span>
                  {(q.options || []).map((o: any) => (
                    <label key={o.id} className="grid grid-cols-[minmax(0,1fr)_90px] items-center gap-2 text-[13px]">
                      <span>{o.label}</span>
                      <input type="number" aria-label={`Pontos: ${o.label}`} className="h-8 rounded-[6px] border border-line bg-surface px-2" value={o.points ?? 0}
                        onChange={(e) => { o.points = e.target.value === '' ? 0 : Number(e.target.value); ctx.changed(); }} />
                    </label>
                  ))}
                </div>
              ))}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold">Faixas por pontuação</span>
                {c.scoring.classes.map((k: any, i: number) => (
                  <div key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
                    <input type="color" aria-label={`Cor da faixa ${k.label || i + 1}`} value={/^#[0-9a-f]{6}$/i.test(k.color ?? '') ? k.color : '#6D5EF5'} onChange={(e) => { k.color = e.target.value; ctx.changed(); }} className="h-8 w-10 rounded border border-line" />
                    <input aria-label="Nome da faixa" placeholder="Ex.: Quente" className="h-8 w-36 rounded-[6px] border border-line bg-surface px-2" value={k.label ?? ''} onChange={(e) => { k.label = e.target.value; ctx.changed(); }} />
                    <span className="text-muted">a partir de</span>
                    <input type="number" aria-label="Pontuação mínima" className="h-8 w-24 rounded-[6px] border border-line bg-surface px-2" value={k.min ?? 0} onChange={(e) => { k.min = Number(e.target.value) || 0; ctx.changed(); }} />
                    <span className="text-muted">pts</span>
                    <SmallButton tone="ghost" label="Remover faixa" onClick={() => { c.scoring.classes.splice(i, 1); ctx.changed(); }}><X size={14} aria-hidden /></SmallButton>
                  </div>
                ))}
                <SmallButton onClick={() => { c.scoring.classes.push({ label: '', min: 0, color: '#6D5EF5' }); ctx.changed(); }}><Plus size={14} aria-hidden />Adicionar faixa</SmallButton>
                <p className="text-[12px] text-muted">A faixa vai para o CRM (nota, etiqueta da faixa) e aparece nas respostas.</p>
              </div>
            </div>
          ) : null}
        </Box>
      </div>
      <Simulator ctx={ctx} />
    </div>
  );
}

/** Escolho as respostas e vejo pontuação, faixa, qualificado, tela final e caminho (mesmo motor da página). */
function Simulator({ ctx }: { ctx: Ctx }) {
  const c = ctx.cfg;
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const set = (k: string, v: any) => setAnswers((cur) => { const n = { ...cur }; if (v === undefined) delete n[k]; else n[k] = v; return n; });
  const ev = E.evaluate(c, answers);
  const mc = E.makeCtx(c, answers);
  const ending = E.selectEnding(c, Object.assign(mc, { qualified: ev.qualified }), null);
  const path = new Set(E.computePath(c, answers).path);
  return (
    <section aria-label="Simulador" className="sticky top-4 flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4">
      <div className="flex items-center"><h3 className="flex-1 text-sm font-semibold">Simulador</h3><SmallButton tone="ghost" onClick={() => setAnswers({})}>Limpar</SmallButton></div>
      <div className="flex items-end gap-3" role="status">
        <div><span className="text-[12px] text-muted">Pontuação</span><div className="text-3xl font-bold">{ev.score}</div></div>
        <div className="flex-1" />
        <div className="flex flex-col items-end gap-1 text-right">
          <div className="flex flex-wrap justify-end gap-1">
            {ev.classification ? <span className="rounded-full bg-info-soft px-2 py-0.5 text-[12px] font-semibold text-info">{ev.classification}</span> : null}
            {c.qualification?.enabled
              ? <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${ev.qualified ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`}>{ev.qualified ? '✓ Qualificado' : '✗ Não qualificado'}</span>
              : <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px]">Regra desativada</span>}
          </div>
          <span className="text-[12px] text-muted">Tela final: <b className="text-ink">{ending ? ending.name || ending.title : '—'}</b></span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {c.questions.filter((q: any) => q.type !== 'statement').map((q: any) => {
          const on = path.has(q.id);
          let ctl;
          if (E.hasOptions(q) || q.type === 'state') {
            const opts: [string, string][] = E.hasOptions(q) ? q.options.map((o: any) => [o.id, `${o.label}${Number(o.points) ? ` (${o.points} pts)` : ''}`]) : BR.STATES.map((s: any) => [s.uf, s.name]);
            const cur = Array.isArray(answers[q.id]) ? answers[q.id][0] : answers[q.id];
            ctl = (
              <select aria-label={qTitle(c, q)} className="h-8 w-full rounded-[6px] border border-line bg-surface px-2 text-[12px]" value={cur ?? ''}
                onChange={(e) => set(q.id, e.target.value ? (q.type === 'multiple' ? [e.target.value] : e.target.value) : undefined)}>
                <option value="">—</option>
                {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            );
          } else if (q.type === 'contact') {
            const filled = !!answers[q.id];
            ctl = (
              <SmallButton onClick={() => {
                if (filled) set(q.id, undefined);
                else set(q.id, Object.fromEntries((q.fields || []).map((f: any) => [f.key, ({ name: 'Maria Teste', phone: '(48) 99999-0000', email: 'maria@teste.com', state: 'SC' } as Record<string, string>)[f.type] ?? 'teste'])));
              }}>{filled ? '✓ Preenchido' : 'Preencher teste'}</SmallButton>
            );
          } else {
            ctl = (
              <input aria-label={qTitle(c, q)} className="h-8 w-full rounded-[6px] border border-line bg-surface px-2 text-[12px]" placeholder="resposta" value={answers[q.id] ?? ''}
                onChange={(e) => set(q.id, e.target.value ? (['number', 'money', 'rating', 'nps'].includes(q.type) ? Number(e.target.value) : e.target.value) : undefined)} />
            );
          }
          return (
            <div key={q.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-[12px]" style={{ opacity: on ? 1 : 0.45 }}
              title={on ? undefined : 'Esta pergunta não aparece com as respostas atuais'}>
              <span className="line-clamp-2">{qTitle(c, q)}</span>
              {ctl}
            </div>
          );
        })}
      </div>
    </section>
  );
}
