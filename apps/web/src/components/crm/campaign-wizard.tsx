'use client';
import { PurchaseRuleFields } from './purchase-rule';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Mail, MessageCircle, Phone, Send, CalendarClock, Save, Sparkles } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { phone } from '@/lib/crm';
import { dateTime } from '@/lib/admin-types';
import { channelOfKind, cleanLinkEnd, defaultParams, slotHint, slotLink, fillHeader, fillTemplate, renderTemplate, slotLabel, templateSlots, type QuickReply, type SendAccount, type WaTemplate } from '@/lib/messages';
import { CAMPAIGN_VARIABLES, EXTRA_WHEN, emptyAudience, emptyVoice, greetingNow, type Audience, type AudiencePreview, type Campaign, type CampaignChannel, type VoiceSettings } from '@/lib/campaigns';
import type { VoiceProvider } from '@/lib/voice';
import { FLOW_STATUS, type FlowItem } from '@/lib/instagram';
import { useSession } from '@/components/shell/session';
import { useDirectory, usePipelines } from './data';
import { TagPicker } from './pickers';
import { DealGroupsEditor, PaceFields, paceToApi, type Pace } from './campaign-audience';
import { VoiceContent } from './campaign-voice';
import { OddNames } from './odd-names';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';

const STEPS = ['Geral', 'Audiência', 'Conteúdo', 'Configurações', 'Revisão'] as const;

type Draft = {
  name: string; description: string; channel: CampaignChannel | ''; audience: Audience; accountId: string; subject: string; body: string;
  perMinute: number; useWindow: boolean; windowStart: string; windowEnd: string; optOutHint: boolean; when: 'now' | 'later'; scheduledAt: string;
  templateId: string; templateParams: string[];
  /** WhatsApp oficial: transmissão com fluxo (modelo com botões que continuam a conversa). */
  useFlow: boolean; flowId: string;
  /** Dias, limites por hora e por dia e pausa programada. */
  pace: Pace;
  /** Etiqueta para quem recebeu com sucesso. */
  successTagIds: string[];
  /** Voz: operadora, áudio e opções da ligação. */
  voiceProviderId: string; audioFileId: string; voice: VoiceSettings;
  /** Três versões da mensagem (a original e duas da IA, revisadas), sorteadas por contato. */
  useVariants: boolean; variants: [string, string]; variantsOk: boolean;
};

export type CampaignPreset = { flowId?: string | null; broadcast?: boolean };

function fromCampaign(c: Campaign | null, preset?: CampaignPreset): Draft {
  return {
    name: c?.name ?? '', description: c?.description ?? '', channel: c?.channel ?? '',
    audience: legacyDeals({ ...emptyAudience(), ...(c?.audience ?? {}) }), accountId: c?.accountId ?? '', subject: c?.subject ?? '', body: c?.body ?? '',
    perMinute: c?.perMinute ?? 10, useWindow: !!c?.windowStart, windowStart: c?.windowStart ?? '08:00', windowEnd: c?.windowEnd ?? '20:00',
    optOutHint: c?.optOutHint ?? true, when: c?.scheduledAt && c.status === 'scheduled' ? 'later' : 'now',
    scheduledAt: c?.scheduledAt ? toLocalInput(new Date(c.scheduledAt)) : '',
    templateId: c?.templateId ?? '', templateParams: c?.templateParams ?? [],
    useFlow: !!c?.flowId || (!c && !!(preset?.flowId || preset?.broadcast)), flowId: c?.flowId ?? (!c ? preset?.flowId ?? '' : ''),
    successTagIds: c?.successTagIds ?? (c?.successTagId ? [c.successTagId] : []),
    voiceProviderId: c?.voiceProviderId ?? '', audioFileId: c?.audioFileId ?? '', voice: { ...emptyVoice(), ...(c?.voice ?? {}) },
    useVariants: !!c?.bodyVariants?.length, variants: [c?.bodyVariants?.[0] ?? '', c?.bodyVariants?.[1] ?? ''], variantsOk: !!c?.bodyVariants?.length,
    pace: {
      windowDays: c?.windowDays ?? [], maxPerHour: c?.maxPerHour ? String(c.maxPerHour) : '', maxPerDay: c?.maxPerDay ? String(c.maxPerDay) : '',
      pauseAt: c?.pauseAt ? toLocalInput(new Date(c.pauseAt)) : '',
    },
    ...(!c && (preset?.flowId || preset?.broadcast) ? { channel: 'whatsapp' as const } : {}),
  };
}

/** Campanha antiga (um funil e uma etapa): vira um grupo de negócio na tela nova. */
function legacyDeals(a: Audience): Audience {
  if (!a.pipelineId) return a;
  return { ...a, deals: [...(a.deals ?? []), { pipelineId: a.pipelineId, stageIds: a.stageId ? [a.stageId] : [], status: 'open' }], pipelineId: null, stageId: null };
}

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Os campos de um passo que impedem seguir, com a mensagem. */
function problems(d: Draft, step: number, preview: AudiencePreview | null, cloud: WaTemplate | null | 'pick' | 'flow', paused = false): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (!d.name.trim()) e.name = 'Informe o nome da campanha.';
    if (!d.channel) e.channel = 'Escolha o tipo de campanha.';
  }
  if (step === 1 && preview && preview.eligible === 0) e.audience = 'Ninguém deste público pode receber. Mude os filtros.';
  if (step === 2 && d.channel === 'voice') {
    if (!d.voiceProviderId) e.voiceProviderId = 'Escolha a operadora.';
    // Velip: o áudio pode ser um já cadastrado lá ou texto falado.
    if (!d.audioFileId && !d.voice.tts && !d.voice.providerAudioId) e.audioFileId = 'Escolha ou grave o áudio da ligação.';
    if (d.voice.tts && !d.voice.tts.text.trim()) e['voice.tts.text'] = 'Escreva o texto que será falado.';
    if (d.voice.transfer && !d.voice.transfer.to.trim()) e['voice.transfer.to'] = 'Informe para onde transferir.';
    if (d.voice.whatsapp?.when === 'by_result') {
      if (![d.voice.whatsapp.text, d.voice.whatsapp.machineText, d.voice.whatsapp.missedText].some((t) => t?.trim())) e['voice.whatsapp.text'] = 'Escreva ao menos uma das mensagens do WhatsApp.';
    } else if (d.voice.whatsapp && !d.voice.whatsapp.text.trim()) e['voice.whatsapp.text'] = 'Escreva a mensagem do WhatsApp.';
    if (d.voice.whatsapp && !d.voice.whatsapp.accountId) e['voice.whatsapp.accountId'] = 'Escolha o WhatsApp.';
    if (d.voice.sms && !d.voice.sms.text.trim()) e['voice.sms.text'] = 'Escreva o SMS.';
  } else if (step === 2) {
    if (!d.accountId) e.accountId = d.channel === 'email' ? 'Escolha a conta de e-mail.' : 'Escolha o WhatsApp.';
    if (d.channel === 'email' && !d.subject.trim()) e.subject = 'Escreva o assunto.';
    if (cloud === 'flow') { if (!d.flowId) e.flowId = 'Escolha o fluxo da transmissão.'; }
    else if (cloud === 'pick') e.templateId = 'No WhatsApp oficial, escolha um modelo aprovado.';
    else if (cloud) {
      if (d.templateParams.slice(0, templateSlots(cloud)).filter((v) => v.trim()).length < templateSlots(cloud)) e.templateParams = 'Preencha todas as variáveis do modelo.';
    } else if (!d.body.trim()) e.body = 'Escreva a mensagem.';
    else if (d.useVariants && d.channel !== 'voice') {
      if (!d.variants[0].trim() || !d.variants[1].trim()) e.variants = 'Gere (ou escreva) as duas versões, ou desligue a opção.';
      else if (!d.variantsOk) e.variants = 'Revise as versões e marque que aprova.';
    }
  }
  if (step === 3 && !paused && d.when === 'later' && (!d.scheduledAt || new Date(d.scheduledAt).getTime() < Date.now())) e.scheduledAt = 'Escolha uma data e hora futuras.';
  if (step === 3 && d.useWindow && (!d.windowStart || !d.windowEnd)) e.windowEnd = 'Informe o início e o fim.';
  return e;
}

