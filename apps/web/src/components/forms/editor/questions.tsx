'use client';
// Aba Perguntas: lista (com arrastar para reordenar), abertura, perguntas, opções, campos de contato e lógica.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, GitBranch, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { CondBuilder } from './conditions';
import { AreaIn, Box, clone, E, Label, SelectIn, slugKey, SmallButton, TextIn, Toggle, uid, UploadIn, type Ctx } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const TYPE_GROUPS: [string, string[]][] = [
  ['Escolha (avança sozinho ao clicar)', ['single', 'yesno', 'dropdown', 'state', 'multiple']],
  ['Contato e identificação', ['contact', 'name', 'phone', 'email', 'cpf', 'cep']],
  ['Texto e números', ['text', 'textarea', 'number', 'money', 'date']],
  ['Outros', ['rating', 'nps', 'statement']],
];
const TITLES: Record<string, string> = {
  single: 'Qual opção combina mais com você?', multiple: 'Quais opções se aplicam a você?', yesno: 'Você já ...?', dropdown: 'Selecione uma opção', state: 'Em qual estado você mora?',
  contact: 'Para onde enviamos sua estratégia?', name: 'Qual é o seu nome completo?', phone: 'Qual é o seu WhatsApp?', email: 'Qual é o seu melhor e-mail?', text: 'Sua pergunta aqui',
  textarea: 'Conte um pouco mais', number: 'Quantos ...?', money: 'Qual valor você tem disponível?', rating: 'Como você avalia ...?', nps: 'De 0 a 10, quanto você recomendaria ...?',
  date: 'Qual a data ...?', cpf: 'Qual é o seu CPF?', cep: 'Qual é o seu CEP?', statement: 'Uma mensagem para quem está respondendo',
};
const opt = (label: string, points = 0) => ({ id: uid('o_'), label, points, value: '' });
const contactFields = () => [
  { key: 'nome', type: 'name', label: 'Nome completo', placeholder: 'Seu nome e sobrenome', required: true },
  { key: 'whatsapp', type: 'phone', label: 'WhatsApp com DDD', placeholder: '(00) 00000-0000', required: true },
  { key: 'email', type: 'email', label: 'E-mail', placeholder: 'voce@email.com', required: false },
];

function uniqueKey(cfg: any, base: string, exceptId?: string) {
  base = base || 'pergunta';
  let k = base;
  let n = 1;
  while (cfg.questions.some((q: any) => q.key === k && q.id !== exceptId)) k = `${base}_${++n}`;
  return k;
}

function newQuestion(cfg: any, type: string) {
  const q: any = { id: uid('q_'), key: '', type, title: TITLES[type] ?? 'Nova pergunta', description: '', required: type !== 'statement', logic: { showIf: null, jumps: [] } };
  if (['single', 'multiple', 'dropdown'].includes(type)) q.options = [opt('Opção 1'), opt('Opção 2'), opt('Opção 3')];
  if (type === 'yesno') q.options = [opt('Sim'), opt('Não')];
  if (type === 'contact') q.fields = contactFields();
  if (type === 'statement') q.buttonLabel = 'Continuar';
  q.key = uniqueKey(cfg, slugKey(q.title));
  return q;
}

function changeType(q: any, type: string) {
  const was = E.hasOptions(q);
  q.type = type;
  if (E.hasOptions(q) && !was) q.options = type === 'yesno' ? [opt('Sim'), opt('Não')] : [opt('Opção 1'), opt('Opção 2')];
  if (!E.hasOptions(q)) delete q.options;
  if (type === 'contact' && !q.fields) q.fields = contactFields();
  if (type !== 'contact') delete q.fields;
  if (!E.TYPES[type].auto && q.extra) q.extra.enabled = q.extra.enabled && E.hasOptions(q);
}

/** Remove as referências a uma pergunta apagada (lógica, qualificação, telas finais). */
function cleanRefs(cfg: any, id: string) {
  const g = (x: any) => { if (!x || !x.items) return x; x.items = x.items.filter((it: any) => (it.items ? (g(it), true) : it.q !== id)); return x; };
  for (const q of cfg.questions) {
    g(q.logic.showIf);
    q.logic.jumps = q.logic.jumps.filter((j: any) => j.to !== id).map((j: any) => (g(j.when), j));
    if (q.logic.defaultTo === id) delete q.logic.defaultTo;
  }
  g(cfg.qualification.rule);
  for (const e of cfg.endings) { g(e.when); for (const n of e.notices || []) g(n.when); }
}

