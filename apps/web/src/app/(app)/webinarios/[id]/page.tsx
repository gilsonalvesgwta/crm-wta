'use client';
import { use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Copy as CopyIcon, ExternalLink, Pause, Play, Plus, Save, Send, Trash2 } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import {
  STATUS_LABEL, brl, clock, parseClock, parseLiveChat, type Metrics, type OfferVariant, type ScheduledMessage, type Webinar, type WebinarConfig,
} from '@/lib/webinars';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Panel } from '@/components/ui/panel';
import { LoadError, Loading, Empty } from '@/components/ui/states';
import { PageHeader, SearchBox } from '@/components/ui/misc';
import { CopyLink, linkButton } from '@/components/forms/bits';
import { TagPicker } from '@/components/crm/pickers';
import { usePipelines } from '@/components/crm/data';

type Tab = 'config' | 'metrics' | 'people' | 'comments' | 'support';
type Section = 'video' | 'schedule' | 'registration' | 'room' | 'chat' | 'offer' | 'support' | 'crm' | 'tracking';
const SECTIONS: { key: Section; label: string }[] = [
  { key: 'video', label: 'Vídeo' }, { key: 'schedule', label: 'Horários e replay' }, { key: 'registration', label: 'Página de inscrição' },
  { key: 'room', label: 'Sala' }, { key: 'chat', label: 'Chat e mensagens' }, { key: 'offer', label: 'Oferta e teste A/B' },
  { key: 'support', label: 'Suporte e IA' }, { key: 'crm', label: 'CRM e follow-up' }, { key: 'tracking', label: 'Rastreamento' },
];
const WEEKDAYS: [number, string][] = [[1, 'seg'], [2, 'ter'], [3, 'qua'], [4, 'qui'], [5, 'sex'], [6, 'sáb'], [7, 'dom']];

function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint ? <span className="block text-[13px] text-muted">{hint}</span> : null}</span>
    </label>
  );
}

/** Campo de tempo do vídeo (mm:ss ou h:mm:ss). */
function TimeField({ label, value, onChange, hint, allowEmpty }: { label: string; value: number | null; onChange: (v: number | null) => void; hint?: string; allowEmpty?: boolean }) {
  const [text, setText] = useState(value == null ? '' : clock(value));
  useEffect(() => { setText(value == null ? '' : clock(value)); }, [value]);
  const bad = text.trim() !== '' && parseClock(text) == null;
  return (
    <Field label={label} value={text} placeholder={allowEmpty ? 'vazio = até o fim' : 'mm:ss'} hint={hint} error={bad ? 'Use mm:ss ou h:mm:ss.' : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { if (!text.trim() && allowEmpty) onChange(null); else { const v = parseClock(text); if (v != null) onChange(v); } }} />
  );
}

export default function WebinarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const w = useLoad(() => api<Webinar>('GET', `/api/v1/webinars/${id}`), [id]);
  const [cfg, setCfg] = useState<WebinarConfig | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('config');
  const [section, setSection] = useState<Section>('video');

  useEffect(() => {
    if (w.data && !dirty) { setCfg(w.data.config); setName(w.data.name); setSlug(w.data.slug); }
  }, [w.data, dirty]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (w.error) return <LoadError error={w.error} retry={w.reload} />;
  if (!w.data || !cfg) return <Loading />;
  const web = w.data;
  const st = STATUS_LABEL[web.status];

  function up<K extends keyof WebinarConfig>(k: K, patch: Partial<WebinarConfig[K]>) {
    setCfg((c) => (c ? { ...c, [k]: { ...c[k], ...patch } } : c));
    setDirty(true);
    setOk(null);
  }

  async function save(): Promise<boolean> {
    setBusy(true); setErr(null); setOk(null);
    try {
      const r = await api<Webinar>('PUT', `/api/v1/webinars/${id}`, { name, slug, config: cfg });
      w.setData(r); setCfg(r.config); setSlug(r.slug); setDirty(false); setOk('Salvo.');
      return true;
    } catch (e) { setErr(e instanceof ApiError ? e : null); return false; } finally { setBusy(false); }
  }
  async function status(s: Webinar['status']) {
    if (dirty && !(await save())) return;
    setBusy(true); setErr(null); setOk(null);
    try {
      const r = await api<Webinar>('POST', `/api/v1/webinars/${id}/status`, { status: s });
      w.setData(r);
      setOk(s === 'published' ? 'Publicado! O link já está no ar.' : s === 'paused' ? 'Pausado: a página avisa que as inscrições estão pausadas.' : s === 'archived' ? 'Arquivado.' : 'Voltou para rascunho.');
      if (s === 'archived') router.replace('/webinarios');
    } catch (e) { setErr(e instanceof ApiError ? e : null); } finally { setBusy(false); }
  }
  async function duplicate() {
    try { const r = await api<Webinar>('POST', `/api/v1/webinars/${id}/duplicate`); router.push(`/webinarios/${r.id}`); } catch (e) { setErr(e instanceof ApiError ? e : null); }
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'config', label: 'Configurar' }, { key: 'metrics', label: 'Métricas' }, { key: 'people', label: 'Inscritos' },
    { key: 'comments', label: 'Comentários' }, { key: 'support', label: 'Suporte' },
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader back={{ href: '/webinarios', label: 'Webinários' }}
        title={<span className="flex flex-wrap items-center gap-2">{web.name}<Badge tone={st.tone}>{st.label}</Badge></span>}
        subtitle={<span className="break-all">{web.url}</span>}
        actions={(
          <>
            <CopyLink text={web.url} />
            {web.status === 'published' ? <a href={web.url} target="_blank" rel="noreferrer" className={linkButton}><ExternalLink size={16} aria-hidden />Ver no ar</a> : null}
            <Button variant="secondary" onClick={() => void duplicate()}><CopyIcon size={16} aria-hidden />Duplicar</Button>
            {web.status === 'published'
              ? <Button variant="secondary" disabled={busy} onClick={() => void status('paused')}><Pause size={16} aria-hidden />Pausar</Button>
              : <Button disabled={busy} onClick={() => void status('published')}><Play size={16} aria-hidden />{web.status === 'paused' ? 'Voltar ao ar' : 'Publicar'}</Button>}
          </>
        )} />
      {err ? <Alert tone="error">{err.title}{err.errors.length ? <ul className="mt-1 list-disc pl-5">{err.errors.slice(0, 8).map((e, i) => <li key={i}>{e.message}</li>)}</ul> : null}</Alert> : null}
      {ok ? <Alert tone="success">{ok}</Alert> : null}
      {web.issues.length ? (
        <Alert tone={web.issues.some((i) => i.level === 'error') ? 'warning' : 'info'}>
          <ul className="list-disc pl-5">{web.issues.map((i, n) => <li key={n}>{i.level === 'error' ? 'Para publicar: ' : ''}{i.message}</li>)}</ul>
        </Alert>
      ) : null}
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{t.label}</button>
        ))}
      </div>

      {tab === 'config' ? (
        <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="Seções" className="flex gap-1 overflow-x-auto lg:flex-col">
            {SECTIONS.map((s) => (
              <button key={s.key} type="button" onClick={() => setSection(s.key)} aria-current={section === s.key ? 'true' : undefined}
                className={`whitespace-nowrap rounded-[6px] px-3 py-2 text-left text-sm ${section === s.key ? 'bg-accent-soft font-semibold text-ink' : 'text-muted hover:bg-surface-2'}`}>{s.label}</button>
            ))}
          </nav>
          <div className="flex min-w-0 flex-col gap-4">
            {section === 'video' ? <VideoSection c={cfg} up={up} name={name} slug={slug} setName={(v) => { setName(v); setDirty(true); }} setSlug={(v) => { setSlug(v); setDirty(true); }} err={err} /> : null}
            {section === 'schedule' ? <ScheduleSection c={cfg} up={up} /> : null}
            {section === 'registration' ? <RegistrationSection c={cfg} up={up} /> : null}
            {section === 'room' ? <RoomSection c={cfg} up={up} /> : null}
            {section === 'chat' ? <ChatSection c={cfg} up={up} /> : null}
            {section === 'offer' ? <OfferSection c={cfg} up={up} /> : null}
            {section === 'support' ? <SupportSection c={cfg} up={up} /> : null}
            {section === 'crm' ? <CrmSection c={cfg} up={up} /> : null}
            {section === 'tracking' ? <TrackingSection c={cfg} up={up} /> : null}
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-line bg-bg py-3">
              <Button onClick={() => void save()} disabled={busy || !dirty}><Save size={16} aria-hidden />Salvar</Button>
              <span className="text-[13px] text-muted">{dirty ? 'Alterações não salvas.' : 'Tudo salvo.'}</span>
              {web.status !== 'archived' ? <Button variant="ghost" className="ml-auto" onClick={() => { if (confirm('Arquivar este webinário? O link sai do ar.')) void status('archived'); }}><Trash2 size={16} aria-hidden />Arquivar</Button> : null}
            </div>
          </div>
        </div>
      ) : null}
      {tab === 'metrics' ? <MetricsTab id={id} /> : null}
      {tab === 'people' ? <PeopleTab id={id} /> : null}
      {tab === 'comments' ? <CommentsTab id={id} presenter={cfg.room.presenter} /> : null}
      {tab === 'support' ? <SupportTab id={id} /> : null}
    </div>
  );
}

