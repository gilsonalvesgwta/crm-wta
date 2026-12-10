'use client';
// Editor do formulário (réplica do painel do WTA Forms): perguntas, qualificação, telas finais e
// design, com pré-visualização ao vivo e rascunho salvo sozinho (publicar põe no ar).
import { useCallback, useEffect, useReducer, useRef, useState, type MutableRefObject } from 'react';
import { Monitor, RefreshCw, Smartphone } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type { QualForm } from '@/lib/forms';
import { DesignTab } from './design';
import { EndingsTab } from './endings';
import { clone, type Ctx } from './kit';
import { QualifyTab } from './qualify';
import { QuestionsTab } from './questions';
import { TrackingTab } from './tracking';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Completa as partes que faltam (formulários antigos ou importados). */
function migrate(c: any) {
  c.settings = c.settings || {};
  c.theme = c.theme || {};
  c.welcome = c.welcome || { enabled: false, proof: {} };
  c.welcome.proof = c.welcome.proof || {};
  c.questions = c.questions || [];
  c.endings = c.endings || [];
  c.scoring = c.scoring || { enabled: false, classes: [] };
  c.qualification = c.qualification || { enabled: false, rule: { op: 'and', items: [] } };
  if (!c.qualification.rule) c.qualification.rule = { op: 'and', items: [] };
  c.tracking = c.tracking || {};
  c.tracking.events = c.tracking.events || {};
  c.integrations = c.integrations || { webhooks: [] };
  c.seo = c.seo || {};
  for (const q of c.questions) { q.logic = q.logic || { showIf: null, jumps: [] }; q.logic.jumps = q.logic.jumps || []; }
  return c;
}

const TABS = [['questions', 'Perguntas'], ['qualify', 'Qualificação'], ['endings', 'Telas finais'], ['design', 'Design'], ['tracking', 'Rastreamento']] as const;
type Tab = (typeof TABS)[number][0];

export function FormEditor({ form, onSaved, flushRef, onIntegrations }: {
  form: QualForm; onSaved: (f: QualForm) => void; flushRef: MutableRefObject<(() => Promise<void>) | null>; onIntegrations?: () => void;
}) {
  const cfgRef = useRef<any>(migrate(clone(form.config)));
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [tab, setTab] = useState<Tab>('questions');
  const [qSel, setQSel] = useState('welcome');
  const [eSel, setESel] = useState<string | null>(cfgRef.current.endings[0]?.id ?? null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [err, setErr] = useState<string | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const focusRef = useRef<string>('welcome');
  const dirty = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const sendPreview = useCallback((focus?: string) => {
    if (focus !== undefined) focusRef.current = focus;
    frame.current?.contentWindow?.postMessage({ type: 'wtaf:config', config: cfgRef.current, focus }, window.location.origin);
  }, []);

  const save = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setState('saving');
    try {
      const r = await api<QualForm>('PUT', `/api/v1/forms/${form.id}`, { config: cfgRef.current });
      setState('saved');
      setErr(null);
      onSavedRef.current(r);
    } catch (e) {
      dirty.current = true;
      setState('error');
      setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível salvar.');
    }
  }, [form.id]);

  useEffect(() => {
    flushRef.current = save;
    return () => { flushRef.current = null; };
  }, [flushRef, save]);

  const changed = useCallback((opts?: { focus?: string }) => {
    dirty.current = true;
    setState('saving');
    bump();
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(), 700);
    if (prevTimer.current) clearTimeout(prevTimer.current);
    prevTimer.current = setTimeout(() => sendPreview(opts?.focus), 140);
  }, [save, sendPreview]);

  // A pré-visualização avisa quando está pronta: recebe a configuração atual e a tela em foco.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === 'wtaf:ready') sendPreview(focusRef.current);
    };
    window.addEventListener('message', onMsg);
    const leave = (e: BeforeUnloadEvent) => { if (dirty.current) { void save(); e.preventDefault(); } };
    window.addEventListener('beforeunload', leave);
    return () => { window.removeEventListener('message', onMsg); window.removeEventListener('beforeunload', leave); void save(); };
  }, [save, sendPreview]);

  const ctx: Ctx = { cfg: cfgRef.current, changed, preview: (f: string) => { bump(); sendPreview(f); }, formId: form.id };
  const switchTab = (t: Tab) => {
    setTab(t);
    const focus = t === 'endings' && eSel ? `end:${eSel}` : t === 'questions' ? qSel : focusRef.current;
    sendPreview(focus);
  };

  return (
    <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Partes do formulário" className="inline-flex flex-wrap gap-1 rounded-[8px] border border-line bg-surface-2 p-1">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => switchTab(k)}
                className={`h-9 rounded-[6px] px-3 text-sm font-medium ${tab === k ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{l}</button>
            ))}
          </div>
          <div className="flex-1" />
          <span role="status" className={`text-[12px] ${state === 'error' ? 'text-bad' : 'text-muted'}`}>
            {state === 'saving' ? 'Salvando rascunho…' : state === 'error' ? `Erro ao salvar: ${err}` : 'Rascunho salvo'}
          </span>
        </div>
        {tab === 'questions' ? <QuestionsTab ctx={ctx} sel={qSel} setSel={setQSel} /> : null}
        {tab === 'qualify' ? <QualifyTab ctx={ctx} /> : null}
        {tab === 'endings' ? <EndingsTab ctx={ctx} sel={eSel} setSel={setESel} /> : null}
        {tab === 'design' ? <DesignTab ctx={ctx} /> : null}
        {tab === 'tracking' ? <TrackingTab ctx={ctx} onIntegrations={onIntegrations} /> : null}
      </div>
      <section aria-label="Pré-visualização ao vivo" className="2xl:sticky 2xl:top-4 flex flex-col gap-2 rounded-[10px] border border-line bg-surface p-3">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-[13px] font-semibold">Pré-visualização ao vivo</span>
          <div role="radiogroup" aria-label="Tamanho da tela" className="inline-flex gap-1 rounded-[6px] border border-line p-0.5">
            <button type="button" role="radio" aria-checked={device === 'desktop'} aria-label="Computador" onClick={() => setDevice('desktop')}
              className={`inline-flex size-7 items-center justify-center rounded ${device === 'desktop' ? 'bg-surface-2' : ''}`}><Monitor size={15} aria-hidden /></button>
            <button type="button" role="radio" aria-checked={device === 'mobile'} aria-label="Celular" onClick={() => setDevice('mobile')}
              className={`inline-flex size-7 items-center justify-center rounded ${device === 'mobile' ? 'bg-surface-2' : ''}`}><Smartphone size={15} aria-hidden /></button>
          </div>
          <button type="button" aria-label="Recarregar a pré-visualização" onClick={() => setFrameKey((k) => k + 1)}
            className="inline-flex size-8 items-center justify-center rounded-[6px] border border-line hover:bg-surface-2"><RefreshCw size={15} aria-hidden /></button>
        </div>
        <div className="flex justify-center overflow-hidden rounded-[8px] bg-surface-2">
          <iframe key={frameKey} ref={frame} src={`/api/v1/forms/${form.id}/preview`} title="Pré-visualização do formulário"
            className="h-[min(78vh,760px)] border-0 bg-transparent" style={{ width: device === 'mobile' ? 390 : '100%' }} />
        </div>
        <p className="text-[11px] text-muted">Rascunho, sem gravar respostas e sem disparar eventos. Publique para valer no link.</p>
      </section>
    </div>
  );
}