export function TypePicker({ open, title, onPick, onClose }: { open: boolean; title: string; onPick: (t: string) => void; onClose: () => void }) {
  return (
    <Dialog open={open} title={title} onClose={onClose} width={720}>
      <div className="flex flex-col gap-4">
        {TYPE_GROUPS.map(([g, types]) => (
          <section key={g} className="flex flex-col gap-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted">{g}</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {types.map((t) => (
                <button key={t} type="button" onClick={() => onPick(t)} className="h-11 rounded-[8px] border border-line bg-surface px-3 text-left text-sm font-medium hover:border-primary hover:bg-surface-2">
                  {E.TYPES[t].label}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

export function QuestionsTab({ ctx, sel, setSel }: { ctx: Ctx; sel: string; setSel: (id: string) => void }) {
  const { cfg } = ctx;
  const [picking, setPicking] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const select = (id: string) => { setSel(id); ctx.preview(id); };
  const q = cfg.questions.find((x: any) => x.id === sel);
  return (
    <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
      <nav aria-label="Perguntas do formulário" className="flex flex-col gap-1">
        <span className="px-1 text-[12px] font-semibold uppercase text-muted">Abertura</span>
        <button type="button" onClick={() => select('welcome')} aria-current={sel === 'welcome' ? 'true' : undefined}
          className={`rounded-[8px] border px-3 py-2 text-left text-sm ${sel === 'welcome' ? 'border-primary bg-surface-2 font-semibold' : 'border-line bg-surface hover:bg-surface-2'}`}>
          {cfg.welcome.enabled ? cfg.welcome.title || 'Tela de boas-vindas' : 'Boas-vindas desativada'}
        </button>
        <span className="mt-2 px-1 text-[12px] font-semibold uppercase text-muted">Perguntas ({cfg.questions.length})</span>
        <ol className="flex flex-col gap-1">
          {cfg.questions.map((x: any, i: number) => {
            const logic = x.logic.jumps?.length || x.logic.showIf?.items?.length || x.logic.defaultTo;
            const pts = (x.options || []).some((o: any) => Number(o.points));
            return (
              <li key={x.id} draggable onDragStart={() => setDrag(x.id)} onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!drag || drag === x.id) return;
                  const from = cfg.questions.findIndex((y: any) => y.id === drag);
                  const [m] = cfg.questions.splice(from, 1);
                  cfg.questions.splice(cfg.questions.findIndex((y: any) => y.id === x.id), 0, m);
                  setDrag(null);
                  ctx.changed();
                }}>
                <button type="button" onClick={() => select(x.id)} aria-current={sel === x.id ? 'true' : undefined}
                  className={`flex w-full items-start gap-2 rounded-[8px] border px-2 py-2 text-left text-[13px] ${sel === x.id ? 'border-primary bg-surface-2' : 'border-line bg-surface hover:bg-surface-2'}`}>
                  <GripVertical size={14} aria-hidden className="mt-0.5 shrink-0 cursor-grab text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-medium">{i + 1}. {String(x.title || 'Sem título').replace(/\*\*/g, '')}</span>
                    <span className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-muted">
                      {E.TYPES[x.type]?.label}
                      {logic ? <span className="rounded bg-info-soft px-1 text-info">Lógica</span> : null}
                      {pts ? <span className="rounded bg-warn-soft px-1 text-warn">Pontos</span> : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" onClick={() => setPicking(true)} className="mt-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-line text-sm font-medium hover:bg-surface-2">
          <Plus size={16} aria-hidden />Adicionar pergunta
        </button>
      </nav>
      <div className="min-w-0">
        {sel === 'welcome' || !q ? <WelcomeEditor ctx={ctx} /> : <QuestionEditor key={q.id} q={q} ctx={ctx} select={select} />}
      </div>
      <TypePicker open={picking} title="Adicionar pergunta" onClose={() => setPicking(false)} onPick={(t) => {
        const nq = newQuestion(cfg, t);
        const at = cfg.questions.findIndex((x: any) => x.id === sel);
        cfg.questions.splice(at >= 0 ? at + 1 : cfg.questions.length, 0, nq);
        setPicking(false);
        setSel(nq.id);
        ctx.changed({ focus: nq.id });
      }} />
    </div>
  );
}

function WelcomeEditor({ ctx }: { ctx: Ctx }) {
  const w = ctx.cfg.welcome;
  w.proof = w.proof || {};
  return (
    <Box title="Tela de abertura" aside={<Toggle obj={w} k="enabled" label="Mostrar abertura" ctx={ctx} />}>
      {!w.enabled ? (
        <p className="text-[13px] text-muted">Sem abertura, a pessoa já cai direto na primeira pergunta. Para anúncios, vale manter: ela explica a promessa e afasta quem não é o público.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <TextIn obj={w} k="eyebrow" label="Selo acima do título" placeholder="Ex.: Consultoria individual gratuita" ctx={ctx} />
          <AreaIn obj={w} k="title" label="Título" rows={2} big ctx={ctx} />
          <AreaIn obj={w} k="text" label="Texto de explicação" rows={4} hint="Use **negrito** para destacar trechos." ctx={ctx} />
          <AreaIn obj={w} k="note" label="Aviso / filtro de público" rows={2} placeholder="Ex.: Destinado a quem pode investir a partir de R$1.000 por mês" ctx={ctx} />
          <UploadIn obj={w} k="image" label="Foto em destaque (lado direito)" hint="Opcional. No celular aparece em cima. Foto vertical (ex.: 1200×1500)." ctx={ctx} />
          <Toggle obj={w.proof} k="enabled" label="Mostrar bloco de autoridade" hint="Foto redonda + título + texto curto" ctx={ctx} />
          {w.proof.enabled ? (
            <div className="grid gap-3 border-l-2 border-line pl-3">
              <UploadIn obj={w.proof} k="image" label="Foto (rosto)" ctx={ctx} />
              <TextIn obj={w.proof} k="title" label="Título" placeholder="Ex.: 36 anos de mercado" ctx={ctx} />
              <AreaIn obj={w.proof} k="text" label="Texto" rows={3} ctx={ctx} />
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextIn obj={w} k="buttonLabel" label="Texto do botão" ctx={ctx} />
            <TextIn obj={w} k="timeEstimate" label="Tempo estimado" placeholder="Ex.: Leva 2 minutos" ctx={ctx} />
          </div>
        </div>
      )}
    </Box>
  );
}

function QuestionEditor({ q, ctx, select }: { q: any; ctx: Ctx; select: (id: string) => void }) {
  const { cfg } = ctx;
  const [retype, setRetype] = useState(false);
  const [lastAuto, setLastAuto] = useState(slugKey(q.title));
  const i = cfg.questions.indexOf(q);
  const move = (by: number) => {
    const j = i + by;
    if (j < 0 || j >= cfg.questions.length) return;
    cfg.questions.splice(j, 0, cfg.questions.splice(i, 1)[0]);
    ctx.changed();
  };
  const remove = () => {
    const refs = JSON.stringify(cfg).split(`"${q.id}"`).length - 2;
    if (!window.confirm(refs > 0 ? 'Excluir esta pergunta? Ela é usada em regras de lógica ou qualificação; essas condições também serão removidas.' : 'Excluir esta pergunta?')) return;
    cleanRefs(cfg, q.id);
    cfg.questions.splice(i, 1);
    select(cfg.questions[Math.max(0, i - 1)]?.id ?? 'welcome');
    ctx.changed();
  };
  const dup = () => {
    const c = clone(q);
    c.id = uid('q_');
    c.key = uniqueKey(cfg, q.key);
    (c.options || []).forEach((o: any) => { o.id = uid('o_'); });
    c.logic = { showIf: null, jumps: [] };
    cfg.questions.splice(i + 1, 0, c);
    select(c.id);
    ctx.changed({ focus: c.id });
  };
  const choice = E.hasOptions(q);
  if (choice && q.type !== 'multiple') q.extra = q.extra || { enabled: false, label: '', placeholder: '', required: false };
  const needsButton = !E.TYPES[q.type]?.auto || q.extra?.enabled || q.type === 'multiple';
  return (
    <div className="flex flex-col gap-4">
      <Box>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-semibold">Pergunta {i + 1}</span>
          <SmallButton onClick={() => setRetype(true)}>{E.TYPES[q.type]?.label} · trocar tipo</SmallButton>
          <div className="flex-1" />
          <SmallButton tone="ghost" label="Mover para cima" onClick={() => move(-1)}><ArrowUp size={14} aria-hidden /></SmallButton>
          <SmallButton tone="ghost" label="Mover para baixo" onClick={() => move(1)}><ArrowDown size={14} aria-hidden /></SmallButton>
          <SmallButton tone="ghost" label="Duplicar pergunta" onClick={dup}><Copy size={14} aria-hidden /></SmallButton>
          <SmallButton tone="danger" label="Excluir pergunta" onClick={remove}><Trash2 size={14} aria-hidden /></SmallButton>
        </div>
        <AreaIn obj={q} k="title" label="Pergunta" rows={2} big ctx={ctx} onChange={() => {
          if (!q.key || q.key === lastAuto || q.key.startsWith(lastAuto)) q.key = uniqueKey(cfg, slugKey(q.title), q.id);
          setLastAuto(slugKey(q.title));
        }} />
        <AreaIn obj={q} k="description" label="Texto de apoio (opcional)" rows={2} placeholder="Explicação curta abaixo da pergunta" ctx={ctx} />
        {choice ? <OptionsEditor q={q} ctx={ctx} /> : null}
        {q.type === 'contact' ? <ContactEditor q={q} ctx={ctx} /> : null}
        {q.type === 'state' ? <Toggle obj={q} k="abroad" label='Incluir opção "Moro fora do Brasil"' ctx={ctx} /> : null}
        {q.type === 'multiple' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextIn obj={q} k="minChoices" label="Mínimo de escolhas" type="number" ctx={ctx} />
            <TextIn obj={q} k="maxChoices" label="Máximo de escolhas" type="number" ctx={ctx} />
          </div>
        ) : null}
        {q.type === 'number' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextIn obj={q} k="min" label="Valor mínimo" type="number" ctx={ctx} />
            <TextIn obj={q} k="max" label="Valor máximo" type="number" ctx={ctx} />
          </div>
        ) : null}
        {q.type === 'rating' ? <SelectIn obj={q} k="max" label="Quantidade de estrelas" number options={[[5, '5 estrelas'], [3, '3 estrelas'], [10, '10 estrelas']]} ctx={ctx} /> : null}
        {q.type === 'nps' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextIn obj={q} k="minLabel" label="Legenda do 0" placeholder="Nada provável" ctx={ctx} />
            <TextIn obj={q} k="maxLabel" label="Legenda do 10" placeholder="Muito provável" ctx={ctx} />
          </div>
        ) : null}
        {['text', 'textarea', 'name', 'email', 'phone', 'number', 'money', 'cpf', 'cep', 'dropdown'].includes(q.type) ? <TextIn obj={q} k="placeholder" label="Texto de exemplo no campo" ctx={ctx} /> : null}
        {!choice && q.type !== 'contact' && q.type !== 'statement' ? <TextIn obj={q} k="answerPoints" label="Pontos por responder" type="number" hint="Soma na pontuação quando a pessoa responde esta pergunta." ctx={ctx} /> : null}
      </Box>
      <Box title="Configurações">
        {q.type !== 'statement' ? <Toggle obj={q} k="required" label="Resposta obrigatória" ctx={ctx} /> : null}
        {choice && q.type !== 'multiple' ? (
          <>
            <Toggle obj={q.extra} k="enabled" label="Campo de texto extra na mesma tela" hint='Ex.: "Em uma frase, o que você quer conquistar?" Com ele ativo, a pergunta pede clique em Continuar.' ctx={ctx} />
            {q.extra.enabled ? (
              <div className="grid gap-3 border-l-2 border-line pl-3">
                <TextIn obj={q.extra} k="label" label="Pergunta do campo" ctx={ctx} />
                <TextIn obj={q.extra} k="placeholder" label="Texto de exemplo" ctx={ctx} />
                <Toggle obj={q.extra} k="required" label="Obrigatório" ctx={ctx} />
              </div>
            ) : null}
          </>
        ) : null}
        {needsButton ? <TextIn obj={q} k="buttonLabel" label="Texto do botão" placeholder="Continuar" ctx={ctx} /> : null}
        <TextIn obj={q} k="key" label="Nome do campo no CRM / webhook" mono hint={`A resposta chega como answers.${q.key || 'chave'}. Use só letras, números e _.`} ctx={ctx}
          onChange={(v) => { q.key = String(v).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40); }} />
      </Box>
      <LogicEditor q={q} ctx={ctx} />
      <TypePicker open={retype} title="Trocar tipo da pergunta" onClose={() => setRetype(false)} onPick={(t) => { changeType(q, t); setRetype(false); ctx.changed(); }} />
    </div>
  );
}

function OptionsEditor({ q, ctx }: { q: any; ctx: Ctx }) {
  const [bulk, setBulk] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Label>Opções de resposta</Label>
      <div className="hidden grid-cols-[16px_16px_minmax(140px,1fr)_72px_80px_32px] gap-2 px-1 text-[11px] font-medium text-muted sm:grid">
        <span /><span /><span>Texto</span><span>Pontos</span><span title="Número usado em regras do tipo maior que">Valor</span><span />
      </div>
      <ol className="flex flex-col gap-1.5 overflow-x-auto">
        {q.options.map((o: any, i: number) => (
          <li key={o.id} draggable onDragStart={(e) => { if ((e.target as HTMLElement).tagName === 'INPUT') e.preventDefault(); else setDrag(i); }}
            onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag === null || drag === i) return; q.options.splice(i, 0, q.options.splice(drag, 1)[0]); setDrag(null); ctx.changed(); }}
            className="grid grid-cols-[16px_16px_minmax(140px,1fr)_72px_80px_32px] items-center gap-2">
            <GripVertical size={14} aria-hidden className="cursor-grab text-muted" />
            <span className="text-[12px] font-semibold text-muted">{String.fromCharCode(65 + i)}</span>
            <input aria-label={`Opção ${i + 1}`} className="h-9 rounded-[6px] border border-line bg-surface px-2 text-sm" value={o.label} placeholder={`Opção ${i + 1}`}
              onChange={(e) => { o.label = e.target.value; ctx.changed(); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); q.options.splice(i + 1, 0, opt('')); ctx.changed(); } }} />
            <input aria-label={`Pontos da opção ${i + 1}`} type="number" className="h-9 rounded-[6px] border border-line bg-surface px-2 text-sm" value={o.points ?? 0}
              onChange={(e) => { o.points = e.target.value === '' ? 0 : Number(e.target.value); ctx.changed(); }} />
            <input aria-label={`Valor da opção ${i + 1}`} className="h-9 rounded-[6px] border border-line bg-surface px-2 text-sm" value={o.value ?? ''} placeholder="—"
              onChange={(e) => { const v = e.target.value; o.value = v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v; ctx.changed(); }} />
            <SmallButton tone="ghost" label={`Remover opção ${i + 1}`} onClick={() => { if (q.options.length > 1) { q.options.splice(i, 1); ctx.changed(); } }}><X size={14} aria-hidden /></SmallButton>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <SmallButton onClick={() => { q.options.push(opt(`Opção ${q.options.length + 1}`)); ctx.changed(); }}><Plus size={14} aria-hidden />Adicionar opção</SmallButton>
        <SmallButton tone="ghost" onClick={() => setBulk(q.options.map((o: any) => o.label).join('\n'))}>Colar várias de uma vez</SmallButton>
        <span className="text-[12px] text-muted">Enter cria nova opção</span>
      </div>
      <Dialog open={bulk !== null} title="Editar opções em lote" onClose={() => setBulk(null)}
        footer={(
          <>
            <button type="button" className="h-10 rounded-[6px] border border-line px-3 text-sm" onClick={() => setBulk(null)}>Cancelar</button>
            <button type="button" className="h-10 rounded-[6px] bg-primary px-3 text-sm font-semibold text-primary-fg" onClick={() => {
              const lines = (bulk ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
              q.options = lines.map((l, j) => { const ex = q.options.find((o: any) => o.label === l) || q.options[j]; return ex ? Object.assign(ex, { label: l }) : opt(l); });
              setBulk(null);
              ctx.changed();
            }}>Aplicar</button>
          </>
        )}>
        <label className="flex flex-col gap-1.5 text-sm">
          <span>Uma opção por linha. As que já existem mantêm pontos e lógica.</span>
          <textarea rows={10} className="rounded-[6px] border border-line bg-surface p-2 text-sm" value={bulk ?? ''} onChange={(e) => setBulk(e.target.value)} />
        </label>
      </Dialog>
    </div>
  );
}

const FIELD_TYPES: [string, string][] = [['name', 'Nome'], ['phone', 'WhatsApp / telefone'], ['email', 'E-mail'], ['state', 'Estado (lista)'], ['text', 'Texto'], ['cpf', 'CPF'], ['number', 'Número'], ['select', 'Lista de opções'], ['textarea', 'Texto longo']];

function ContactEditor({ q, ctx }: { q: any; ctx: Ctx }) {
  const hasLead = q.fields.some((f: any) => ['phone', 'email'].includes(f.type));
  return (
    <div className="flex flex-col gap-2">
      <Label>Campos desta tela</Label>
      {q.fields.map((f: any, i: number) => {
        if (f.type === 'name' && f.requireFull === undefined) f.requireFull = true;
        return (
          <div key={i} className="flex flex-col gap-3 rounded-[8px] border border-line p-3">
            <div className="flex items-center gap-2">
              <b className="flex-1 text-sm">{f.label || 'Campo'}</b>
              <SmallButton tone="ghost" label="Subir campo" onClick={() => { if (i) { q.fields.splice(i - 1, 0, q.fields.splice(i, 1)[0]); ctx.changed(); } }}><ArrowUp size={14} aria-hidden /></SmallButton>
              <SmallButton tone="danger" label="Remover campo" onClick={() => { q.fields.splice(i, 1); ctx.changed(); }}><Trash2 size={14} aria-hidden /></SmallButton>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectIn obj={f} k="type" label="Tipo" options={FIELD_TYPES} ctx={ctx} />
              <TextIn obj={f} k="label" label="Rótulo" ctx={ctx} />
              <TextIn obj={f} k="placeholder" label="Texto de exemplo" ctx={ctx} />
              <TextIn obj={f} k="key" label="Nome no CRM" mono ctx={ctx} />
            </div>
            {f.type === 'select' ? <AreaIn obj={f} k="choices" label="Opções (uma por linha)" rows={3} ctx={ctx} /> : null}
            <div className="flex flex-wrap gap-4">
              <Toggle obj={f} k="required" label="Obrigatório" ctx={ctx} />
              {f.type === 'state' ? <Toggle obj={f} k="abroad" label='Opção "Moro fora do Brasil"' ctx={ctx} /> : null}
              {f.type === 'name' ? <Toggle obj={f} k="requireFull" label="Exigir nome e sobrenome" ctx={ctx} /> : null}
            </div>
          </div>
        );
      })}
      <SmallButton onClick={() => { q.fields.push({ key: uid('campo_').slice(0, 12), type: 'text', label: 'Novo campo', placeholder: '', required: false }); ctx.changed(); }}>
        <Plus size={14} aria-hidden />Adicionar campo
      </SmallButton>
      <p className={`rounded-[8px] px-3 py-2 text-[13px] ${hasLead ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}>
        {hasLead
          ? 'Evento de Lead: dispara assim que a pessoa preencher um WhatsApp ou e-mail válido e avançar. Nesse momento ela já vira contato e negócio no CRM.'
          : 'Adicione um campo de WhatsApp ou e-mail para que esta tela identifique o lead.'}
      </p>
    </div>
  );
}

function targetOptions(cfg: any, q: any): [string, string][] {
  const idx = cfg.questions.indexOf(q);
  return ([['', '— Próxima pergunta (padrão) —']] as [string, string][])
    .concat(cfg.questions.map((x: any, i: number) => [x.id, `${i + 1}. ${String(x.title || 'Sem título').replace(/\*\*/g, '').slice(0, 60)}`] as [string, string]).filter((_: unknown, i: number) => i !== idx))
    .concat(cfg.endings.map((e: any) => [`end:${e.id}`, `🏁 Tela final: ${e.name || e.title}`] as [string, string]))
    .concat([['end', '🏁 Encerrar (tela final pelas regras)']]);
}

function LogicEditor({ q, ctx }: { q: any; ctx: Ctx }) {
  const { cfg } = ctx;
  const L = q.logic;
  L.jumps = L.jumps || [];
  const idx = cfg.questions.indexOf(q);
  const before = cfg.questions.slice(0, idx).filter((x: any) => x.type !== 'statement');
  const upToMe = cfg.questions.slice(0, idx + 1).filter((x: any) => x.type !== 'statement');
  const targets = targetOptions(cfg, q);
  const adv = L.jumps.filter((j: any) => !j.quick);
  const sel = 'h-9 w-full rounded-[6px] border border-line bg-surface px-2 text-[13px]';
  return (
    <Box title="Lógica condicional" icon={<GitBranch size={15} aria-hidden />}>
      {['single', 'yesno', 'dropdown'].includes(q.type) ? (
        <div className="flex flex-col gap-2">
          <div><b className="text-[13px]">Próxima pergunta conforme a resposta</b><p className="text-[12px] text-muted">Escolha para onde cada resposta leva. &ldquo;Próxima pergunta&rdquo; segue a ordem normal.</p></div>
          {(q.options || []).map((o: any) => {
            const j = L.jumps.find((x: any) => x.quick && x.when?.items?.length === 1 && x.when.items[0]?.value?.[0] === o.id);
            return (
              <div key={o.id} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <span className="text-[13px] font-medium">→ {o.label}</span>
                <select aria-label={`Destino da resposta ${o.label}`} className={sel} value={j ? j.to : ''}
                  onChange={(e) => {
                    L.jumps = L.jumps.filter((x: any) => x !== j);
                    if (e.target.value) L.jumps.unshift({ quick: true, when: { op: 'and', items: [{ q: q.id, cmp: 'in', value: [o.id] }] }, to: e.target.value });
                    ctx.changed();
                  }}>
                  {targets.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <div><b className="text-[13px]">Regras avançadas de salto</b><p className="text-[12px] text-muted">Combine respostas de várias perguntas. A primeira regra verdadeira decide para onde ir.</p></div>
        {adv.map((j: any, n: number) => {
          if (!j.to) j.to = targets[1]?.[0] ?? 'end';
          return (
            <div key={n} className="flex flex-col gap-2 rounded-[8px] border border-line p-3">
              <div className="flex items-center"><b className="flex-1 text-[13px]">Regra {n + 1}</b>
                <SmallButton tone="danger" label={`Excluir regra ${n + 1}`} onClick={() => { L.jumps.splice(L.jumps.indexOf(j), 1); ctx.changed(); }}><Trash2 size={14} aria-hidden /></SmallButton></div>
              <CondBuilder group={j.when} ctx={ctx} fields={upToMe} score qualified />
              <label className="flex flex-wrap items-center gap-2 text-[13px]">então ir para
                <select className={`${sel} sm:w-auto sm:min-w-[260px]`} value={j.to} onChange={(e) => { j.to = e.target.value; ctx.changed(); }}>
                  {targets.slice(1).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-2">
          <SmallButton onClick={() => { L.jumps.push({ when: { op: 'and', items: [] }, to: '' }); ctx.changed(); }}><Plus size={14} aria-hidden />Nova regra</SmallButton>
          <div className="flex-1" />
          <label className="flex items-center gap-2 text-[12px] text-muted">Caso nenhuma valha:
            <select className={`${sel} w-[220px]`} value={L.defaultTo || ''} onChange={(e) => { if (e.target.value) L.defaultTo = e.target.value; else delete L.defaultTo; ctx.changed(); }}>
              {targets.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div><b className="text-[13px]">Exibir esta pergunta somente se…</b><p className="text-[12px] text-muted">Se a condição não for atendida, a pergunta é pulada.</p></div>
        {before.length ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!L.showIf?.items} onChange={(e) => { L.showIf = e.target.checked ? { op: 'and', items: [] } : null; ctx.changed(); }} />
            Ativar exibição condicional
          </label>
        ) : <p className="text-[12px] text-muted">Disponível a partir da 2ª pergunta.</p>}
        {L.showIf?.items ? <CondBuilder group={L.showIf} ctx={ctx} fields={before} score /> : null}
      </div>
    </Box>
  );
}