type Up = <K extends keyof WebinarConfig>(k: K, patch: Partial<WebinarConfig[K]>) => void;

function VideoSection({ c, up, name, slug, setName, setSlug, err }: { c: WebinarConfig; up: Up; name: string; slug: string; setName: (v: string) => void; setSlug: (v: string) => void; err: ApiError | null }) {
  return (
    <>
      <Panel title="Nome e link">
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          <Field label="Nome (só aparece para a equipe)" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          <Field label="Final do link" value={slug} maxLength={60} onChange={(e) => setSlug(e.target.value.toLowerCase())} error={err?.fieldError('slug')}
            hint="Letras minúsculas, números e hífen. Cada webinário tem o seu link." />
        </div>
      </Panel>
      <Panel title="Vídeo" description="O vídeo fica no YouTube ou no Bunny e passa dentro da sala, sem os controles: ninguém volta, avança ou acelera.">
        <div className="flex flex-col gap-4 p-5">
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">Onde está o vídeo</legend>
            {([['youtube', 'YouTube (não listado)', 'Grátis. O player do YouTube fica escondido e travado; o YouTube pode não permitir esse uso.'],
              ['bunny', 'Bunny Stream', 'Pago por uso, sem marca e com o link protegido. Recomendado para vender.']] as const).map(([v, l, d]) => (
              <label key={v} className={`flex cursor-pointer items-start gap-2.5 rounded-[8px] border p-3 ${c.video.provider === v ? 'border-primary bg-accent-soft' : 'border-line'}`}>
                <input type="radio" name="provider" className="mt-1 size-4 accent-[var(--primary)]" checked={c.video.provider === v} onChange={() => up('video', { provider: v })} />
                <span><span className="block text-sm font-semibold">{l}</span><span className="block text-[13px] text-muted">{d}</span></span>
              </label>
            ))}
          </fieldset>
          {c.video.provider === 'youtube' ? (
            <Field label="Link do vídeo no YouTube" value={c.video.youtube} placeholder="https://youtu.be/…" onChange={(e) => up('video', { youtube: e.target.value })}
              hint="Suba o vídeo como Não listado (não Privado) e cole o link aqui." />
          ) : (
            <Field label="Endereço HLS do Bunny (playlist.m3u8)" value={c.video.hlsUrl} placeholder="https://vz-xxxx.b-cdn.net/…/playlist.m3u8" onChange={(e) => up('video', { hlsUrl: e.target.value })}
              hint="No Bunny: Stream › sua biblioteca › o vídeo › Copiar o “HLS Playlist URL”." />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <TimeField label="Duração do vídeo" value={c.video.durationSeconds} onChange={(v) => up('video', { durationSeconds: Math.max(60, v ?? 3600) })}
              hint="Exatamente como no vídeo (h:mm:ss). Define o fim da sessão." />
            <Field label="Imagem antes de começar (opcional)" value={c.video.poster} placeholder="https://…" onChange={(e) => up('video', { poster: e.target.value })} />
          </div>
        </div>
      </Panel>
    </>
  );
}

function ScheduleSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const s = c.schedule;
  return (
    <>
      <Panel title="Quando a aula passa">
        <div className="flex flex-col gap-4 p-5">
          <Select label="Tipo de sessão" value={s.mode} onChange={(e) => up('schedule', { mode: e.target.value as typeof s.mode })}>
            <option value="fixed">Horários fixos (ex.: todo dia às 20h)</option>
            <option value="jit">Just in time (a próxima sessão começa em poucos minutos)</option>
            <option value="on_click">Na hora do clique (começa quando a pessoa entra)</option>
          </Select>
          {s.mode === 'fixed' ? (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-medium">Horários</span>
                <div className="flex flex-wrap gap-2">
                  {s.times.map((t, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-[6px] border border-line px-2 py-1">
                      <input type="time" aria-label={`Horário ${i + 1}`} value={t} className="bg-transparent text-sm"
                        onChange={(e) => up('schedule', { times: s.times.map((x, j) => (j === i ? e.target.value || x : x)) })} />
                      <button type="button" aria-label="Tirar horário" className="text-muted hover:text-bad" onClick={() => up('schedule', { times: s.times.filter((_, j) => j !== i) })}>×</button>
                    </span>
                  ))}
                  <Button variant="secondary" onClick={() => up('schedule', { times: [...s.times, '12:00'].slice(0, 24) })}><Plus size={16} aria-hidden />Horário</Button>
                </div>
              </div>
              <fieldset className="flex flex-wrap gap-3">
                <legend className="mb-1 text-[13px] font-medium">Dias da semana</legend>
                {WEEKDAYS.map(([n, l]) => (
                  <label key={n} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={s.weekdays.includes(n)}
                      onChange={(e) => { const next = e.target.checked ? [...s.weekdays, n].sort() : s.weekdays.filter((x) => x !== n); if (next.length) up('schedule', { weekdays: next }); }} />{l}
                  </label>
                ))}
              </fieldset>
              <Field label="Só nestas datas (opcional)" value={s.dates.join(', ')} placeholder="2026-12-20, 2026-12-22"
                onChange={(e) => up('schedule', { dates: e.target.value.split(/[,\s]+/).map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 60) })}
                hint="Preenchido, vale só nessas datas (AAAA-MM-DD) em vez dos dias da semana." />
              <Field label="Entrar atrasado (minutos)" type="number" min={0} max={600} value={s.lateJoinMinutes}
                onChange={(e) => up('schedule', { lateJoinMinutes: Math.max(0, Math.min(600, Number(e.target.value) || 0)) })}
                hint="Quem se inscreve até X minutos depois do início entra na sessão que está passando (no ponto em que ela está)." />
            </>
          ) : null}
          {s.mode === 'jit' ? (
            <Field label="Uma sessão a cada (minutos)" type="number" min={5} max={120} value={s.jitMinutes}
              onChange={(e) => up('schedule', { jitMinutes: Math.max(5, Math.min(120, Number(e.target.value) || 15)) })} />
          ) : null}
          <Select label="Fuso horário" value={s.timezone} onChange={(e) => up('schedule', { timezone: e.target.value })}>
            {['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha', 'Europe/Lisbon', 'America/New_York'].map((z) => <option key={z} value={z}>{z}</option>)}
          </Select>
        </div>
      </Panel>
      <Panel title="Replay" description="Depois que a sessão acaba, a pessoa pode assistir de novo (com pausa, sem avançar) por algumas horas.">
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          <Check label="Liberar o replay" checked={c.replay.enabled} onChange={(v) => up('replay', { enabled: v })} />
          <Field label="Replay disponível por (horas)" type="number" min={1} max={720} value={c.replay.hours} disabled={!c.replay.enabled}
            onChange={(e) => up('replay', { hours: Math.max(1, Math.min(720, Number(e.target.value) || 24)) })} />
        </div>
      </Panel>
    </>
  );
}

function RegistrationSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const r = c.registration;
  return (
    <Panel title="Página de inscrição" description="Primeira página do link: título, promessa, por que participar e o formulário.">
      <div className="flex flex-col gap-4 p-5">
        <Field label="Título" value={r.headline} maxLength={200} placeholder="Como comprar seu imóvel sem juros" onChange={(e) => up('registration', { headline: e.target.value })} />
        <Textarea label="Subtítulo" value={r.subheadline} maxLength={600} rows={3} onChange={(e) => up('registration', { subheadline: e.target.value })} />
        <Textarea label="O que a pessoa vai aprender (um item por linha)" rows={5} value={r.bullets.join('\n')}
          onChange={(e) => up('registration', { bullets: e.target.value.split('\n').map((x) => x.slice(0, 160)).slice(0, 8) })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Imagem (opcional)" value={r.image} placeholder="https://…" onChange={(e) => up('registration', { image: e.target.value })} />
          <Field label="Texto do botão" value={r.buttonText} maxLength={40} onChange={(e) => up('registration', { buttonText: e.target.value })} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Check label="Pedir e-mail" checked={r.askEmail} onChange={(v) => up('registration', { askEmail: v })} />
          <Check label="E-mail obrigatório" checked={r.emailRequired} onChange={(v) => up('registration', { emailRequired: v })} />
          <Check label="Pedir WhatsApp" checked={r.askPhone} onChange={(v) => up('registration', { askPhone: v })} />
          <Check label="WhatsApp obrigatório" checked={r.phoneRequired} onChange={(v) => up('registration', { phoneRequired: v })} />
        </div>
      </div>
    </Panel>
  );
}

function RoomSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const r = c.room;
  return (
    <Panel title="Sala" description="Como a sala aparece para quem está assistindo.">
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Título da sala" value={r.title} maxLength={200} onChange={(e) => up('room', { title: e.target.value })} />
        <Field label="Apresentador (assina as mensagens da equipe)" value={r.presenter} maxLength={80} onChange={(e) => up('room', { presenter: e.target.value })} />
        <Field label="Selo durante a sessão" value={r.badgeText} maxLength={30} onChange={(e) => up('room', { badgeText: e.target.value })}
          hint="Ex.: “Transmissão agora”. Se escrever “AO VIVO” num vídeo gravado, a decisão é sua." />
        <Field label="Selo no replay" value={r.replayBadgeText} maxLength={30} onChange={(e) => up('room', { replayBadgeText: e.target.value })} />
        <Select label="Formato da sala" value={r.layout} onChange={(e) => up('room', { layout: e.target.value as typeof r.layout })}>
          <option value="classic">Clássica (vídeo e chat ao lado)</option>
          <option value="meet">Meet (cara de reunião)</option>
          <option value="live">Live (vídeo em pé 9:16, chat por cima no celular)</option>
        </Select>
        <Select label="Idioma da sala" value={r.language} onChange={(e) => up('room', { language: e.target.value as typeof r.language })}>
          <option value="pt">Português</option><option value="en">Inglês</option><option value="es">Espanhol</option>
        </Select>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Cor principal
          <input type="color" value={r.primary} onChange={(e) => up('room', { primary: e.target.value })} className="h-11 w-full rounded-[6px] border border-line-strong" />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Cor de fundo
          <input type="color" value={r.background} onChange={(e) => up('room', { background: e.target.value })} className="h-11 w-full rounded-[6px] border border-line-strong" />
        </label>
        <Field label="Logo (opcional)" value={r.logo} placeholder="https://…" onChange={(e) => up('room', { logo: e.target.value })} />
        <Check label="Mostrar o número de pessoas" checked={r.showViewers} onChange={(v) => up('room', { showViewers: v })} />
      </div>
      {r.showViewers ? <AudienceBox c={c} up={up} /> : null}
    </Panel>
  );
}