export function CampaignWizard({ initial, preset }: { initial: Campaign | null; preset?: CampaignPreset }) {
  const { can, me } = useSession();
  const dir = useDirectory();
  const pipelines = usePipelines();
  const [d, setD] = useState<Draft>(() => fromCampaign(initial, preset));
  const [flows, setFlows] = useState<FlowItem[]>([]);
  const [id, setId] = useState<string | null>(initial?.id ?? null);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<number>(initial ? 3 : 0);
  /** Campanha pausada: dá para mudar tudo (menos o canal); a fila acompanha o público novo. */
  const paused = initial?.status === 'paused';
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [accounts, setAccounts] = useState<SendAccount[]>([]);
  const [replies, setReplies] = useState<QuickReply[]>([]);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [preview, setPreview] = useState<AudiencePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [voiceProviders, setVoiceProviders] = useState<VoiceProvider[]>([]);
  const set = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  const setA = (p: Partial<Audience>) => setD((cur) => ({ ...cur, audience: { ...cur.audience, ...p } }));
  const approve = can('campaigns:approve');

  useEffect(() => {
    api<{ items: SendAccount[] }>('GET', '/api/v1/channels/available').then((r) => setAccounts(r.items)).catch(() => setAccounts([]));
    api<{ items: QuickReply[] }>('GET', '/api/v1/quick-replies').then((r) => setReplies(r.items)).catch(() => setReplies([]));
  }, []);

  const isVoice = d.channel === 'voice';
  useEffect(() => {
    if (!isVoice) return;
    api<{ items: VoiceProvider[] }>('GET', '/api/v1/voice/providers').then((r) => {
      setVoiceProviders(r.items);
      const first = r.items.find((x) => x.status === 'ok') ?? r.items[0];
      if (first) setD((cur) => (cur.voiceProviderId ? cur : { ...cur, voiceProviderId: first.id }));
    }).catch(() => setVoiceProviders([]));
  }, [isVoice]);

  // Conta da campanha: a primeira do canal, se ainda não escolhida.
  const usable = accounts.filter((a) => d.channel && channelOfKind(a.kind) === d.channel);
  const isCloud = accounts.find((a) => a.id === d.accountId)?.kind === 'whatsapp_cloud';
  // WhatsApp por QR code: campanha com texto simples ou com fluxo (opções numeradas que continuam a conversa).
  const isQr = accounts.find((a) => a.id === d.accountId)?.kind === 'whatsapp_evolution';
  useEffect(() => {
    if (!isCloud) return;
    api<{ items: WaTemplate[] }>('GET', `/api/v1/whatsapp-templates?accountId=${d.accountId}&approved=1`).then((r) => setTemplates(r.items)).catch(() => setTemplates([]));
  }, [isCloud, d.accountId]);
  const flowMode = (isCloud || isQr) && d.useFlow;
  const chosen = isCloud && !d.useFlow ? templates.find((t) => t.id === d.templateId) ?? null : null;
  // Fluxos de transmissão (WhatsApp oficial) para escolher; o fluxo indicado no endereço já escolhe o número.
  const anyCloud = accounts.some((a) => a.kind === 'whatsapp_cloud' || a.kind === 'whatsapp_evolution');
  useEffect(() => {
    if (!anyCloud) return;
    api<FlowItem[]>('GET', '/api/v1/whatsapp/flows').then((r) => setFlows(r.filter((f) => f.triggerType === 'wa_broadcast'))).catch(() => setFlows([]));
  }, [anyCloud]);
  const accountFlows = flows.filter((f) => f.accountId === d.accountId);
  const chosenFlow = flowMode ? flows.find((f) => f.id === d.flowId) ?? null : null;
  useEffect(() => {
    if (d.channel && !usable.some((a) => a.id === d.accountId) && usable[0]) set({ accountId: usable[0].id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.channel, accounts.length]);
  // Transmissão aberta pelo fluxo ("Enviar transmissão"): o número é o do fluxo.
  const presetDone = useRef(false);
  useEffect(() => {
    if (presetDone.current || initial || !preset?.flowId) return;
    const fa = flows.find((f) => f.id === preset.flowId)?.accountId;
    if (fa && accounts.some((a) => a.id === fa)) { presetDone.current = true; set({ accountId: fa, useFlow: true, flowId: preset.flowId }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flows.length, accounts.length]);

  // Prévia do público a cada mudança (com uma pequena espera).
  const audienceKey = JSON.stringify([d.channel, d.audience]);
  useEffect(() => {
    if (!d.channel) return;
    setPreviewing(true);
    const t = setTimeout(() => {
      api<AudiencePreview>('POST', '/api/v1/campaigns/preview', { channel: d.channel, audience: d.audience })
        .then(setPreview).catch(() => setPreview(null)).finally(() => setPreviewing(false));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audienceKey]);

  const errs = problems(d, step, preview, flowMode ? 'flow' : isCloud ? (chosen ?? 'pick') : null, paused);
  const pct = Math.round((done / STEPS.length) * 100);

  function body() {
    return {
      name: d.name, description: d.description || null, channel: d.channel, audience: d.audience, accountId: d.accountId || null,
      subject: d.channel === 'email' ? d.subject || null : null, body: d.body || null, perMinute: d.perMinute,
      bodyVariants: d.useVariants && d.channel !== 'voice' ? d.variants.map((v) => v.trim()).filter(Boolean) : [],
      windowStart: d.useWindow ? d.windowStart : null, windowEnd: d.useWindow ? d.windowEnd : null, optOutHint: d.optOutHint,
      templateId: isCloud && !d.useFlow && d.templateId ? d.templateId : null, templateParams: isCloud && !d.useFlow ? d.templateParams : [],
      flowId: flowMode && d.flowId ? d.flowId : null,
      ...paceToApi(d.pace),
      successTagIds: d.successTagIds,
      ...(d.channel === 'voice'
        ? { accountId: null, body: null, voiceProviderId: d.voiceProviderId || null, audioFileId: d.audioFileId || null,
          voice: { ...d.voice, keys: d.voice.digits ? d.voice.keys : {}, providerAudioId: d.voice.providerAudioId || null } }
        : {}),
    };
  }

  /** Salva o rascunho (cria na primeira vez). */
  async function save(): Promise<string | null> {
    setErr(null);
    try {
      if (id) {
        await api('PATCH', `/api/v1/campaigns/${id}`, body());
        return id;
      }
      const c = await api<Campaign>('POST', '/api/v1/campaigns', body());
      setId(c.id);
      window.history.replaceState(null, '', `/campanhas/${c.id}`);
      return c.id;
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'error', 'Não foi possível salvar.'));
      return null;
    }
  }

  async function next() {
    if (Object.keys(errs).length) { setShowErrors(true); return; }
    setShowErrors(false);
    setBusy('next');
    const ok = await save();
    setBusy(null);
    if (!ok) return;
    setDone((n) => Math.max(n, step + 1));
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0 });
  }

  async function finish(start: boolean) {
    setBusy(start ? 'start' : 'save');
    const cid = await save();
    if (!cid) { setBusy(null); return; }
    if (paused) {
      // Pausada: salva e, se pedido, retoma de onde parou.
      if (start) {
        try {
          await api('POST', `/api/v1/campaigns/${cid}/resume`);
        } catch (e) {
          setErr(e instanceof ApiError ? e : new ApiError(0, 'error', 'Salvo, mas não foi possível retomar.'));
          setBusy(null);
          return;
        }
      }
      window.location.href = `/campanhas/${cid}?${start ? 'retomada' : 'editada'}=1`;
      return;
    }
    if (start) {
      try {
        await api('POST', `/api/v1/campaigns/${cid}/start`, { scheduledAt: d.when === 'later' ? new Date(d.scheduledAt).toISOString() : null });
      } catch (e) {
        setErr(e instanceof ApiError ? e : new ApiError(0, 'error', 'Não foi possível iniciar.'));
        setBusy(null);
        return;
      }
    }
    // Navegação completa: o rascunho já é aberto em /campanhas/{id}, e um push para o mesmo endereço não recarregava
    // a tela (o botão ficava girando). Assim abre a tela da campanha agendada/enviada com os dados novos.
    window.location.assign(`/campanhas/${cid}${start ? '' : '?salva=1'}`);
  }

  const fieldErr = (k: string) => (showErrors ? errs[k] : undefined) ?? err?.fieldError(k);
  const tenantName = me.tenants.find((t) => t.id === me.tenantId)?.name ?? 'sua empresa';
  const sampleVars = { nome: 'Maria Souza', primeiro_nome: 'Maria', empresa: tenantName, responsavel: me.user.name, email: 'maria@email.com', telefone: '+55 11 99999-0000', saudacao: greetingNow(), cumprimento: greetingNow() };
  const sample = renderTemplate(d.body, sampleVars);
  const [genBusy, setGenBusy] = useState(false);
  const [genMsg, setGenMsg] = useState<{ tone: 'error' | 'warning' | 'success'; text: string } | null>(null);
  async function generate() {
    setGenBusy(true);
    setGenMsg(null);
    try {
      const r = await api<{ variants: string[]; warnings: string[] }>('POST', '/api/v1/campaigns/variants', { body: d.body });
      set({ variants: [r.variants[0] ?? '', r.variants[1] ?? ''], variantsOk: false });
      setGenMsg(r.warnings.length ? { tone: 'warning', text: r.warnings.join(' ') } : { tone: 'success', text: 'Versões geradas. Leia, ajuste se precisar e aprove.' });
    } catch (e) {
      setGenMsg({ tone: 'error', text: e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível gerar as versões.' });
    } finally {
      setGenBusy(false);
    }
  }
  const account = accounts.find((a) => a.id === d.accountId);

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Passos da campanha" className="rounded-[14px] border border-line bg-surface p-5 shadow-sm">
        <ol className="relative grid grid-cols-5">
          <span aria-hidden className="absolute left-[10%] right-[10%] top-5 h-px bg-line" />
          {STEPS.map((label, i) => {
            const current = i === step;
            const complete = i < done && !current;
            const reachable = i <= done;
            return (
              <li key={label} className="relative flex flex-col items-center gap-2">
                <button type="button" disabled={!reachable} onClick={() => setStep(i)} aria-current={current ? 'step' : undefined}
                  aria-label={`Passo ${i + 1}: ${label}${complete ? ' (feito)' : ''}`}
                  className={`relative z-10 flex size-10 items-center justify-center rounded-full border-2 text-sm font-semibold ${current ? 'border-primary bg-primary text-primary-fg' : complete ? 'border-primary bg-surface text-accent' : 'border-line bg-surface text-muted'} disabled:cursor-default`}>
                  {complete ? <Check size={16} aria-hidden /> : i + 1}
                </button>
                <span className={`hidden text-center text-[11px] font-semibold uppercase tracking-wide sm:block ${current ? 'text-accent' : 'text-muted'}`}>{label}</span>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex items-end justify-between border-t border-line pt-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Visualizando passo</p>
            <p className="text-lg font-semibold uppercase">{step + 1}. {STEPS[step]}</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-accent">{pct}%</p>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Completo</p>
          </div>
        </div>
      </section>

      <section aria-label={STEPS[step]} className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        {err && !err.errors.length ? <Alert tone="error">{err.title}</Alert> : null}
        {err?.errors.length ? <Alert tone="error">{err.errors.map((e) => e.message).join(' ')}</Alert> : null}

        {step === 0 ? (
          <>
            <Field label="Nome *" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Campanha Black Friday 2026" error={fieldErr('name')} maxLength={120} />
            <Textarea label="Descrição" value={d.description} onChange={(e) => set({ description: e.target.value })} rows={4}
              placeholder="Descreva brevemente o objetivo desta campanha…" hint="Opcional" maxLength={1000} />
            {paused ? <Alert tone="info">Campanha pausada: dá para mudar o público, a mensagem, a conta, o ritmo e o resto. Quem já recebeu não muda; quem saiu do público deixa de receber e quem entrou vai para a fila. O canal não muda (para outro canal, duplique a campanha).</Alert> : null}
            <Select label="Tipo de Campanha *" value={d.channel} disabled={paused} onChange={(e) => set({ channel: e.target.value as CampaignChannel, accountId: '' })} error={fieldErr('channel')} className="max-w-xs">
              <option value="">Selecione o tipo</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">E-mail</option>
              <option value="voice">Ligação (torpedo de voz)</option>
            </Select>
            {d.channel === 'voice' ? (
              <p className="-mt-2 text-[13px] text-muted">Liga para cada contato e toca um áudio gravado (pode pedir para apertar uma tecla). Dá para mandar WhatsApp e SMS junto. A operadora é escolhida no passo Conteúdo.</p>
            ) : null}
          </>
        ) : null}

        {step === 1 ? (
          <>
            <p className="text-[13px] text-muted">Quem recebe: os contatos que atendem a todos os filtros abaixo. Sem filtro, todos os contatos com {d.channel === 'email' ? 'e-mail' : 'telefone'}.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <TagPicker label={d.audience.tagMode === 'all' ? 'Com todas estas etiquetas' : 'Com alguma destas etiquetas'} value={d.audience.tagIds} onChange={(v) => setA({ tagIds: v })} />
                {d.audience.tagIds.length > 1 ? (
                  <div role="radiogroup" aria-label="Como combinar as etiquetas" className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="text-muted">Incluir quem tem</span>
                    {([['any', 'Alguma delas'], ['all', 'Todas elas']] as const).map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={(d.audience.tagMode ?? 'any') === v} onClick={() => setA({ tagMode: v })}
                        className={`h-7 rounded-full border px-2.5 font-medium ${(d.audience.tagMode ?? 'any') === v ? 'border-primary bg-accent-soft' : 'border-line'}`}>{l}</button>
                    ))}
                  </div>
                ) : <p className="text-[12px] text-muted">Com 2 ou mais, escolha incluir quem tem alguma delas ou só quem tem todas.</p>}
              </div>
              <div className="flex flex-col gap-1.5">
                <TagPicker label="Sem estas etiquetas" value={d.audience.excludeTagIds} onChange={(v) => setA({ excludeTagIds: v })} />
                {d.audience.excludeTagIds.length > 1 ? (
                  <div role="radiogroup" aria-label="Como combinar as etiquetas de exclusão" className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="text-muted">Tirar quem tem</span>
                    {([['any', 'Alguma delas'], ['all', 'Todas elas']] as const).map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={(d.audience.excludeTagMode ?? 'any') === v} onClick={() => setA({ excludeTagMode: v })}
                        className={`h-7 rounded-full border px-2.5 font-medium ${(d.audience.excludeTagMode ?? 'any') === v ? 'border-primary bg-accent-soft' : 'border-line'}`}>{l}</button>
                    ))}
                  </div>
                ) : <p className="text-[12px] text-muted">Com 2 ou mais, escolha tirar quem tem alguma delas ou só quem tem todas.</p>}
              </div>
              <Select label="Responsável" value={d.audience.ownerIds[0] ?? ''} onChange={(e) => setA({ ownerIds: e.target.value ? [e.target.value] : [] })}>
                <option value="">Qualquer um</option>
                {(dir.data?.members ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
              <Select label="Equipe" value={d.audience.teamIds[0] ?? ''} onChange={(e) => setA({ teamIds: e.target.value ? [e.target.value] : [] })}>
                <option value="">Qualquer uma</option>
                {(dir.data?.teams ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
              <div className="sm:col-span-2 flex flex-col gap-3">
                <DealGroupsEditor label="Incluir quem tem negócio em" pipelines={pipelines.data ?? []} value={d.audience.deals ?? []}
                  hint="Marque uma ou mais etapas (nenhuma marcada = o funil todo). Com mais de um funil, vale estar em qualquer um deles."
                  onChange={(v) => setA({ deals: v })} />
                <DealGroupsEditor tone="exclude" label="Excluir quem tem negócio em" pipelines={pipelines.data ?? []} value={d.audience.excludeDeals ?? []}
                  hint="Tira do público quem está nestes funis/etapas. Ex.: todo o funil X menos a etapa Y; ou etiqueta Z menos quem está na etapa Q."
                  onChange={(v) => setA({ excludeDeals: v })} />
              </div>
              <Field label="Origem (separe por vírgula)" value={d.audience.sources.join(', ')} placeholder="google, instagram, indicação"
                onChange={(e) => setA({ sources: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
              <div className="grid grid-cols-2 gap-2">
                <Field label="Cadastrados de" type="date" value={d.audience.createdFrom ?? ''} onChange={(e) => setA({ createdFrom: e.target.value || null })} />
                <Field label="até" type="date" value={d.audience.createdTo ?? ''} onChange={(e) => setA({ createdTo: e.target.value || null })} />
              </div>
              <details className="sm:col-span-2 rounded-[8px] border border-line p-3" open>
                <summary className="cursor-pointer text-sm font-semibold">Compras e checkout (Greenn)</summary>
                <p className="my-2 text-[12px] text-muted">
                  Ex.: <b>abandonou o carrinho</b> e <b>nunca comprou nada</b>, para mandar uma oferta especial; ou comprou o principal e ainda não comprou o order bump 2. Vale o que a Greenn avisou (e as vendas importadas da planilha).
                </p>
                <PurchaseRuleFields checkout
                  value={{ bought: d.audience.bought ?? [], boughtMode: d.audience.boughtMode ?? 'any', notBought: d.audience.notBought ?? [],
                    notBoughtAny: d.audience.notBoughtAny ?? false, checkoutKinds: d.audience.checkoutKinds ?? [], checkoutProducts: d.audience.checkoutProducts ?? [], checkoutDays: d.audience.checkoutDays ?? null }}
                  onChange={(r) => setA({ bought: r.bought, boughtMode: r.boughtMode, notBought: r.notBought, notBoughtAny: !!r.notBoughtAny,
                    checkoutKinds: r.checkoutKinds ?? [], checkoutProducts: r.checkoutProducts ?? [], checkoutDays: r.checkoutDays ?? null })} />
              </details>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={d.audience.consentOnly} onChange={(e) => setA({ consentOnly: e.target.checked })} className="size-[18px] accent-[var(--primary)]" />
              Só quem deu consentimento para receber marketing por {d.channel === 'email' ? 'e-mail' : d.channel === 'voice' ? 'ligação' : 'WhatsApp'}
            </label>
            <div aria-live="polite" className={`rounded-[10px] border p-4 ${fieldErr('audience') ? 'border-bad bg-bad-soft' : 'border-line bg-surface-2'}`}>
              {!preview ? <Spinner label="Calculando o público" /> : (
                <div className="flex flex-col gap-1.5 text-sm">
                  <p className="text-base"><strong className="text-2xl">{preview.eligible}</strong> contato(s) vão receber {previewing ? <span className="text-[12px] text-muted">(atualizando…)</span> : null}</p>
                  {preview.sample.length ? <p className="text-[13px] text-muted">Por exemplo: {preview.sample.join(', ')}{preview.eligible > preview.sample.length ? '…' : ''}</p> : null}
                  {preview.total > preview.eligible ? (
                    <ul className="text-[13px] text-muted">
                      {preview.noAddress ? <li>{preview.noAddress} sem {d.channel === 'email' ? 'e-mail' : 'telefone'}</li> : null}
                      {preview.suppressed ? <li>{preview.suppressed} pediram para não receber (lista de supressão)</li> : null}
                      {preview.revoked ? <li>{preview.revoked} revogaram o consentimento</li> : null}
                      {preview.noConsent ? <li>{preview.noConsent} sem consentimento registrado</li> : null}
                    </ul>
                  ) : null}
                  {d.channel === 'voice' ? (
                    <p className="text-[12px] text-muted">Liga para o telefone principal do contato (celular ou fixo); sem telefone, o da organização. Quem pediu para não receber ligações fica de fora.</p>
                  ) : null}
                  {d.channel === 'whatsapp' ? (
                    <p className="text-[12px] text-muted">Vale qualquer telefone do contato (celular, WhatsApp, trabalho, casa ou fixo): o tipo escolhido no cadastro não importa. Número que não tem WhatsApp aparece como falha no relatório da campanha.</p>
                  ) : null}
                  {preview.fromOrganization ? <p className="text-[13px] text-muted">{preview.fromOrganization} pelo {d.channel === 'email' ? 'e-mail' : 'telefone'} da organização (o contato não tem).</p> : null}
                  {preview.missing?.length ? (
                    <details className="mt-1 text-[13px]">
                      <summary className="cursor-pointer font-medium text-ink">Ver quem está sem {d.channel === 'email' ? 'e-mail' : 'telefone'}{preview.duplicates ? ` (${preview.duplicates} parecem duplicados)` : ''}</summary>
                      {preview.duplicates ? (
                        <p className="mt-1.5 text-muted">“Duplicado?” quer dizer que existe outro contato com o mesmo nome que tem {d.channel === 'email' ? 'e-mail' : 'telefone'} (comum depois de importar pessoas e negócios separados). Abra o contato e use “Mesclar aqui” para ficar com um só, com o negócio e o telefone.</p>
                      ) : null}
                      <ul className="mt-1.5 flex max-h-56 flex-col gap-0.5 overflow-y-auto">
                        {preview.missing.map((m) => (
                          <li key={m.id} className="flex flex-wrap items-center gap-2">
                            <Link href={`/contatos/${m.id}`} target="_blank" className="underline">{m.name}</Link>
                            {m.twin ? <Link href={`/contatos/${m.twin}`} target="_blank" className="rounded-full bg-warn-soft px-2 py-0.5 text-[12px] font-medium text-warn">Duplicado? ver o outro</Link> : null}
                          </li>
                        ))}
                      </ul>
                      {preview.noAddress > preview.missing.length ? <p className="mt-1 text-muted">Mostrando {preview.missing.length} de {preview.noAddress}. Em Contatos, filtre por “Sem telefone” para ver todos.</p> : null}
                    </details>
                  ) : null}
                  <OddNames items={preview.oddNames ?? []} total={preview.oddCount ?? 0} />
                  {fieldErr('audience') ? <p className="font-medium text-bad">{fieldErr('audience')}</p> : null}
                </div>
              )}
            </div>
          </>
        ) : null}

        {step === 2 && isVoice ? (
          <VoiceContent providers={voiceProviders} providerId={d.voiceProviderId} onProvider={(v) => set({ voiceProviderId: v })}
            audioFileId={d.audioFileId} onAudio={(v) => set({ audioFileId: v })} voice={d.voice} onVoice={(v) => set({ voice: v })}
            whatsapps={accounts.filter((a) => channelOfKind(a.kind) === 'whatsapp' && a.status === 'connected')} fieldErr={fieldErr} />
        ) : null}

        {step === 2 && !isVoice ? (
          <>
            {usable.length === 0 ? <Alert tone="info">Nenhum {d.channel === 'email' ? 'e-mail' : 'WhatsApp'} conectado. O administrador conecta em Configurações › Canais.</Alert> : null}
            <Select label={d.channel === 'email' ? 'Enviar pela conta' : 'Enviar pelo número'} value={d.accountId} onChange={(e) => set({ accountId: e.target.value })} error={fieldErr('accountId')}>
              <option value="">Escolha</option>
              {usable.map((a) => <option key={a.id} value={a.id}>{a.name}{a.kind === 'whatsapp_cloud' ? ' (oficial)' : ''}{a.address ? ` · ${a.address.startsWith('+') ? phone(a.address) : a.address}` : ''}</option>)}
            </Select>
            {isCloud ? (
              <div role="radiogroup" aria-label="Conteúdo da campanha" className="grid gap-2 sm:grid-cols-2">
                {[
                  { v: false, t: 'Modelo aprovado', s: 'Uma mensagem para todos.' },
                  { v: true, t: 'Transmissão com fluxo', s: 'Modelo com botões; cada clique continua a conversa.' },
                ].map((o) => (
                  <button key={String(o.v)} type="button" role="radio" aria-checked={d.useFlow === o.v}
                    onClick={() => set({ useFlow: o.v, ...(o.v && !d.flowId && accountFlows[0] ? { flowId: accountFlows[0].id } : {}) })}
                    className={`flex flex-col rounded-[10px] border p-3 text-left ${d.useFlow === o.v ? 'border-primary bg-accent-soft' : 'border-line hover:bg-surface-2'}`}>
                    <span className="text-sm font-semibold">{o.t}</span><span className="text-[13px] text-muted">{o.s}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {isQr ? (
              <div role="radiogroup" aria-label="Conteúdo da campanha" className="grid gap-2 sm:grid-cols-2">
                {[
                  { v: false, t: 'Mensagem simples', s: 'O mesmo texto para todos.' },
                  { v: true, t: 'Conversa com fluxo', s: 'Mensagem com opções; cada resposta continua a conversa.' },
                ].map((o) => (
                  <button key={String(o.v)} type="button" role="radio" aria-checked={d.useFlow === o.v}
                    onClick={() => set({ useFlow: o.v, ...(o.v && !d.flowId && accountFlows[0] ? { flowId: accountFlows[0].id } : {}) })}
                    className={`flex flex-col rounded-[10px] border p-3 text-left ${d.useFlow === o.v ? 'border-primary bg-accent-soft' : 'border-line hover:bg-surface-2'}`}>
                    <span className="text-sm font-semibold">{o.t}</span><span className="text-[13px] text-muted">{o.s}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {flowMode && isQr ? <Alert tone="info">Para proteger o número, campanhas com fluxo pelo QR code saem no máximo 15 por minuto (com intervalos variados) e com “digitando…”. Mande só para clientes que conhecem você.</Alert> : null}
            {flowMode ? (
              <>
                <Select label={isQr ? "Fluxo da campanha *" : "Fluxo da transmissão *"} value={d.flowId} error={fieldErr('flowId')} onChange={(e) => set({ flowId: e.target.value })}>
                  <option value="">{accountFlows.length ? 'Escolha o fluxo' : 'Nenhum fluxo de campanha neste número'}</option>
                  {accountFlows.map((f) => <option key={f.id} value={f.id}>{f.name} ({FLOW_STATUS[f.status].label.toLowerCase()})</option>)}
                </Select>
                {chosenFlow && chosenFlow.status !== 'active' ? <Alert tone="warning">Publique o fluxo antes de enviar: só fluxo ativo pode ser usado.</Alert> : null}
                <p className="text-[13px] text-muted">{isQr ? 'As mensagens e as opções vêm do fluxo.' : 'O modelo, as variáveis e os botões vêm do fluxo.'} <Link href={chosenFlow ? `/whatsapp/fluxos/${chosenFlow.id}` : '/whatsapp'} className="underline">{chosenFlow ? 'Abrir o fluxo' : 'Criar um fluxo de campanha'}</Link></p>
              </>
            ) : null}
            {isCloud && !d.useFlow ? (
              <>
                <Alert tone="info">No WhatsApp oficial, campanhas saem só com modelo aprovado pela Meta. Crie modelos em Configurações › Canais › Modelos.</Alert>
                <Select label="Modelo aprovado *" value={d.templateId} error={fieldErr('templateId')} onChange={(e) => {
                  const t = templates.find((x) => x.id === e.target.value);
                  set({ templateId: e.target.value, templateParams: t ? defaultParams(t, d.templateParams, '{{primeiro_nome}}') : [] });
                }}>
                  <option value="">{templates.length ? 'Escolha o modelo' : 'Nenhum modelo aprovado neste número'}</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
                </Select>
                {chosen && templateSlots(chosen) ? (
                  <fieldset className="grid gap-3 sm:grid-cols-2">
                    <legend className="mb-1.5 text-[13px] font-medium">Valor de cada variável (pode usar {'{{primeiro_nome}}'} e as outras)</legend>
                    {Array.from({ length: templateSlots(chosen) }, (_, i) => (
                      <Field key={i} label={slotLabel(chosen, i)} value={d.templateParams[i] ?? ''} placeholder={chosen.examples[i] ?? ''}
                        className={slotLink(chosen, i) ? 'sm:col-span-2' : undefined} hint={slotHint(chosen, i, d.templateParams[i] ?? '')}
                        onChange={(e) => { const p = [...d.templateParams]; p[i] = e.target.value; set({ templateParams: p }); }}
                        onBlur={() => { const l = slotLink(chosen, i); if (l) { const p = [...d.templateParams]; p[i] = cleanLinkEnd(l.url, p[i] ?? ''); set({ templateParams: p }); } }} />
                    ))}
                    {fieldErr('templateParams') ? <p className="text-[13px] text-bad sm:col-span-2">{fieldErr('templateParams')}</p> : null}
                  </fieldset>
                ) : null}
              </>
            ) : null}
            {!isCloud && !flowMode && replies.some((r) => r.channel === d.channel) ? (
              <Select label="Começar de uma resposta pronta" value="" onChange={(e) => {
                const r = replies.find((x) => x.id === e.target.value);
                if (r) set({ body: r.body, subject: r.subject ?? d.subject });
              }}>
                <option value="">Escolha para copiar o texto</option>
                {replies.filter((r) => r.channel === d.channel).map((r) => <option key={r.id} value={r.id}>/{r.shortcut} · {r.title}</option>)}
              </Select>
            ) : null}
            {isCloud ? null : d.channel === 'email' ? <Field label="Assunto *" value={d.subject} onChange={(e) => set({ subject: e.target.value })} error={fieldErr('subject')} maxLength={998} /> : null}
            {!isCloud && !flowMode ? <Textarea whatsapp={d.channel === 'whatsapp'} label="Mensagem *" value={d.body} onChange={(e) => set({ body: e.target.value })} rows={8} error={fieldErr('body')} /> : null}
            <div className={`flex flex-wrap items-center gap-1.5 text-[12px] text-muted ${isCloud || flowMode ? 'hidden' : ''}`}>
              <span>Inserir:</span>
              {CAMPAIGN_VARIABLES.map((v) => (
                <button key={v.key} type="button" onClick={() => set({ body: `${d.body}{{${v.key}}}` })} title={v.label}
                  className="rounded-full border border-line px-2 py-0.5 font-mono hover:bg-surface-2">{`{{${v.key}}}`}</button>
              ))}
              <span className="basis-full">Nome vazio ou estranho no cadastro (“sem nome”, números, frase) fica em branco; para outra palavra use {'{{primeiro_nome|cliente}}'}.</span>
            </div>
            {!isCloud && !flowMode && d.channel !== 'voice' ? (
              <fieldset className="flex flex-col gap-3 rounded-[8px] border border-line p-3">
                <label className="flex items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={d.useVariants}
                    onChange={(e) => set({ useVariants: e.target.checked, variantsOk: false })} />
                  <span>
                    <span className="font-medium">Enviar 3 versões diferentes da mensagem</span>
                    <span className="block text-[13px] text-muted">A IA da empresa escreve mais 2 versões com o mesmo conteúdo e outras palavras. Cada contato recebe uma delas, sorteada: as mensagens não ficam todas iguais, o que diminui o risco de bloqueio do WhatsApp.</span>
                  </span>
                </label>
                {d.useVariants ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="secondary" loading={genBusy} disabled={d.body.trim().length < 10} onClick={() => void generate()}>
                        <Sparkles size={16} aria-hidden />{d.variants[0] || d.variants[1] ? 'Gerar de novo' : 'Gerar as 2 versões com a IA'}
                      </Button>
                      <span className="text-[13px] text-muted">Usa a chave da OpenAI de Configurações › Integrações.</span>
                    </div>
                    {genMsg ? <Alert tone={genMsg.tone}>{genMsg.text}</Alert> : null}
                    {[0, 1].map((i) => (
                      <Textarea key={i} whatsapp={d.channel === 'whatsapp'} label={`Versão ${i + 2}`} value={d.variants[i]!} rows={6}
                        onChange={(e) => { const v: [string, string] = [...d.variants]; v[i] = e.target.value; set({ variants: v, variantsOk: false }); }} />
                    ))}
                    <label className="flex items-start gap-2.5 text-sm">
                      <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={d.variantsOk}
                        disabled={!d.variants[0].trim() || !d.variants[1].trim()} onChange={(e) => set({ variantsOk: e.target.checked })} />
                      Li as 3 versões e aprovo o envio delas
                    </label>
                    {fieldErr('variants') ? <p className="text-[13px] text-bad">{fieldErr('variants')}</p> : null}
                  </>
                ) : null}
              </fieldset>
            ) : null}
            {chosen ? (
              <div className="rounded-[10px] bg-bg p-3">
                <p className="mb-1.5 text-[13px] font-medium">Como chega (exemplo para Maria Souza)</p>
                <div className="ml-auto max-w-[min(480px,90%)] whitespace-pre-wrap rounded-[10px] bg-accent-soft px-3 py-2 text-sm">
                  {chosen.header ? <p className="font-semibold">{fillHeader(chosen, d.templateParams.map((v) => renderTemplate(v, sampleVars)))}</p> : null}
                  {fillTemplate(chosen.body, d.templateParams.map((v) => renderTemplate(v, sampleVars)))}
                  {chosen.footer ? <p className="text-[12px] text-muted">{chosen.footer}</p> : null}
                </div>
              </div>
            ) : null}
            {!isCloud && d.body.trim() ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">Como chega (exemplo para Maria Souza)</span>
                <div className="rounded-[10px] bg-bg p-3">
                  <div className="ml-auto max-w-[min(480px,90%)] whitespace-pre-wrap break-words rounded-[10px] bg-accent-soft px-3 py-2 text-sm">
                    {d.channel === 'email' && d.subject ? <p className="mb-1 font-semibold">{renderTemplate(d.subject, sampleVars)}</p> : null}
                    {sample}
                    {d.channel === 'whatsapp' && d.optOutHint ? <span className="text-muted">{'\n\n'}Para não receber mais mensagens, responda SAIR.</span> : null}
                    {d.channel === 'email' ? <span className="mt-2 block text-[12px] text-muted">Para não receber mais estes e-mails, clique aqui.</span> : null}
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Select label="Ritmo de envio" value={String(d.perMinute)} onChange={(e) => set({ perMinute: Number(e.target.value) })}
              className="max-w-sm">
              {[5, 10, 20, 30, 60, 120].map((n) => <option key={n} value={n}>{n} {isVoice ? 'ligações' : ''} por minuto{n === 10 && !isVoice ? ' (recomendado para WhatsApp)' : ''}</option>)}
            </Select>
            <p className="-mt-3 text-[12px] text-muted">
              {d.channel === 'whatsapp' ? 'Mais devagar diminui o risco de o WhatsApp bloquear o número. ' : ''}
              {isVoice ? 'Cada ligação dura o tempo chamando mais o áudio; ritmo alto demais pode passar do limite de chamadas simultâneas da operadora. ' : ''}
              {preview?.eligible ? `Com ${preview.eligible} contato(s), leva cerca de ${Math.max(1, Math.ceil(preview.eligible / d.perMinute))} minuto(s).` : ''}
            </p>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={d.useWindow} onChange={(e) => set({ useWindow: e.target.checked })} className="size-[18px] accent-[var(--primary)]" />
              Enviar só dentro de um horário
            </label>
            {d.useWindow ? (
              <div className="grid max-w-sm grid-cols-2 gap-2">
                <Field label="Das" type="time" value={d.windowStart} onChange={(e) => set({ windowStart: e.target.value })} />
                <Field label="Às" type="time" value={d.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} error={fieldErr('windowEnd')} />
              </div>
            ) : null}
            <div className="flex max-w-md flex-col gap-1">
              <TagPicker label={isVoice ? 'Quando atender, marcar com as etiquetas' : 'Ao enviar com sucesso, marcar com as etiquetas'} value={d.successTagIds}
                onChange={(v) => set({ successTagIds: v.slice(0, 10) })} />
              <p className="text-[12px] text-muted">Opcional, uma ou mais (até 10). Depois é só filtrar por essas etiquetas (em Contatos ou na próxima campanha) para achar quem recebeu. Crie uma nova digitando o nome, ex.: “Recebeu Black Friday 2026”.</p>
            </div>
            {isVoice ? (
              <fieldset className="flex max-w-md flex-col gap-3 rounded-[10px] border border-line p-3">
                <legend className="px-1 text-sm font-semibold">Etiquetas pelo resultado da ligação</legend>
                <p className="text-[12px] text-muted">Marcadas quando sai o resultado final (para “não atendeu”, depois da última tentativa). Número inexistente ou falha não recebe etiqueta.</p>
                {([
                  ['any', 'Todos com resultado (atendeu, caixa postal ou não atendeu)'],
                  ['machine', 'Caiu na caixa postal'],
                  ['missed', 'Não atendeu nenhuma tentativa'],
                ] as const).map(([k, l]) => (
                  <TagPicker key={k} label={l} value={d.voice.resultTags?.[k] ?? []}
                    onChange={(v) => set({ voice: { ...d.voice, resultTags: { any: [], machine: [], missed: [], ...(d.voice.resultTags ?? {}), [k]: v.slice(0, 10) } } })} />
                ))}
              </fieldset>
            ) : null}
            <details className="rounded-[10px] border border-line p-3" open={!!(d.pace.windowDays.length || d.pace.maxPerHour || d.pace.maxPerDay || d.pace.pauseAt)}>
              <summary className="cursor-pointer text-sm font-semibold">Dias, limites e pausa programada</summary>
              <div className="mt-3"><PaceFields value={d.pace} onChange={(patch) => set({ pace: { ...d.pace, ...patch } })} /></div>
            </details>
            {d.channel === 'whatsapp' && !isCloud ? (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={d.optOutHint} onChange={(e) => set({ optOutHint: e.target.checked })} className="size-[18px] accent-[var(--primary)]" />
                Acrescentar &ldquo;Para não receber mais mensagens, responda SAIR.&rdquo;
              </label>
            ) : isVoice ? <p className="text-[13px] text-muted">Ligações seguem o horário escolhido acima (recomendado: dias úteis, das 9h às 20h). Ofereça uma tecla de descadastro para quem não quer mais receber.</p>
              : <p className="text-[13px] text-muted">Os e-mails saem com o link para a pessoa sair da lista, como pede a LGPD.</p>}
            {paused ? null : <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-[13px] font-medium">Quando enviar</legend>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="quando" checked={d.when === 'now'} onChange={() => set({ when: 'now' })} className="size-[18px] accent-[var(--primary)]" />Assim que aprovar
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="quando" checked={d.when === 'later'} onChange={() => set({ when: 'later' })} className="size-[18px] accent-[var(--primary)]" />Agendar
              </label>
              {d.when === 'later' ? <Field label="Data e hora" type="datetime-local" value={d.scheduledAt} onChange={(e) => set({ scheduledAt: e.target.value })} error={fieldErr('scheduledAt')} className="max-w-xs" /> : null}
            </fieldset>}
          </>
        ) : null}

        {step === 4 ? (
          <dl className="grid gap-x-6 gap-y-3 rounded-[10px] border border-line bg-surface p-5 text-sm sm:grid-cols-[180px_1fr]">
            <dt className="text-muted">Nome</dt><dd className="font-medium">{d.name}</dd>
            <dt className="text-muted">Canal</dt><dd className="flex items-center gap-1.5">
              {isVoice ? <Phone size={14} aria-hidden /> : d.channel === 'email' ? <Mail size={14} aria-hidden /> : <MessageCircle size={14} aria-hidden />}
              {isVoice ? `Ligação · ${voiceProviders.find((p) => p.id === d.voiceProviderId)?.name ?? ''}` : d.channel === 'email' ? 'E-mail' : 'WhatsApp'}{account && !isVoice ? ` · ${account.name}` : ''}</dd>
            <dt className="text-muted">Público</dt><dd>{preview ? `${preview.eligible} contato(s)` : '…'}</dd>
            {d.channel === 'email' ? <><dt className="text-muted">Assunto</dt><dd>{d.subject}</dd></> : null}
            {isVoice ? (
              <>
                <dt className="text-muted">Teclas</dt>
                <dd>{d.voice.digits && Object.keys(d.voice.keys).length ? Object.entries(d.voice.keys).sort().map(([k, v]) => `${k}: ${v.label || 'sem descrição'}`).join(' · ') : 'Só toca o áudio'}</dd>
                <dt className="text-muted">WhatsApp junto</dt><dd>{d.voice.whatsapp ? `${EXTRA_WHEN[d.voice.whatsapp.when]}: ${d.voice.whatsapp.text}` : 'Não'}</dd>
                <dt className="text-muted">SMS junto</dt><dd>{d.voice.sms ? `${EXTRA_WHEN[d.voice.sms.when]}: ${d.voice.sms.text}` : 'Não'}</dd>
              </>
            ) : null}
            <dt className={`text-muted ${isVoice ? 'hidden' : ''}`}>Mensagem</dt><dd className={`whitespace-pre-wrap ${isVoice ? 'hidden' : ''}`}>{chosenFlow ? `Fluxo ${chosenFlow.name}` : chosen ? `Modelo ${chosen.name}: ${[fillHeader(chosen, d.templateParams), fillTemplate(chosen.body, d.templateParams)].filter(Boolean).join(' · ')}` : d.body}</dd>
            <dt className="text-muted">Ritmo</dt><dd>{d.perMinute} por minuto{d.useWindow ? `, das ${d.windowStart} às ${d.windowEnd}` : ''}</dd>
            <dt className="text-muted">Quando</dt><dd>{paused ? 'Pausada: continua de onde parou ao retomar' : d.when === 'later' && d.scheduledAt ? dateTime.format(new Date(d.scheduledAt)) : 'Assim que aprovar'}</dd>
          </dl>
        ) : null}
        {step === 4 && !approve ? <Alert tone="info">Quem aprova campanhas (administrador ou gestor) inicia o envio. Salve e avise essa pessoa.</Alert> : null}
      </section>

      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}><ArrowLeft size={16} aria-hidden />Voltar</Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={() => void next()} loading={busy === 'next'}>Continuar<ArrowRight size={16} aria-hidden /></Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={busy === 'save'} onClick={() => void finish(false)}><Save size={16} aria-hidden />{paused ? 'Salvar alterações' : 'Salvar rascunho'}</Button>
            {paused && approve ? <Button loading={busy === 'start'} onClick={() => void finish(true)}><Send size={16} aria-hidden />Salvar e retomar</Button> : null}
            {approve && !paused ? (
              <Button loading={busy === 'start'} onClick={() => void finish(true)}>
                {d.when === 'later' ? <><CalendarClock size={16} aria-hidden />Agendar envio</> : <><Send size={16} aria-hidden />Enviar agora</>}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
