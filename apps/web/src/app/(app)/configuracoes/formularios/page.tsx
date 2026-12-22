'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ChevronDown, ClipboardList, Copy, FileInput, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { dateTime } from '@/lib/admin-types';
import { useDirectory, useFields, usePipelines } from '@/components/crm/data';
import { MemberSelect, TagPicker } from '@/components/crm/pickers';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Confirm } from '@/components/ui/confirm';
import { Empty, LoadError, Loading } from '@/components/ui/states';

type FieldUse = 'nome' | 'sobrenome' | 'email' | 'telefone' | 'origem' | 'resposta' | 'ignorado';
type LeadForm = {
  id: string; name: string; active: boolean; url: string; pipelineId: string | null; stageId: string | null; reuseOpenDeal: boolean;
  dealTitle: string | null; ownerId: string | null; tagIds: string[]; redirectUrl: string | null; fieldMap?: MapItem[];
  receivedCount: number; lastReceivedAt: string | null; lastError: string | null; lastFields: { label: string; value: string; use?: FieldUse }[] | null;
  pipelineName: string | null; stageName: string | null; ownerName: string | null;
};
type MapItem = { field: string; to: string };
type Draft = { name: string; active: boolean; pipelineId: string; stageId: string; reuseOpenDeal: boolean; dealTitle: string; ownerId: string | null; tagIds: string[]; redirectUrl: string; fieldMap: MapItem[] };

const USE_LABEL: Record<FieldUse, string> = {
  nome: 'Nome', sobrenome: 'Sobrenome', email: 'E-mail', telefone: 'Telefone', origem: 'Origem (UTM)', resposta: 'Resposta (na nota)', ignorado: 'Ignorado (técnico)',
};

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      <Copy size={16} aria-hidden />{done ? 'Copiado' : label}
    </Button>
  );
}

/** Como colar o endereço nas ferramentas mais usadas. */
function HowTo({ url }: { url: string }) {
  const html = `<form action="${url}" method="POST">
  <input name="nome" placeholder="Seu nome" required>
  <input name="whatsapp" placeholder="WhatsApp com DDD" required>
  <input name="email" type="email" placeholder="Seu e-mail">
  <!-- Outras perguntas: qualquer nome de campo vai para a nota -->
  <input name="Qual seu objetivo?" placeholder="Qual seu objetivo?">
  <!-- Isca contra robôs: deixe escondido -->
  <input name="_gotcha" style="display:none" tabindex="-1" autocomplete="off">
  <button type="submit">Quero receber contato</button>
</form>`;
  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        <li><strong>Elementor:</strong> no formulário, em &ldquo;Ações após o envio&rdquo;, adicione <strong>Webhook</strong> e cole o endereço no campo &ldquo;URL do Webhook&rdquo;.</li>
        <li><strong>WordPress (Contact Form 7, WPForms, Gravity Forms):</strong> use o complemento de webhook da ferramenta e cole o endereço (método POST).</li>
        <li><strong>Typeform, Tally, Jotform, Google Forms com complemento:</strong> em Integrações/Conectar, escolha <strong>Webhooks</strong> e cole o endereço.</li>
        <li><strong>Página feita à mão (HTML):</strong> use o endereço no <code>action</code> do formulário, como no exemplo abaixo. Depois do envio a pessoa vê a página de obrigado.</li>
      </ul>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2"><span className="font-medium">Exemplo de formulário HTML</span><CopyButton text={html} label="Copiar exemplo" /></div>
        <pre tabIndex={0} aria-label="Exemplo de formulário HTML" className="overflow-x-auto rounded-[6px] border border-line bg-surface-2 p-3 text-[12px] leading-relaxed">{html}</pre>
      </div>
      <p className="text-muted">
        O CRM reconhece sozinho nome, sobrenome, e-mail, telefone/WhatsApp e as UTMs (utm_source, utm_campaign, utm_content…).
        Todo o resto vai para a nota do negócio, com o nome da pergunta. Para saber de qual anúncio veio, coloque as UTMs no link do anúncio e campos ocultos com elas no formulário.
      </p>
    </div>
  );
}