function AudienceBox({ c, up }: { c: WebinarConfig; up: Up }) {
  const r = c.room;
  const pts = [...r.liveAudience].sort((a, b) => a.at - b.at);
  const minutes = Math.max(1, Math.round(c.video.durationSeconds / 60));
  const [g, setG] = useState({ start: '100', peak: '1000', peakAt: String(Math.round(minutes / 2)), end: '700' });
  const set = (list: { at: number; viewers: number }[]) => up('room', { liveAudience: list.sort((a, b) => a.at - b.at).slice(0, 1000) });
  const num = (v: string) => Math.max(0, Math.round(Number(v.replace(/\D/g, '')) || 0));
  function generate() {
    const peakAt = Math.min(minutes, Math.max(0, num(g.peakAt)));
    // Sobe rápido até o pico e cai devagar até o fim (como numa live de verdade).
    set([
      { at: 0, viewers: num(g.start) },
      { at: Math.round(peakAt * 60 * 0.35), viewers: Math.round(num(g.start) + (num(g.peak) - num(g.start)) * 0.7) },
      { at: peakAt * 60, viewers: num(g.peak) },
      { at: Math.round((peakAt + (minutes - peakAt) * 0.6) * 60), viewers: Math.round(num(g.peak) - (num(g.peak) - num(g.end)) * 0.4) },
      { at: minutes * 60, viewers: num(g.end) },
    ]);
  }
  return (
    <div className="flex flex-col gap-4 border-t border-line p-5">
      <Select label="Número de pessoas mostrado" value={r.viewerMode} onChange={(e) => up('room', { viewerMode: e.target.value as 'real' | 'live' })}>
        <option value="real">Pessoas na sessão agora (contagem real)</option>
        <option value="live">Público da sua live original, minuto a minuto (“assistiram”)</option>
      </Select>
      {r.viewerMode === 'live' ? (
        <>
          <div className="flex flex-col gap-3 rounded-[8px] bg-surface-2 p-4">
            <p className="text-sm font-semibold">Jeito rápido: monte a curva com 4 números</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="No começo" inputMode="numeric" value={g.start} onChange={(e) => setG({ ...g, start: e.target.value })} />
              <Field label="No pico" inputMode="numeric" value={g.peak} onChange={(e) => setG({ ...g, peak: e.target.value })} />
              <Field label="Minuto do pico" inputMode="numeric" value={g.peakAt} onChange={(e) => setG({ ...g, peakAt: e.target.value })} />
              <Field label="No final" inputMode="numeric" value={g.end} onChange={(e) => setG({ ...g, end: e.target.value })} />
            </div>
            <Button variant="secondary" className="w-fit" onClick={generate}>Montar a curva</Button>
            <p className="text-[13px] text-muted">Depois dá para ajustar qualquer ponto na tabela abaixo. Entre os pontos, o número muda aos poucos.</p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-[13px] font-medium text-muted"><span>Minuto do vídeo</span><span>Pessoas</span><span className="w-9" /></div>
            {pts.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <input aria-label={`Minuto do ponto ${i + 1}`} inputMode="numeric" value={String(Math.round(p.at / 60))}
                  onChange={(e) => set(pts.map((x, j) => (j === i ? { ...x, at: Math.min(600, num(e.target.value)) * 60 } : x)))}
                  className="h-10 rounded-[6px] border border-line-strong bg-surface px-3 text-sm" />
                <input aria-label={`Pessoas no ponto ${i + 1}`} inputMode="numeric" value={p.viewers.toLocaleString('pt-BR')}
                  onChange={(e) => set(pts.map((x, j) => (j === i ? { ...x, viewers: num(e.target.value) } : x)))}
                  className="h-10 rounded-[6px] border border-line-strong bg-surface px-3 text-sm" />
                <button type="button" aria-label={`Tirar o ponto ${i + 1}`} className="h-9 w-9 rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"
                  onClick={() => set(pts.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            <Button variant="secondary" className="w-fit"
              onClick={() => set([...pts, { at: Math.min(minutes, Math.round((pts.at(-1)?.at ?? -600) / 60) + 10) * 60, viewers: pts.at(-1)?.viewers ?? 100 }])}>
              <Plus size={16} aria-hidden />Ponto
            </Button>
          </div>
          <p className="text-[13px] text-muted">
            Na sala aparece “👁 980 assistiram”: é o público da sua live original (YouTube Studio › Análise › Espectadores simultâneos).
          </p>
        </>
      ) : null}
    </div>
  );
}

function LiveCommentsBox({ c, up }: { c: WebinarConfig; up: Up }) {
  const list = c.chat.liveComments;
  const [raw, setRaw] = useState('');
  const [shift, setShift] = useState('0');
  const [msg, setMsg] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  function add(text: string, replace: boolean) {
    const sh = parseClock(shift.replace(/^-/, '')) ?? 0;
    const r = parseLiveChat(text, shift.trim().startsWith('-') ? -sh : sh);
    if (!r.items.length) { setMsg(`Não encontrei comentários com tempo nesse conteúdo${r.skipped ? ` (${r.skipped} linha(s) ignorada(s))` : ''}.`); return; }
    const next = (replace ? r.items : [...list, ...r.items]).sort((a, b) => a.at - b.at).slice(0, 6000);
    up('chat', { liveComments: next });
    setRaw('');
    setMsg(`${r.items.length} comentário(s) importado(s)${r.skipped ? `, ${r.skipped} ignorado(s) (sem tempo, sem texto ou antes do início)` : ''}. Clique em Salvar.`);
  }
  const shown = showAll ? list : list.slice(0, 50);
  return (
    <Panel title="Comentários do evento ao vivo" description="Os comentários reais do chat do seu ao vivo no YouTube, cada um no instante exato em que foi escrito. Aparecem no chat da sala no mesmo momento do vídeo.">
      <div className="flex flex-col gap-3 p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">Arquivo do chat (.json, .csv ou .txt)
            <input type="file" accept=".json,.jsonl,.csv,.txt,application/json,text/csv,text/plain" className="text-sm"
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) add(await f.text(), false); e.target.value = ''; }} />
          </label>
          <Field label="Ajuste de tempo" value={shift} onChange={(e) => setShift(e.target.value)} placeholder="0"
            hint="Ex.: -2:30 se o vídeo gravado começa 2min30 depois do início do ao vivo." />
        </div>
        <Textarea label="Ou cole aqui (uma linha por comentário: tempo | nome | mensagem)" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)}
          placeholder={'0:45 | Fernanda | pensei nisso justamente hoje cedo 😮\n1:02 | Bruno | bons pensamentos pra quem tá aqui\n12:30 | Marcela | tudo bem'} />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!raw.trim()} onClick={() => add(raw, false)}>Adicionar</Button>
          {list.length ? <Button variant="ghost" onClick={() => { if (confirm(`Apagar os ${list.length} comentários importados?`)) up('chat', { liveComments: [] }); }}><Trash2 size={16} aria-hidden />Apagar todos</Button> : null}
        </div>
        {msg ? <Alert tone="info">{msg}</Alert> : null}
        <p className="text-[13px] text-muted">
          Aceita o <b>live_chat.json do yt-dlp</b> (yt-dlp --write-subs --sub-langs live_chat LINK), o JSON do chat-downloader, uma planilha CSV (tempo, nome, mensagem) ou o texto colado.
          {list.length ? ` ${list.length} comentário(s) importado(s), de ${clock(list[0]!.at)} a ${clock(list.at(-1)!.at)}.` : ''}
        </p>
        {list.length ? (
          <ul className="max-h-80 overflow-y-auto rounded-[8px] border border-line text-sm">
            {shown.map((m, i) => (
              <li key={i} className="flex items-start gap-3 border-b border-line px-3 py-1.5 last:border-0">
                <span className="w-16 shrink-0 tabular-nums text-muted">{clock(m.at)}</span>
                <span className="min-w-0 flex-1"><b className="text-muted">{m.author}</b> {m.text}</span>
                <button type="button" aria-label="Tirar comentário" className="text-muted hover:text-bad" onClick={() => up('chat', { liveComments: list.filter((x) => x !== m) })}>×</button>
              </li>
            ))}
          </ul>
        ) : null}
        {list.length > 50 && !showAll ? <Button variant="ghost" className="w-fit" onClick={() => setShowAll(true)}>Ver todos ({list.length})</Button> : null}
      </div>
    </Panel>
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

function ChatSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const ch = c.chat;
  const [bulk, setBulk] = useState('');
  const sorted = useMemo(() => [...ch.messages].sort((a, b) => a.at - b.at), [ch.messages]);
  const setMsgs = (m: ScheduledMessage[]) => up('chat', { messages: m.slice(0, 400) });
  function importBulk() {
    const lines = bulk.split('\n').map((l) => l.trim()).filter(Boolean);
    const add: ScheduledMessage[] = [];
    for (const l of lines) {
      const [t, a, ...rest] = l.split('|').map((x) => x.trim());
      const at = t ? parseClock(t) : null;
      if (at == null || !rest.length || !a) continue;
      add.push({ id: newId(), at, author: a.slice(0, 80), text: rest.join(' | ').slice(0, 500), pinned: false });
    }
    if (add.length) { setMsgs([...ch.messages, ...add]); setBulk(''); }
  }
  return (
    <>
      <Panel title="Chat">
        <div className="flex flex-col gap-3 p-5">
          <Check label="Mostrar o chat" checked={ch.enabled} onChange={(v) => up('chat', { enabled: v })} />
          <Check label="Deixar as pessoas comentarem" hint="Desligado, o chat só mostra as mensagens (“Comentários desativados…”)." checked={ch.allowComments} onChange={(v) => up('chat', { allowComments: v })} />
          <Check label="Repetir comentários reais de turmas anteriores" hint="Só os que você aprovar na aba Comentários. Voltam no mesmo minuto do vídeo, com o primeiro nome de quem escreveu."
            checked={ch.replayComments} onChange={(v) => up('chat', { replayComments: v })} />
        </div>
      </Panel>
      <LiveCommentsBox c={c} up={up} />
      <Panel title="Mensagens programadas" description="Mensagens suas ou da equipe que aparecem no chat em um minuto exato do vídeo (ex.: “Bônus liberado!”). Assinadas por quem você escolher.">
        <div className="flex flex-col gap-3 p-5">
          {sorted.length ? (
            <ul className="flex flex-col gap-2">
              {sorted.map((m) => (
                <li key={m.id} className="grid gap-2 rounded-[8px] border border-line p-3 sm:grid-cols-[110px_160px_minmax(0,1fr)_auto]">
                  <TimeField label="No minuto" value={m.at} onChange={(v) => setMsgs(ch.messages.map((x) => (x.id === m.id ? { ...x, at: v ?? 0 } : x)))} />
                  <Field label="Assinado por" value={m.author} maxLength={80} onChange={(e) => setMsgs(ch.messages.map((x) => (x.id === m.id ? { ...x, author: e.target.value } : x)))} />
                  <Field label="Mensagem" value={m.text} maxLength={500} onChange={(e) => setMsgs(ch.messages.map((x) => (x.id === m.id ? { ...x, text: e.target.value } : x)))} />
                  <div className="flex items-end gap-2">
                    <Check label="Fixar" checked={m.pinned} onChange={(v) => setMsgs(ch.messages.map((x) => (x.id === m.id ? { ...x, pinned: v } : x)))} />
                    <Button variant="ghost" aria-label="Apagar mensagem" onClick={() => setMsgs(ch.messages.filter((x) => x.id !== m.id))}><Trash2 size={16} aria-hidden /></Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nenhuma mensagem programada.</p>}
          <Button variant="secondary" className="w-fit" onClick={() => setMsgs([...ch.messages, { id: newId(), at: sorted.at(-1)?.at ?? 0, author: c.room.presenter || 'Equipe', text: '', pinned: false }])}>
            <Plus size={16} aria-hidden />Mensagem
          </Button>
          <Textarea label="Colar várias de uma vez (uma por linha: tempo | quem assina | mensagem)" rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)}
            placeholder={'05:00 | Rhus | Quem está gostando digita 1 😊\n42:30 | Equipe | Bônus liberado só para quem está aqui!'} />
          <Button variant="secondary" className="w-fit" disabled={!bulk.trim()} onClick={importBulk}>Adicionar as linhas</Button>
        </div>
      </Panel>
    </>
  );
}

function OfferSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const o = c.offer;
  const setVar = (key: OfferVariant['key'], patch: Partial<OfferVariant>) => up('offer', { variants: o.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) });
  const freeKey = (['A', 'B', 'C', 'D'] as const).find((k) => !o.variants.some((v) => v.key === k));
  return (
    <>
      <Panel title="Oferta" description="O cartão da oferta aparece abaixo do vídeo (no celular, entre o vídeo e o chat) no minuto escolhido.">
        <div className="flex flex-col gap-4 p-5">
          <Check label="Mostrar a oferta" checked={o.enabled} onChange={(v) => up('offer', { enabled: v })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TimeField label="Aparece no minuto" value={o.showAt} onChange={(v) => up('offer', { showAt: v ?? 0 })} />
            <TimeField label="Some no minuto (opcional)" value={o.hideAt} allowEmpty onChange={(v) => up('offer', { hideAt: v })} />
            <Field label="Título" value={o.title} maxLength={200} placeholder="Mentoria Consórcio Inteligente" onChange={(e) => up('offer', { title: e.target.value })} />
            <Field label="Descrição curta" value={o.description} maxLength={600} onChange={(e) => up('offer', { description: e.target.value })} />
            <Field label="Preço" value={o.price} maxLength={60} placeholder="R$ 997" onChange={(e) => up('offer', { price: e.target.value })} />
            <Field label="Preço riscado (opcional)" value={o.oldPrice} maxLength={60} placeholder="R$ 1.997" onChange={(e) => up('offer', { oldPrice: e.target.value })} />
            <Field label="Parcelas (opcional)" value={o.installments} maxLength={80} placeholder="ou 12x de R$ 99,70" onChange={(e) => up('offer', { installments: e.target.value })} />
            <Field label="Texto do botão" value={o.buttonText} maxLength={40} onChange={(e) => up('offer', { buttonText: e.target.value })} />
            <Field label="Link do checkout" value={o.url} placeholder="https://payfast.greenn.com.br/…" onChange={(e) => up('offer', { url: e.target.value })}
              hint="O nome, o e-mail, o WhatsApp e as UTMs da pessoa vão junto no link." />
            <Field label="Contador da condição (minutos, 0 = sem)" type="number" min={0} max={600} value={o.countdownMinutes}
              onChange={(e) => up('offer', { countdownMinutes: Math.max(0, Math.min(600, Number(e.target.value) || 0)) })}
              hint="Conta a partir de quando a oferta aparece. Use só se a condição acabar de verdade." />
          </div>
          <Check label="Avisar na sala quando alguém comprar" hint="Só compras reais deste webinário, que chegam pela Greenn (Configurações › API e n8n › Greenn)."
            checked={c.purchaseNotices.enabled} onChange={(v) => up('purchaseNotices', { enabled: v })} />
        </div>
      </Panel>
      <Panel title="Teste A/B/C/D" description="Cada inscrito cai numa variante. O que ficar vazio usa a oferta acima. Compare na aba Métricas e fique com a que converte mais.">
        <div className="flex flex-col gap-3 p-5">
          {o.variants.map((v) => (
            <div key={v.key} className="flex flex-col gap-3 rounded-[8px] border border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Variante {v.key}</span>
                <div className="flex items-center gap-3">
                  <Check label="Ativa" checked={v.active} onChange={(x) => setVar(v.key, { active: x })} />
                  <Button variant="ghost" aria-label={`Apagar variante ${v.key}`} onClick={() => up('offer', { variants: o.variants.filter((x) => x.key !== v.key) })}><Trash2 size={16} aria-hidden /></Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Título" value={v.title} maxLength={200} onChange={(e) => setVar(v.key, { title: e.target.value })} />
                <Field label="Preço" value={v.price} maxLength={60} onChange={(e) => setVar(v.key, { price: e.target.value })} />
                <Field label="Preço riscado" value={v.oldPrice} maxLength={60} onChange={(e) => setVar(v.key, { oldPrice: e.target.value })} />
                <Field label="Parcelas" value={v.installments} maxLength={80} onChange={(e) => setVar(v.key, { installments: e.target.value })} />
                <Field label="Texto do botão" value={v.buttonText} maxLength={40} onChange={(e) => setVar(v.key, { buttonText: e.target.value })} />
                <Field label="Link do checkout" value={v.url} onChange={(e) => setVar(v.key, { url: e.target.value })} />
                <TimeField label="Aparece no minuto" value={v.showAt} allowEmpty onChange={(x) => setVar(v.key, { showAt: x })} />
              </div>
            </div>
          ))}
          {freeKey ? (
            <Button variant="secondary" className="w-fit" onClick={() => up('offer', { variants: [...o.variants, { key: freeKey, active: true, title: '', price: '', oldPrice: '', installments: '', buttonText: '', url: '', showAt: null }] })}>
              <Plus size={16} aria-hidden />Variante {freeKey}
            </Button>
          ) : null}
          {o.variants.length === 1 ? <p className="text-[13px] text-muted">Com uma variante só, todos veem ela. Adicione a variante seguinte para testar.</p> : null}
        </div>
      </Panel>
    </>
  );
}

function SupportSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const s = c.support;
  return (
    <Panel title="Suporte" description="Aba “Suporte” na sala: conversa particular da pessoa com a equipe (responda na aba Suporte daqui) ou com a IA da empresa.">
      <div className="flex flex-col gap-4 p-5">
        <Check label="Mostrar a aba Suporte" checked={s.enabled} onChange={(v) => up('support', { enabled: v })} />
        <Check label="A IA da empresa responde as dúvidas" hint="Usa a IA de Configurações › Integrações (OpenAI ou Claude). O que ela não souber, fica para a equipe."
          checked={s.ai} onChange={(v) => up('support', { ai: v })} />
        <Textarea label="Informações para a IA responder" rows={8} maxLength={4000} value={s.instructions} onChange={(e) => up('support', { instructions: e.target.value })}
          placeholder={'Acesso: 1 ano.\nPagamento: cartão em até 12x, Pix ou boleto.\nGarantia: 7 dias.\nCertificado: sim, ao concluir.'} />
      </div>
    </Panel>
  );
}

function CrmSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const pipes = usePipelines().data ?? [];
  const pipe = pipes.find((p) => p.id === c.crm.pipelineId);
  const tags = c.crm.tags;
  const setTags = (k: keyof typeof tags, v: string[]) => up('crm', { tags: { ...tags, [k]: v } });
  return (
    <>
      <Panel title="Contato e negócio" description="Cada inscrito vira contato no CRM (sem duplicar, pelo WhatsApp ou e-mail) com a origem das UTMs.">
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          <Select label="Criar negócio no funil (opcional)" value={c.crm.pipelineId ?? ''} onChange={(e) => up('crm', { pipelineId: e.target.value || null, stageId: null })}>
            <option value="">Não criar negócio</option>
            {pipes.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select label="Etapa" value={c.crm.stageId ?? ''} disabled={!pipe} onChange={(e) => up('crm', { stageId: e.target.value || null })}>
            <option value="">Primeira etapa</option>
            {(pipe?.stages ?? []).filter((s) => s.kind === 'open').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </div>
      </Panel>
      <Panel title="Etiquetas para o follow-up" description="Cada etapa põe etiquetas no contato e dispara as automações “Webinário: …” (Automações › Nova). Assim cada grupo recebe a sua sequência.">
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <TagPicker label="Inscreveu" value={tags.registered} onChange={(v) => setTags('registered', v)} />
          <TagPicker label="Entrou na sala" value={tags.attended} onChange={(v) => setTags('attended', v)} />
          <TagPicker label="Clicou na oferta" value={tags.offerClicked} onChange={(v) => setTags('offerClicked', v)} />
          <TagPicker label="Comprou" value={tags.purchased} onChange={(v) => setTags('purchased', v)} />
          <TagPicker label="Não compareceu" value={tags.missed} onChange={(v) => setTags('missed', v)} />
          <TagPicker label="Saiu antes da oferta" value={tags.leftEarly} onChange={(v) => setTags('leftEarly', v)} />
        </div>
      </Panel>
    </>
  );
}

function TrackingSection({ c, up }: { c: WebinarConfig; up: Up }) {
  const t = c.tracking;
  return (
    <Panel title="Rastreamento" description="PageView na inscrição e na sala, Lead ao se inscrever, ViewContent quando a oferta aparece e InitiateCheckout no clique.">
      <div className="grid gap-3 p-5 sm:grid-cols-3">
        <Field label="Pixel do Meta" value={t.metaPixelId} placeholder="123456789012345" onChange={(e) => up('tracking', { metaPixelId: e.target.value.trim() })} />
        <Field label="Google Tag Manager" value={t.gtmId} placeholder="GTM-XXXX" onChange={(e) => up('tracking', { gtmId: e.target.value.trim() })} />
        <Field label="Google Analytics 4" value={t.ga4Id} placeholder="G-XXXX" onChange={(e) => up('tracking', { ga4Id: e.target.value.trim() })} />
      </div>
    </Panel>
  );
}

// ---- Métricas, inscritos, comentários e suporte --------------------------------------

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface p-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {sub ? <p className="text-[13px] text-muted">{sub}</p> : null}
    </div>
  );
}
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');

