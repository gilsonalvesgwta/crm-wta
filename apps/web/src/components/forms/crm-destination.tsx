'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type { CrmConfig, QualForm } from '@/lib/forms';
import { useDirectory, useFields, usePipelines } from '@/components/crm/data';
import { TagPicker } from '@/components/crm/pickers';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';

/* eslint-disable @typescript-eslint/no-explicit-any */

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-[8px] border border-line p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

/** Aba "Destino no CRM": o que cada resposta vira no CRM (contato, negócio, etapas, etiquetas, campos, agenda). */
export function CrmDestination({ form, onSaved }: { form: QualForm; onSaved: (f: QualForm) => void }) {
  const { data: pipelines } = usePipelines();
  const { data: dir } = useDirectory();
  const { data: contactFields } = useFields('contact');
  const { data: dealFields } = useFields('deal');
  const [d, setD] = useState<CrmConfig>(form.crm);
  const [token, setToken] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const set = (p: Partial<CrmConfig>) => setD({ ...d, ...p });
  const cfg = form.published ?? form.config;
  const pipe = (pipelines ?? []).find((p) => p.id === d.pipelineId);
  const open = (pipe?.stages ?? []).filter((s: any) => s.kind === 'open');
  const classes: string[] = ((cfg?.scoring?.enabled ? cfg.scoring.classes : []) ?? []).map((c: any) => c.label).filter(Boolean);
  const questions: any[] = (cfg?.questions ?? []).filter((q: any) => q.type !== 'statement');
  const members = (dir?.members ?? []);
  const targets = [
    { value: 'contact.email', label: 'Contato › E-mail' },
    ...([['cep', 'CEP'], ['street', 'Endereço (rua)'], ['number', 'Número'], ['complement', 'Complemento'], ['district', 'Bairro'], ['city', 'Cidade'], ['state', 'Estado (UF)']] as const)
      .map(([k, l]) => ({ value: `contact.address.${k}`, label: `Contato › ${l}` })),
    ...(contactFields ?? []).filter((f) => !f.archived).map((f) => ({ value: `contact.custom.${f.key}`, label: `Contato › ${f.label}` })),
    ...(dealFields ?? []).filter((f) => !f.archived).map((f) => ({ value: `deal.custom.${f.key}`, label: `Negócio › ${f.label}` })),
  ];

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setOk(null);
    setWarn(null);
    try {
      const body: Record<string, unknown> = { crm: d };
      if (token.trim()) body.calendlyToken = token.trim();
      else if (clearToken) body.calendlyToken = null;
      const r = await api<QualForm>('PUT', `/api/v1/forms/${form.id}/crm`, body);
      const connected = !!body.calendlyToken && r.calendlyConfigured && !r.calendlyError;
      onSaved(r);
      setToken('');
      setClearToken(false);
      setOk(r.calendlyAccount ? `Salvo. Calendly conectado (${r.calendlyAccount}).` : connected ? 'Salvo. Calendly conectado.' : 'Salvo. Vale para as próximas respostas.');
      setWarn(r.calendlyError ?? null);
    } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }

  const stageSelect = (label: string, value: string | null, onChange: (v: string | null) => void, none: string, error?: string) => (
    <Select label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} error={error}>
      <option value="">{none}</option>
      {open.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </Select>
  );

  return (
    <Panel title="Destino no CRM" description="O que cada resposta vira no CRM. Um contato e um negócio por pessoa, atualizados a cada pergunta, sem duplicar.">
      <form onSubmit={save} className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err.title} {err.errors.map((x) => x.message).join(' ')}</Alert> : null}
        {ok ? <Alert tone="success">{ok}</Alert> : null}
        {warn ? <Alert tone="warning">{warn}</Alert> : null}

        <Section title="Contato e negócio">
          <Check checked={d.createContact} onChange={(v) => set({ createContact: v })}>
            Criar ou atualizar o contato assim que a pessoa informar o WhatsApp (ou o e-mail). Se já existir um contato com o mesmo WhatsApp ou e-mail, usa esse.
          </Check>
          <div className="grid gap-3 md:grid-cols-2">
            <Select label="Funil do negócio" value={d.pipelineId ?? ''} onChange={(e) => set({ pipelineId: e.target.value || null, stageId: null, stages: { qualified: null, notQualified: null, scheduled: null } })}>
              <option value="">Não criar negócio (só o contato)</option>
              {(pipelines ?? []).filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            {d.pipelineId ? stageSelect('Etapa de entrada', d.stageId, (v) => set({ stageId: v }), 'Primeira etapa do funil', err?.fieldError('crm.stageId')) : null}
          </div>
          {d.pipelineId ? (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                {stageSelect('Quando qualificar, mover para', d.stages.qualified, (v) => set({ stages: { ...d.stages, qualified: v } }), 'Não mover')}
                {stageSelect('Quando não qualificar, mover para', d.stages.notQualified, (v) => set({ stages: { ...d.stages, notQualified: v } }), 'Não mover')}
                {stageSelect('Quando agendar, mover para', d.stages.scheduled, (v) => set({ stages: { ...d.stages, scheduled: v } }), 'Não mover')}
              </div>
              {d.stages.scheduled && (d.stages.qualified === d.stages.scheduled || d.stages.notQualified === d.stages.scheduled) ? (
                <Alert tone="warning">
                  A etapa de “agendar” é a mesma de “{d.stages.qualified === d.stages.scheduled ? 'qualificar' : 'não qualificar'}”. Assim o negócio vai para ela assim que a pessoa
                  termina o formulário (quando a agenda aparece), antes de marcar o horário. Escolha outra etapa para quem qualificou (ex.: “Qualificado”).
                </Alert>
              ) : (
                <p className="text-[12px] text-muted">
                  Com o Calendly, “agendar” só vale quando a reunião é marcada de verdade (o Calendly confirma). Só abrir a agenda não conta.
                </p>
              )}
              <Field label="Título do negócio (opcional)" value={d.dealTitle ?? ''} onChange={(e) => set({ dealTitle: e.target.value || null })} maxLength={200}
                placeholder={`${form.name} – {{nome}}`} hint="Use {{nome}} para o nome do lead." />
              <Check checked={d.reuseOpenDeal} onChange={(v) => set({ reuseOpenDeal: v })}>
                Se o contato já tiver um negócio em andamento neste funil, usar esse negócio (não criar outro).
              </Check>
            </>
          ) : null}
        </Section>

        <Section title="Responsável">
          <Select label="Como escolher" value={d.owner.mode} onChange={(e) => set({ owner: { ...d.owner, mode: e.target.value as 'fixed' | 'round_robin' } })}>
            <option value="fixed">Sempre a mesma pessoa</option>
            <option value="round_robin">Rodízio entre as pessoas marcadas</option>
          </Select>
          {d.owner.mode === 'fixed' ? (
            <Select label="Responsável" value={d.owner.membershipIds[0] ?? ''} onChange={(e) => set({ owner: { ...d.owner, membershipIds: e.target.value ? [e.target.value] : [] } })}>
              <option value="">Quem criou o formulário</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          ) : (
            <div className="grid gap-1.5 sm:grid-cols-2" role="group" aria-label="Pessoas do rodízio">
              {members.map((m) => (
                <Check key={m.id} checked={d.owner.membershipIds.includes(m.id)}
                  onChange={(v) => set({ owner: { ...d.owner, membershipIds: v ? [...d.owner.membershipIds, m.id] : d.owner.membershipIds.filter((x) => x !== m.id) } })}>
                  {m.name}
                </Check>
              ))}
            </div>
          )}
        </Section>

        <Section title="Etiquetas (contam como lead nos KPIs)">
          <div className="grid gap-3 md:grid-cols-2">
            <TagPicker label="Quando virar lead" value={d.tags.lead} onChange={(ids) => set({ tags: { ...d.tags, lead: ids.slice(0, 10) } })} />
            <TagPicker label="Quando qualificar" value={d.tags.qualified} onChange={(ids) => set({ tags: { ...d.tags, qualified: ids.slice(0, 10) } })} />
            <TagPicker label="Quando não qualificar" value={d.tags.notQualified} onChange={(ids) => set({ tags: { ...d.tags, notQualified: ids.slice(0, 10) } })} />
            <TagPicker label="Quando agendar" value={d.tags.scheduled} onChange={(ids) => set({ tags: { ...d.tags, scheduled: ids.slice(0, 10) } })} />
            <TagPicker label="Quando parar no meio" value={d.tags.abandoned} onChange={(ids) => set({ tags: { ...d.tags, abandoned: ids.slice(0, 10) } })} />
            {classes.map((c) => (
              <TagPicker key={c} label={`Faixa ${c}`} value={d.tags.classes[c] ?? []} onChange={(ids) => set({ tags: { ...d.tags, classes: { ...d.tags.classes, [c]: ids.slice(0, 10) } } })} />
            ))}
          </div>
          <Check checked={d.tags.utmContent} onChange={(v) => set({ tags: { ...d.tags, utmContent: v } })}>
            Pôr uma etiqueta com o nome do anúncio (utm_content). A etiqueta é criada se não existir.
          </Check>
          <Field label="Minutos sem responder para “Parou no meio”" type="number" min={2} max={10080} value={d.abandonMinutes ?? ''}
            onChange={(e) => set({ abandonMinutes: e.target.value ? Number(e.target.value) : null })} placeholder="20" hint="Vale para quem já informou o contato e não terminou." />
        </Section>

        <Section title="Respostas nos campos do CRM">
          <Check checked={d.note} onChange={(v) => set({ note: v })}>
            Nota no negócio (ou no contato) com todas as respostas, pontuação, faixa e situação, atualizada a cada resposta.
          </Check>
          {d.fields.map((m, i) => {
            const q = questions.find((x) => x.id === m.questionId);
            return (
              <div key={i} className="grid items-end gap-2 md:grid-cols-[1fr_1fr_auto]">
                <Select label="Pergunta" value={m.subField ? `${m.questionId}::${m.subField}` : m.questionId}
                  onChange={(e) => { const [qid, sub] = e.target.value.split('::'); set({ fields: d.fields.map((x, j) => (j === i ? { ...x, questionId: qid!, subField: sub ?? null } : x)) }); }}>
                  {questions.flatMap((x) => (x.type === 'contact'
                    ? (x.fields ?? []).map((f: any) => <option key={`${x.id}::${f.key}`} value={`${x.id}::${f.key}`}>{x.title} › {f.label}</option>)
                    : [<option key={x.id} value={x.id}>{x.title}</option>]))}
                </Select>
                <Select label="Campo do CRM" value={m.target} onChange={(e) => set({ fields: d.fields.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)) })}>
                  {targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </Select>
                <Button type="button" variant="danger" aria-label={`Remover ${q?.title ?? 'campo'}`} onClick={() => set({ fields: d.fields.filter((_, j) => j !== i) })}>
                  <Trash2 size={16} aria-hidden />
                </Button>
              </div>
            );
          })}
          {questions.length && targets.length ? (
            <Button type="button" variant="secondary" className="self-start"
              onClick={() => set({ fields: [...d.fields, { questionId: questions[0].id, subField: null, target: targets[0]!.value }] })}>
              <Plus size={16} aria-hidden />Ligar pergunta a um campo
            </Button>
          ) : null}
        </Section>

        <Section title="Agenda">
          <p className="text-[13px] text-muted">
            Com a <b>Agenda do CRM</b> na tela final (Editar formulário › Telas finais › Agendamento › Ferramenta), a pessoa escolhe um horário livre do responsável
            e o compromisso entra na Agenda na hora, com o lembrete abaixo. Não precisa de token.
          </p>
          <p className="text-[13px] text-muted">
            Com o token do Calendly, cada reunião marcada vira um compromisso na Agenda do responsável, ligado ao contato e ao negócio.
            Remarcações e cancelamentos no Calendly também atualizam a Agenda. Gere o token no Calendly em Integrações › API e webhooks.
          </p>
          <p className="text-[13px] text-muted">
            Opcional. Sem o token, tudo funciona igual: a pessoa agenda no Calendly, o negócio muda para a etapa de agendado e ganha a etiqueta; só o compromisso não entra sozinho na Agenda do CRM.
          </p>
          {/* Campo de texto (não de senha): o navegador não preenche aqui a senha salva do CRM. */}
          <Field label="Token do Calendly (opcional)" type="text" autoComplete="off" spellCheck={false} name="calendly-token" data-1p-ignore data-lpignore="true"
            value={token} onChange={(e) => { setToken(e.target.value); setClearToken(false); }}
            placeholder={form.calendlyConfigured ? 'Configurado (deixe em branco para manter)' : 'Cole aqui o token pessoal, se tiver'} error={err?.fieldError('calendlyToken')} />
          {form.calendlyConfigured ? (
            <Check checked={clearToken} onChange={setClearToken}>Desconectar o Calendly (apagar o token)</Check>
          ) : null}
          <Check checked={d.calendar.createActivity} onChange={(v) => set({ calendar: { ...d.calendar, createActivity: v } })}>
            Criar o compromisso na Agenda do CRM.
          </Check>
          <Field label="Lembrete ao responsável (minutos antes)" type="number" min={0} max={10080} value={d.calendar.reminderMinutes ?? ''}
            onChange={(e) => set({ calendar: { ...d.calendar, reminderMinutes: e.target.value ? Number(e.target.value) : null } })} />
        </Section>

        <Button type="submit" loading={busy} className="self-start">Salvar destino no CRM</Button>
      </form>
    </Panel>
  );
}