function FormDialog({ open, form, onClose, onSaved }: { open: boolean; form: LeadForm | null; onClose: () => void; onSaved: () => void }) {
  const { data: pipelines } = usePipelines();
  const { data: dir } = useDirectory();
  const blank: Draft = { name: '', active: true, pipelineId: '', stageId: '', reuseOpenDeal: true, dealTitle: '', ownerId: dir?.me || null, tagIds: [], redirectUrl: '', fieldMap: [] };
  const [d, setD] = useState<Draft>(blank);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const key = open ? form?.id ?? 'new' : null;
  if (key !== loadedFor) {
    setLoadedFor(key);
    setErr(null);
    setFieldErr({});
    setD(form ? {
      name: form.name, active: form.active, pipelineId: form.pipelineId ?? '', stageId: form.stageId ?? '', reuseOpenDeal: form.reuseOpenDeal,
      dealTitle: form.dealTitle ?? '', ownerId: form.ownerId, tagIds: form.tagIds, redirectUrl: form.redirectUrl ?? '', fieldMap: form.fieldMap ?? [],
    } : blank);
  }
  const live = (pipelines ?? []).filter((p) => !p.archived);
  const pipe = live.find((p) => p.id === d.pipelineId);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setFieldErr({});
    const body = {
      name: d.name, active: d.active, pipelineId: d.pipelineId || null, stageId: d.pipelineId ? d.stageId || null : null, reuseOpenDeal: d.reuseOpenDeal,
      dealTitle: d.dealTitle || null, ownerId: d.ownerId || dir?.me || null, tagIds: d.tagIds, redirectUrl: d.redirectUrl || null,
      fieldMap: d.fieldMap.filter((m) => m.to && m.to !== 'note'),
    };
    try {
      if (form) await api('PUT', `/api/v1/lead-forms/${form.id}`, body);
      else await api('POST', '/api/v1/lead-forms', body);
      onSaved();
    } catch (e2) {
      if (e2 instanceof ApiError) {
        setErr(e2.title);
        setFieldErr(Object.fromEntries((e2.errors ?? []).map((x) => [x.field, x.message])));
      } else setErr('Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={form ? `Editar ${form.name}` : 'Novo formulário'} width={620}
      description="Cada formulário ganha um endereço exclusivo. As respostas entram direto no CRM, sem chave e sem n8n."
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="lead-form-dialog" loading={busy} disabled={!d.name.trim()}>Salvar</Button></>}>
      <form id="lead-form-dialog" onSubmit={save} noValidate className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Nome do formulário" value={d.name} onChange={(e) => set({ name: e.target.value })} error={fieldErr.name} placeholder="Ex.: Página de captura – Facebook" maxLength={120} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Funil do negócio" value={d.pipelineId} error={fieldErr.pipelineId}
            onChange={(e) => { const p = live.find((x) => x.id === e.target.value); set({ pipelineId: e.target.value, stageId: p?.stages.find((s) => s.kind === 'open')?.id ?? '' }); }}>
            <option value="">Não criar negócio (só o contato)</option>
            {live.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          {pipe ? (
            <Select label="Etapa" value={d.stageId} error={fieldErr.stageId} onChange={(e) => set({ stageId: e.target.value })}>
              {pipe.stages.filter((s) => s.kind === 'open').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          ) : <div />}
        </div>
        {pipe ? (
          <>
            <Field label="Título do negócio (opcional)" value={d.dealTitle} onChange={(e) => set({ dealTitle: e.target.value })} maxLength={200}
              placeholder={`${d.name || 'Formulário'} – {{nome}}`} hint="Use {{nome}} para o nome do lead e {{Nome da pergunta}} para uma resposta, ex.: {{nome}} – {{Série de interesse}}. Em branco: nome do formulário + nome do lead." />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={d.reuseOpenDeal} onChange={(e) => set({ reuseOpenDeal: e.target.checked })} />
              <span>Se o contato já tiver um negócio em andamento neste funil, não criar outro: só acrescentar as respostas na nota dele.</span>
            </label>
          </>
        ) : null}
        <MemberSelect label="Responsável" value={d.ownerId || dir?.me || null} onChange={(v) => set({ ownerId: v })} allowNone={false} error={fieldErr.ownerId} />
        <TagPicker label="Etiquetas do lead" value={d.tagIds} onChange={(ids) => set({ tagIds: ids.slice(0, 10) })} />
        <AnswerMap form={form} map={d.fieldMap} hasDeal={!!pipe} onChange={(fieldMap) => set({ fieldMap })} />
        <Field label="Página de obrigado (opcional)" value={d.redirectUrl} onChange={(e) => set({ redirectUrl: e.target.value })} error={fieldErr.redirectUrl}
          placeholder="https://seusite.com.br/obrigado" hint="Só para formulário HTML feito à mão: depois do envio, a pessoa vai para esta página." />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} />
          Recebendo respostas
        </label>
      </form>
    </Dialog>
  );
}

export default function LeadFormsPage() {
  const forms = useLoad(() => api<{ items: LeadForm[] }>('GET', '/api/v1/lead-forms').then((r) => r.items));
  const [dialog, setDialog] = useState<LeadForm | 'new' | null>(null);
  const [remove, setRemove] = useState<LeadForm | null>(null);
  const [rotate, setRotate] = useState<LeadForm | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (forms.error) return <LoadError error={forms.error} retry={forms.reload} />;
  return (
    <div className="flex flex-col gap-5">
      <Panel title="Formulários do CRM" description="Formulários de qualificação feitos aqui no CRM (réplica do WTA Forms), com link próprio, pontuação e qualificação."
        actions={<Link href="/formularios" className="inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-2"><ClipboardList size={16} aria-hidden />Abrir Formulários</Link>}>
        <p className="text-[13px] text-muted">Crie, importe do WTA Forms, publique e acompanhe as respostas no menu <strong>Formulários</strong>.</p>
      </Panel>
      <Panel title="Formulários externos" description="Receba os leads da sua página de captura, Elementor, Typeform, Tally ou qualquer formulário direto no CRM: crie o formulário aqui e cole o endereço no webhook da ferramenta."
        actions={<Button onClick={() => setDialog('new')}><Plus size={16} aria-hidden />Novo formulário</Button>}>
        {err ? <Alert tone="error">{err}</Alert> : null}
        {!forms.data ? <Loading /> : !forms.data.length ? (
          <Empty title="Nenhum formulário" action={<Button onClick={() => setDialog('new')}><FileInput size={16} aria-hidden />Criar o primeiro</Button>}>
            Cada formulário tem um endereço exclusivo. Quem preencher vira contato (e negócio no funil e etapa que você escolher), com as respostas na nota.
          </Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {forms.data.map((f) => (
              <li key={f.id} className="flex flex-col gap-3 rounded-[10px] border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">{f.name} {f.active ? <Badge tone="ok">Recebendo</Badge> : <Badge>Pausado</Badge>}</p>
                    <p className="text-[13px] text-muted">
                      {f.pipelineName ? `Negócio em ${f.pipelineName} › ${f.stageName ?? 'primeira etapa'}` : 'Só o contato (sem negócio)'}
                      {f.ownerName ? ` · responsável ${f.ownerName}` : ''}
                      {' · '}{f.receivedCount} recebido(s){f.lastReceivedAt ? ` · último ${dateTime.format(new Date(f.lastReceivedAt))}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => setDialog(f)}><Pencil size={16} aria-hidden />Editar</Button>
                    <Button variant="secondary" onClick={() => setRotate(f)}><RefreshCw size={16} aria-hidden />Novo endereço</Button>
                    <Button variant="danger" aria-label={`Excluir ${f.name}`} onClick={() => setRemove(f)}><Trash2 size={16} aria-hidden /></Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2 text-[13px]">{f.url}</code>
                  <CopyButton text={f.url} label="Copiar endereço" />
                </div>
                {f.lastError ? <Alert tone="warning">Último envio não entrou: {f.lastError}</Alert> : null}
                <button type="button" aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}
                  className="flex items-center gap-1 self-start text-[13px] font-medium text-accent">
                  <ChevronDown size={14} aria-hidden className={open === f.id ? 'rotate-180' : ''} />Como usar e campos recebidos
                </button>
                {open === f.id ? (
                  <div className="flex flex-col gap-4">
                    {f.lastFields?.length ? (
                      <section aria-label="Campos do último envio" className="flex flex-col gap-1.5">
                        <h3 className="text-sm font-semibold">Campos do último envio</h3>
                        <div className="-mx-4 overflow-x-auto px-4">
                          <table className="w-full min-w-[480px] text-left text-[13px]">
                            <thead><tr className="border-b border-line text-muted"><th className="py-1.5 pr-3 font-medium">Campo</th><th className="py-1.5 pr-3 font-medium">Valor</th><th className="py-1.5 font-medium">Virou</th></tr></thead>
                            <tbody>
                              {f.lastFields.map((x, i) => (
                                <tr key={`${x.label}-${i}`} className="border-b border-line last:border-0">
                                  <td className="py-1.5 pr-3">{x.label}</td><td className="max-w-[260px] truncate py-1.5 pr-3">{x.value}</td>
                                  <td className="py-1.5">{USE_LABEL[x.use ?? 'resposta']}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    ) : <p className="text-[13px] text-muted">Ainda não chegou nenhum envio. Faça um teste preenchendo o formulário.</p>}
                    <HowTo url={f.url} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <FormDialog open={!!dialog} form={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void forms.reload(); }} />

      <Confirm open={!!rotate} title={`Gerar novo endereço para ${rotate?.name}?`} confirmLabel="Gerar novo endereço"
        onConfirm={async () => {
          const x = rotate!;
          setRotate(null);
          try { await api('POST', `/api/v1/lead-forms/${x.id}/new-url`); await forms.reload(); } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível gerar o endereço.'); }
        }}
        onCancel={() => setRotate(null)}>
        O endereço atual para de funcionar na hora. Cole o novo no formulário para continuar recebendo.
      </Confirm>
      <Confirm open={!!remove} title={`Excluir ${remove?.name}?`} confirmLabel="Excluir"
        onConfirm={async () => {
          const x = remove!;
          setRemove(null);
          try { await api('DELETE', `/api/v1/lead-forms/${x.id}`); await forms.reload(); } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível excluir.'); }
        }}
        onCancel={() => setRemove(null)}>
        O formulário para de receber respostas. Os contatos e negócios que já entraram continuam no CRM.
      </Confirm>
    </div>
  );
}

/**
 * Para onde vai cada resposta do formulário: campo do negócio, campo do contato, etiqueta
 * (com o texto da resposta) ou só a nota. As perguntas vêm do último envio recebido.
 */
function AnswerMap({ form, map, hasDeal, onChange }: { form: LeadForm | null; map: MapItem[]; hasDeal: boolean; onChange: (m: MapItem[]) => void }) {
  const dealFields = (useFields('deal').data ?? []).filter((f) => !f.archived);
  const contactFields = (useFields('contact').data ?? []).filter((f) => !f.archived);
  const fromLast = (form?.lastFields ?? []).filter((f) => f.use === 'resposta').map((f) => f.label);
  const labels = [...new Set([...fromLast, ...map.map((m) => m.field)])];
  const target = (label: string) => map.find((m) => m.field === label)?.to ?? 'note';
  const setTo = (label: string, to: string) => onChange([...map.filter((m) => m.field !== label), ...(to === 'note' ? [] : [{ field: label, to }])]);
  const sample = (label: string) => form?.lastFields?.find((f) => f.label === label)?.value;
  return (
    <fieldset className="flex flex-col gap-2 rounded-[8px] border border-line p-3">
      <legend className="px-1 text-sm font-semibold">Para onde vai cada resposta</legend>
      {!labels.length ? (
        <p className="text-[13px] text-muted">
          Faça <b>um envio de teste</b> pelo formulário do site. As perguntas (ex.: Série de interesse, Melhor dia para visita) aparecem aqui para você escolher o campo de cada uma. Nome, e-mail e WhatsApp o CRM já reconhece sozinho.
        </p>
      ) : (
        <>
          <p className="text-[12px] text-muted">Todas as respostas continuam na anotação. Escolha também um campo para ver e filtrar organizado.</p>
          <ul className="flex flex-col gap-2">
            {labels.map((label) => (
              <li key={label} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr]">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{label}</p>
                  {sample(label) ? <p className="truncate text-[12px] text-muted">Ex.: {sample(label)}</p> : null}
                </div>
                <select aria-label={`Para onde vai: ${label}`} value={target(label)} onChange={(e) => setTo(label, e.target.value)}
                  className="h-10 min-w-0 rounded-[6px] border border-line-strong bg-surface px-2.5 text-sm">
                  <option value="note">Só na anotação</option>
                  <option value="tag">Virar etiqueta (com a resposta)</option>
                  {hasDeal && dealFields.length ? (
                    <optgroup label="Campo do negócio">
                      {dealFields.map((f) => <option key={f.key} value={`deal:${f.key}`}>{f.label}</option>)}
                    </optgroup>
                  ) : null}
                  {contactFields.length ? (
                    <optgroup label="Campo do contato">
                      {contactFields.map((f) => <option key={f.key} value={`contact:${f.key}`}>{f.label}</option>)}
                    </optgroup>
                  ) : null}
                </select>
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-muted">
            Falta um campo? Crie em <Link href="/configuracoes/campos" className="text-accent hover:underline">Configurações › Campos</Link>. Em campo de opções, a resposta precisa ter o mesmo nome de uma opção (senão fica só na anotação).
          </p>
        </>
      )}
    </fieldset>
  );
}