function MetricsTab({ id }: { id: string }) {
  const m = useLoad(() => api<Metrics>('GET', `/api/v1/webinars/${id}/metrics`), [id]);
  if (m.error) return <LoadError error={m.error} retry={m.reload} />;
  if (!m.data) return <Loading />;
  const t = m.data.totals;
  const max = Math.max(1, ...m.data.retention.map((r) => r.viewers));
  const minutes = Math.ceil(m.data.durationSeconds / 60);
  const byMinute = new Map(m.data.retention.map((r) => [r.minute, r.viewers]));
  const best = [...m.data.variants].sort((a, b) => b.conversion - a.conversion)[0];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Inscritos" value={t.registered} />
        <Stat label="Assistiram" value={t.attended} sub={`${pct(t.attended, t.registered)} dos inscritos · ${t.replay} no replay`} />
        <Stat label="Chegaram na oferta" value={t.reachedOffer} sub={pct(t.reachedOffer, t.attended)} />
        <Stat label="Clicaram na oferta" value={t.clicked} sub={pct(t.clicked, t.attended)} />
        <Stat label="Compraram" value={t.purchased} sub={`${pct(t.purchased, t.attended)} de quem assistiu`} />
        <Stat label="Faturamento" value={brl(t.revenueCents)} sub="compras aprovadas na Greenn" />
      </div>
      <Panel title="Retenção do vídeo" description="Quantas pessoas chegaram em cada minuto. Onde a barra cai, o público sai.">
        <div className="p-5">
          <div className="flex h-40 items-end gap-px" role="img" aria-label="Pessoas por minuto do vídeo">
            {Array.from({ length: minutes }, (_, i) => {
              const v = byMinute.get(i) ?? 0;
              const offer = Math.floor(m.data!.offerShowAt / 60) === i;
              return <div key={i} title={`Minuto ${i}: ${v}`} className={`flex-1 rounded-t-[2px] ${offer ? 'bg-warn' : 'bg-primary'}`} style={{ height: `${(v / max) * 100}%`, minHeight: v ? 2 : 0 }} />;
            })}
          </div>
          <div className="mt-1 flex justify-between text-[12px] text-muted"><span>0 min</span><span>oferta em {clock(m.data.offerShowAt)} (barra amarela)</span><span>{minutes} min</span></div>
        </div>
      </Panel>
      {m.data.variants.length > 1 ? (
        <Panel title="Teste A/B/C/D" description={best ? `A variante ${best.key} converte mais até agora (${pct(best.purchased, best.attended)}).` : undefined}>
          <div className="overflow-x-auto p-5">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted"><th className="py-1">Variante</th><th>Inscritos</th><th>Assistiram</th><th>Clicaram</th><th>Compraram</th><th>Conversão</th><th>Faturamento</th></tr></thead>
              <tbody>{m.data.variants.map((v) => (
                <tr key={v.key} className="border-t border-line"><td className="py-2 font-semibold">{v.key}</td><td>{v.registered}</td><td>{v.attended}</td><td>{v.clicked}</td><td>{v.purchased}</td><td>{pct(v.purchased, v.attended)}</td><td>{brl(v.revenueCents)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      ) : null}
      <Panel title="Sessões">
        <div className="overflow-x-auto p-5">
          {m.data.sessions.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted"><th className="py-1">Sessão</th><th>Inscritos</th><th>Assistiram</th><th>Compraram</th></tr></thead>
              <tbody>{m.data.sessions.map((s) => (
                <tr key={s.sessionAt} className="border-t border-line"><td className="py-2">{dateTime.format(new Date(s.sessionAt))}</td><td>{s.registered}</td><td>{s.attended} ({pct(s.attended, s.registered)})</td><td>{s.purchased}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm text-muted">Ainda sem inscritos.</p>}
        </div>
      </Panel>
    </div>
  );
}

type Person = {
  id: string; name: string | null; email: string | null; phone: string | null; session_at: string; variant: string; joined_at: string | null; replay: boolean;
  max_second: number; watched_seconds: number; offer_clicked_at: string | null; purchased_at: string | null; purchase_cents: number | null; contact_id: string | null;
  created_at: string; utm_source: string | null; utm_campaign: string | null; utm_content: string | null;
};
function PeopleTab({ id }: { id: string }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(search), 300); return () => clearTimeout(t); }, [search]);
  const list = useLoad(() => api<{ items: Person[] }>('GET', `/api/v1/webinars/${id}/registrations${q ? `?search=${encodeURIComponent(q)}` : ''}`).then((r) => r.items), [id, q]);
  return (
    <div className="flex flex-col gap-3">
      <SearchBox value={search} onChange={setSearch} label="Buscar por nome, e-mail ou WhatsApp" className="max-w-md" />
      {list.error ? <LoadError error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : !list.data.length ? <Empty title="Ninguém inscrito ainda" /> : (
        <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted"><th className="p-3">Pessoa</th><th>Sessão</th><th>Assistiu</th><th>Oferta</th><th>Compra</th><th>Origem</th></tr></thead>
            <tbody>{list.data.map((p) => (
              <tr key={p.id} className="border-t border-line align-top">
                <td className="p-3">
                  {p.contact_id ? <a className="font-medium hover:underline" href={`/contatos/${p.contact_id}`}>{p.name ?? '—'}</a> : <span className="font-medium">{p.name ?? '—'}</span>}
                  <span className="block text-[13px] text-muted">{[p.email, p.phone].filter(Boolean).join(' · ')}</span>
                </td>
                <td className="py-3">{dateTime.format(new Date(p.session_at))}<span className="block text-[13px] text-muted">variante {p.variant}</span></td>
                <td className="py-3">{p.joined_at ? `${clock(p.watched_seconds)}${p.replay ? ' (replay)' : ''}` : <span className="text-muted">não entrou</span>}<span className="block text-[13px] text-muted">até {clock(p.max_second)}</span></td>
                <td className="py-3">{p.offer_clicked_at ? 'clicou' : '—'}</td>
                <td className="py-3">{p.purchased_at ? <Badge tone="ok">{p.purchase_cents ? brl(p.purchase_cents) : 'comprou'}</Badge> : '—'}</td>
                <td className="py-3 text-[13px] text-muted">{[p.utm_source, p.utm_campaign, p.utm_content].filter(Boolean).join(' · ') || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type Comment = { id: string; author_name: string; text: string; video_second: number; session_at: string | null; replay_approved: boolean; hidden: boolean; created_at: string };
function CommentsTab({ id, presenter }: { id: string; presenter: string }) {
  const list = useLoad(() => api<{ items: Comment[] }>('GET', `/api/v1/webinars/${id}/comments`).then((r) => r.items), [id]);
  const [text, setText] = useState('');
  const [author, setAuthor] = useState(presenter || 'Equipe');
  const [msg, setMsg] = useState<string | null>(null);
  async function moderate(c: Comment, patch: { replayApproved?: boolean; hidden?: boolean }) {
    await api('PATCH', `/api/v1/webinars/${id}/comments/${c.id}`, patch).catch(() => undefined);
    await list.reload();
  }
  async function sendNow() {
    try {
      const r = await api<{ sessions: number }>('POST', `/api/v1/webinars/${id}/team-message`, { text, author });
      setMsg(r.sessions ? `Enviada para ${r.sessions} sessão(ões) passando agora.` : 'Nenhuma sessão passando agora: a mensagem não foi enviada.');
      if (r.sessions) setText('');
    } catch (e) { setMsg(e instanceof ApiError ? e.title : 'Não foi possível enviar.'); }
  }
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Falar no chat agora" description="Aparece para todo mundo nas sessões que estão passando neste momento.">
        <div className="grid gap-3 p-5 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end">
          <Field label="Assinado por" value={author} maxLength={80} onChange={(e) => setAuthor(e.target.value)} />
          <Field label="Mensagem" value={text} maxLength={800} onChange={(e) => setText(e.target.value)} />
          <Button disabled={!text.trim()} onClick={() => void sendNow()}><Send size={16} aria-hidden />Enviar</Button>
          {msg ? <p className="text-[13px] text-muted sm:col-span-3">{msg}</p> : null}
        </div>
      </Panel>
      <Panel title="Comentários das pessoas" description="Aprove os bons para voltarem no mesmo minuto do vídeo nas próximas sessões (com o primeiro nome de quem escreveu). Esconda o que não deve aparecer.">
        <div className="p-5">
          {list.error ? <LoadError error={list.error} retry={list.reload} /> : !list.data ? <Loading /> : !list.data.length ? <p className="text-sm text-muted">Ainda sem comentários.</p> : (
            <ul className="flex flex-col divide-y divide-line">
              {list.data.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className={`text-sm ${c.hidden ? 'text-muted line-through' : ''}`}><b>{c.author_name}</b> {c.text}</p>
                    <p className="text-[13px] text-muted">no minuto {clock(c.video_second)} · {dateTime.format(new Date(c.created_at))}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant={c.replay_approved ? 'primary' : 'secondary'} onClick={() => void moderate(c, { replayApproved: !c.replay_approved })}>{c.replay_approved ? 'Aprovado para repetir' : 'Aprovar para repetir'}</Button>
                    <Button variant="ghost" onClick={() => void moderate(c, { hidden: !c.hidden })}>{c.hidden ? 'Mostrar' : 'Esconder'}</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
    </div>
  );
}

type Thread = { registrationId: string; name: string | null; email: string | null; phone: string | null; waiting: boolean; lastAt: string; messages: { from: 'person' | 'team'; text: string; byAi: boolean; author: string; at: string }[] };
function SupportTab({ id }: { id: string }) {
  const list = useLoad(() => api<{ items: Thread[] }>('GET', `/api/v1/webinars/${id}/support`).then((r) => r.items), [id]);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const reload = list.reload;
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 10000); return () => clearInterval(t); }, [reload]);
  if (list.error) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Loading />;
  if (!list.data.length) return <Empty title="Nenhuma dúvida ainda">As perguntas da aba Suporte da sala aparecem aqui. Atualiza sozinho.</Empty>;
  const cur = list.data.find((t) => t.registrationId === open) ?? list.data[0]!;
  async function reply() {
    await api('POST', `/api/v1/webinars/${id}/support/${cur.registrationId}`, { text }).catch(() => undefined);
    setText('');
    await list.reload();
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <ul className="flex flex-col gap-1">
        {list.data.map((t) => (
          <li key={t.registrationId}>
            <button type="button" onClick={() => setOpen(t.registrationId)}
              className={`w-full rounded-[8px] border px-3 py-2 text-left text-sm ${t.registrationId === cur.registrationId ? 'border-primary bg-accent-soft' : 'border-line bg-surface'}`}>
              <span className="flex items-center justify-between gap-2 font-medium">{t.name ?? 'Participante'}{t.waiting ? <Badge tone="warn">aguardando</Badge> : null}</span>
              <span className="block truncate text-[13px] text-muted">{t.messages.at(-1)?.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <Panel title={cur.name ?? 'Participante'} description={[cur.email, cur.phone].filter(Boolean).join(' · ')}>
        <div className="flex flex-col gap-3 p-5">
          <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {cur.messages.map((m, i) => (
              <li key={i} className={`max-w-[80%] rounded-[10px] px-3 py-2 text-sm ${m.from === 'person' ? 'self-start bg-surface-2' : 'self-end bg-accent-soft'}`}>
                <span className="block text-[12px] text-muted">{m.from === 'person' ? (cur.name ?? 'Participante') : m.byAi ? 'IA' : m.author} · {dateTime.format(new Date(m.at))}</span>
                {m.text}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input aria-label="Resposta" value={text} maxLength={800} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) void reply(); }}
              className="h-11 flex-1 rounded-[6px] border border-line-strong bg-surface px-3 text-sm" placeholder="Responder…" />
            <Button disabled={!text.trim()} onClick={() => void reply()}><Send size={16} aria-hidden />Responder</Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
