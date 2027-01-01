'use client';
import { WaPreview, WaToolbar } from '@/components/ui/wa-format';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, Copy, Link2, Plus, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { ApiError, api, apiUpload } from '@/lib/api';
import {
  COMMENT_TRIGGERS, DEFAULT_SCHEDULING, KEYWORD_TRIGGERS, TRIGGER_TITLE, type FlowScheduling, VARIABLES, WA_VARIABLES, bytes, mediaKind, newId, nodeTitle,
  type FlowButton, type FlowChannel, type FlowIssue, type FlowNode, type FlowOp, type FlowRule, type IgPost, type MediaItem, type NodeData, type NodeType,
} from '@/lib/instagram';
import { defaultParams, fillHeader, fillTemplate, slotHint, slotLabel, templateSlots, type WaTemplate } from '@/lib/messages';
import { useDirectory, useFields, usePipelines, useTags } from '@/components/crm/data';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import { NodeIcon, QrCtx } from './flow-canvas';
import { TriggerIcon } from './trigger-icon';

type Upd<T> = (patch: Partial<T>, mergeKey?: string) => void;

/** Canal do fluxo aberto (muda textos, variáveis e o que cada bloco oferece). */
const ChannelCtx = createContext<FlowChannel>('instagram');

/** Painel lateral com as opções do bloco escolhido. */
export function NodeSettings({ node, issues, accountId, readOnly, channel = 'instagram', onChange, onDelete, onDuplicate, onClose }: {
  node: FlowNode; issues: FlowIssue[]; accountId: string; readOnly?: boolean; channel?: FlowChannel;
  onChange: (data: FlowNode['data'], mergeKey?: string) => void; onDelete: () => void; onDuplicate: () => void; onClose: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const upd = (patch: Record<string, unknown>, key?: string) => onChange({ ...(node.data as any), ...patch }, key ? `${node.id}:${key}` : undefined);
  return (
    <ChannelCtx.Provider value={channel}>
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        {node.type === 'trigger' ? <TriggerIcon type={node.data.type} size={32} /> : <NodeIcon type={node.type} size={32} />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{nodeTitle(node.type, channel)}</h2>
          {node.type === 'trigger' ? <p className="truncate text-[13px] text-muted">{TRIGGER_TITLE[node.data.type]}</p> : null}
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar opções do bloco" className="flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-ink"><X size={16} aria-hidden /></button>
      </div>
      {issues.length ? (
        <ul className="flex flex-col gap-1.5">
          {issues.map((i, k) => <li key={k}><Alert tone={i.level === 'error' ? 'error' : 'warning'}>{i.message}</Alert></li>)}
        </ul>
      ) : null}
      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        {node.type === 'trigger' ? <TriggerSettings d={node.data} accountId={accountId} upd={upd as Upd<NodeData['trigger']>} /> : null}
        {node.type === 'comment_reply' ? <CommentReplySettings d={node.data} upd={upd as Upd<NodeData['comment_reply']>} /> : null}
        {node.type === 'private_reply' || node.type === 'text' ? <MessageSettings type={node.type} d={node.data} upd={upd as Upd<NodeData['text']>} /> : null}
        {node.type === 'template' ? <TemplateSettings d={node.data} accountId={accountId} upd={upd as Upd<NodeData['template']>} /> : null}
        {node.type === 'media' ? <MediaSettings d={node.data} upd={upd as Upd<NodeData['media']>} /> : null}
        {node.type === 'wait' ? <WaitSettings d={node.data} upd={upd as Upd<NodeData['wait']>} /> : null}
        {node.type === 'question' ? <QuestionSettings d={node.data} upd={upd as Upd<NodeData['question']>} /> : null}
        {node.type === 'ai_chat' ? <AiChatSettings d={node.data} upd={upd as Upd<NodeData['ai_chat']>} /> : null}
        {node.type === 'condition' ? <ConditionSettings d={node.data} upd={upd as Upd<NodeData['condition']>} /> : null}
        {node.type === 'random' ? <RandomSettings d={node.data} upd={upd as Upd<NodeData['random']>} /> : null}
        {node.type === 'action' ? <ActionSettings d={node.data} upd={upd as Upd<NodeData['action']>} /> : null}
      </fieldset>
      {node.type !== 'trigger' && !readOnly ? (
        <div className="flex gap-2 border-t border-line pt-3">
          <Button variant="secondary" onClick={onDuplicate}><Copy size={15} aria-hidden />Duplicar</Button>
          <Button variant="danger" onClick={onDelete}><Trash2 size={15} aria-hidden />Excluir bloco</Button>
        </div>
      ) : null}
    </div>
    </ChannelCtx.Provider>
  );
}

function Section({ step, total, title, children }: { step?: number; total?: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div>
        {step ? <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Etapa {step} de {total}</p> : null}
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function Choice({ checked, onSelect, title, desc }: { checked: boolean; onSelect: () => void; title: string; desc?: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onSelect}
      className={`flex items-start gap-2.5 rounded-[8px] border p-2.5 text-left ${checked ? 'border-primary bg-accent-soft' : 'border-line hover:bg-surface-2'}`}>
      <span aria-hidden className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${checked ? 'border-primary' : 'border-line-strong'}`}>
        {checked ? <span className="size-2 rounded-full bg-primary" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{title}</span>
        {desc ? <span className="block text-xs text-muted">{desc}</span> : null}
      </span>
    </button>
  );
}

/** Caixa de texto com atalhos para inserir {{variáveis}} onde está o cursor. */
export function TextVars({ label, value, onChange, max, rows = 4, placeholder, hint }: {
  label: string; value: string; onChange: (v: string) => void; max: number; rows?: number; placeholder?: string; hint?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const wa = useContext(ChannelCtx) === 'whatsapp';
  const vars = wa ? WA_VARIABLES : VARIABLES;
  const [preview, setPreview] = useState(false);
  function insert(k: string) {
    const el = ref.current;
    const tag = `{{${k}}}`;
    const start = el?.selectionStart ?? value.length, end = el?.selectionEnd ?? value.length;
    const next = (value.slice(0, start) + tag + value.slice(end)).slice(0, max);
    onChange(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + tag.length, start + tag.length); });
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
        <span className={`text-xs ${value.length > max * 0.9 ? 'text-warn' : 'text-muted'}`}>{value.length}/{max}</span>
      </div>
      {wa ? <WaToolbar target={ref} preview={preview} onPreview={setPreview} /> : null}
      <textarea id={id} ref={ref} rows={rows} maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
        className="rounded-[6px] border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted" />
      {wa && preview ? <WaPreview text={value} /> : null}
      <div className="flex flex-wrap gap-1" aria-label="Inserir variável">
        {vars.map((v) => (
          <button key={v.key} type="button" onClick={() => insert(v.key)} title={v.label}
            className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-muted hover:bg-surface-2 hover:text-ink">{`{{${v.key}}}`}</button>
        ))}
      </div>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

// ---- Gatilho -----------------------------------------------------------------------

/** IDs dos anúncios: o texto fica livre enquanto digita; vale ao sair do campo. */
function AdIds({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [txt, setTxt] = useState(value.join(', '));
  const commit = () => { const ids = [...new Set(txt.split(/[\s,;]+/).map((x) => x.replace(/\D/g, '')).filter((x) => x.length >= 5 && x.length <= 40))].slice(0, 20); onChange(ids); setTxt(ids.join(', ')); };
  return (
    <Field label="IDs dos anúncios (separe por vírgula)" value={txt} inputMode="numeric" onChange={(e) => setTxt(e.target.value)} onBlur={commit}
      hint="Com mais de um fluxo de anúncio, o do anúncio escolhido vale antes do “qualquer anúncio”." />
  );
}

function TriggerSettings({ d, accountId, upd }: { d: NodeData['trigger']; accountId: string; upd: Upd<NodeData['trigger']> }) {
  const wa = useContext(ChannelCtx) === 'whatsapp';
  const [kw, setKw] = useState('');
  const isComment = COMMENT_TRIGGERS.includes(d.type);
  const usesKeywords = KEYWORD_TRIGGERS.includes(d.type);
  const total = d.type === 'comment' || d.type === 'wa_ad' ? (usesKeywords ? 3 : 2) : usesKeywords ? 2 : 1;
  if (d.type === 'wa_broadcast') {
    return (
      <>
        <p className="text-[13px] text-muted">O fluxo começa quando você envia uma transmissão (campanha) com ele. O primeiro passo é o modelo aprovado: cada botão de resposta do modelo continua a conversa pelo caminho dele.</p>
        <Alert tone="info">Para enviar: publique o fluxo e crie uma campanha em <Link href="/campanhas/nova" className="underline">Campanhas</Link> escolhendo este WhatsApp e o fluxo.</Alert>
      </>
    );
  }
  const addKw = () => {
    const words = kw.split(',').map((w) => w.trim()).filter(Boolean).filter((w) => !d.keywords.includes(w));
    if (words.length) upd({ keywords: [...d.keywords, ...words].slice(0, 30) });
    setKw('');
  };
  let step = 0;
  return (
    <>
      {d.type === 'comment' ? (
        <Section step={++step} total={total} title="Em quais publicações?">
          <div role="radiogroup" aria-label="Publicações" className="flex flex-col gap-2">
            <Choice checked={d.posts === 'any'} onSelect={() => upd({ posts: 'any' })} title="Qualquer post ou reels" desc="Inclusive os que você publicar depois." />
            <Choice checked={d.posts === 'chosen'} onSelect={() => upd({ posts: 'chosen' })} title="Só nos posts que eu escolher" desc="Até 20 publicações." />
          </div>
          {d.posts === 'chosen' ? <PostPicker accountId={accountId} value={d.postIds} onChange={(postIds) => upd({ postIds })} /> : null}
        </Section>
      ) : null}
      {d.type === 'wa_ad' ? (
        <Section step={++step} total={total} title="De quais anúncios?">
          <p className="text-[13px] text-muted">Começa quando a pessoa clica num anúncio de “Enviar mensagem” para este WhatsApp e manda a primeira mensagem. Pelas regras da Meta, as mensagens dos 3 dias seguintes não são cobradas (inclusive modelos).</p>
          <div role="radiogroup" aria-label="Anúncios" className="flex flex-col gap-2">
            <Choice checked={d.posts === 'any'} onSelect={() => upd({ posts: 'any' })} title="Qualquer anúncio" desc="Todo anúncio que leva para este WhatsApp." />
            <Choice checked={d.posts === 'chosen'} onSelect={() => upd({ posts: 'chosen' })} title="Só nos anúncios que eu escolher" desc="Pelo ID do anúncio (Gerenciador de Anúncios › coluna “Identificação do anúncio”)." />
          </div>
          {d.posts === 'chosen' ? (
<AdIds value={d.postIds} onChange={(postIds) => upd({ postIds })} />
          ) : null}
        </Section>
      ) : null}
      {usesKeywords ? (
        <Section step={++step} total={total} title={isComment ? 'Quando o comentário…' : d.type === 'story_reply' ? 'Quando a resposta…' : 'Quando a mensagem…'}>
          <div role="radiogroup" aria-label="Palavras-chave" className="flex flex-col gap-2">
            <Choice checked={d.match === 'contains'} onSelect={() => upd({ match: 'contains' })} title="Tiver uma destas palavras" desc="Ex.: “eu quero!!” dispara com “quero”." />
            <Choice checked={d.match === 'exact'} onSelect={() => upd({ match: 'exact' })} title="For exatamente uma destas palavras" />
            <Choice checked={d.match === 'any'} onSelect={() => upd({ match: 'any' })} title="Qualquer texto" />
          </div>
          {d.match !== 'any' ? (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <input aria-label="Nova palavra-chave" value={kw} maxLength={60} placeholder="Ex.: eu quero, link, preço"
                  onChange={(e) => setKw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addKw(); } }}
                  className="h-10 min-w-0 flex-1 rounded-[6px] border border-line-strong bg-surface px-3 text-sm" />
                <Button variant="secondary" onClick={addKw} disabled={!kw.trim()}>Adicionar</Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {d.keywords.map((k) => (
                  <span key={k} className="inline-flex h-7 items-center gap-1 rounded-full bg-accent-soft pl-2.5 pr-1 text-[13px] font-medium">
                    {k}
                    <button type="button" aria-label={`Remover ${k}`} onClick={() => upd({ keywords: d.keywords.filter((x) => x !== k) })}
                      className="flex size-5 items-center justify-center rounded-full hover:bg-surface"><X size={12} aria-hidden /></button>
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted">Maiúsculas, acentos e pontuação não importam.</p>
            </div>
          ) : null}
        </Section>
      ) : null}
      <Section step={++step} total={total} title="Quantas vezes por pessoa?">
        <Select label="Frequência" value={d.frequency} onChange={(e) => upd({ frequency: e.target.value as NodeData['trigger']['frequency'] })}>
          {d.type === 'comment' || d.type === 'live_comment' ? <option value="once_per_post">Uma vez por pessoa em cada publicação</option> : null}
          <option value="once_per_contact">Só uma vez por pessoa</option>
          <option value="every">Toda vez</option>
        </Select>
        {wa ? (
          <Field label="Esperar antes da primeira mensagem (segundos)" type="number" min={0} max={300} value={d.startDelaySeconds ?? 0}
            onChange={(e) => upd({ startDelaySeconds: Math.max(0, Math.min(300, Math.round(Number(e.target.value) || 0))) })}
            hint="Parece mais humano: a resposta não sai na hora. No QR code, a pessoa vê “digitando…”. 0 = responde na hora." />
        ) : null}
      </Section>
      {d.type === 'story_mention' ? <p className="text-xs text-muted">Dispara quando alguém marca a sua conta no story. A conversa no direct já fica aberta.</p> : null}
      {d.type === 'reaction' ? <p className="text-xs text-muted">Dispara quando alguém reage (❤️, 😂…) a uma mensagem que você mandou no direct.</p> : null}
      {isComment ? <Alert tone="info">No comentário, o Instagram só deixa mandar <strong>uma</strong> mensagem no privado (a “Resposta no privado”). A conversa continua quando a pessoa toca no botão.</Alert> : null}
    </>
  );
}

function PostPicker({ accountId, value, onChange }: { accountId: string; value: string[]; onChange: (ids: string[]) => void }) {
  const [posts, setPosts] = useState<IgPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setPosts(await api<IgPost[]>('GET', `/api/v1/instagram/posts?accountId=${accountId}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.title : 'Não foi possível buscar as publicações.');
    } finally {
      setLoading(false);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [accountId]);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : value.length >= 20 ? value : [...value, id]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{value.length} de 20 escolhidas</span>
        <button type="button" onClick={load} className="inline-flex items-center gap-1 hover:text-ink"><RefreshCw size={12} aria-hidden />Atualizar</button>
      </div>
      {loading && !posts ? <div className="flex justify-center py-4"><Spinner label="Carregando publicações" /></div> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {posts ? (
        <ul className="grid max-h-[320px] grid-cols-3 gap-1.5 overflow-y-auto">
          {posts.map((p) => {
            const on = value.includes(p.id);
            return (
              <li key={p.id}>
                <button type="button" aria-pressed={on} onClick={() => toggle(p.id)} title={p.caption || p.id}
                  className={`relative block aspect-square w-full overflow-hidden rounded-[6px] border-2 bg-surface-2 ${on ? 'border-primary' : 'border-transparent'}`}>
                  {p.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.thumbnail} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
                  ) : <span className="flex size-full items-center justify-center p-1 text-[10px] text-muted">{p.caption.slice(0, 40) || 'Sem prévia'}</span>}
                  <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white">{p.type === 'reels' ? 'Reels' : 'Post'}</span>
                  {on ? <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-primary text-primary-fg"><Check size={12} aria-hidden /></span> : null}
                  <span className="sr-only">{p.caption || p.id}</span>
                </button>
              </li>
            );
          })}
          {value.filter((id) => !posts.some((p) => p.id === id)).map((id) => (
            <li key={id}>
              <button type="button" aria-pressed onClick={() => toggle(id)} className="flex aspect-square w-full items-center justify-center rounded-[6px] border-2 border-primary bg-surface-2 p-1 text-[10px] text-muted">
                Publicação antiga ({id.slice(-5)})
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---- Mensagens ---------------------------------------------------------------------

function CommentReplySettings({ d, upd }: { d: NodeData['comment_reply']; upd: Upd<NodeData['comment_reply']> }) {
  const set = (i: number, v: string) => upd({ variants: d.variants.map((x, k) => (k === i ? v : x)) }, `v${i}`);
  return (
    <>
      <p className="text-[13px] text-muted">Resposta pública no comentário. Com mais de uma, o CRM sorteia — fica mais natural e o Instagram não confunde com spam.</p>
      {d.variants.map((v, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><TextVars label={`Resposta ${i + 1}`} value={v} max={300} rows={2} onChange={(x) => set(i, x)} /></div>
          {d.variants.length > 1 ? (
            <button type="button" aria-label={`Remover resposta ${i + 1}`} onClick={() => upd({ variants: d.variants.filter((_, k) => k !== i) })}
              className="mt-6 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
          ) : null}
        </div>
      ))}
      {d.variants.length < 3 ? <Button variant="secondary" onClick={() => upd({ variants: [...d.variants, ''] })}><Plus size={15} aria-hidden />Outra resposta (até 3)</Button> : null}
    </>
  );
}

function MessageSettings({ type, d, upd }: { type: 'private_reply' | 'text'; d: NodeData['text']; upd: Upd<NodeData['text']> }) {
  const wa = useContext(ChannelCtx) === 'whatsapp';
  const qr = useContext(QrCtx);
  if (qr && type === 'text') return <QrMessageSettings d={d} upd={upd} />;
  const setBtn = (id: string, patch: Partial<FlowButton>) => upd({ buttons: d.buttons.map((b) => (b.id === id ? { ...b, ...patch } : b)) }, `btn:${id}`);
  return (
    <>
      {type === 'private_reply' ? (
        <p className="text-[13px] text-muted">A mensagem que chega no direct de quem comentou. Coloque um botão: quando a pessoa toca, a conversa abre e o fluxo continua.</p>
      ) : null}
      {wa ? <p className="text-[13px] text-muted">Mensagem livre com até 3 botões de resposta. Só chega até 24 h depois da última mensagem da pessoa (o clique num botão conta).</p> : null}
      <TextVars label="Mensagem" value={d.text} max={type === 'private_reply' ? 640 : 1000} rows={5} onChange={(text) => upd({ text }, 'text')}
        placeholder="Oi, {{nome}}! …" />
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Botões <span className="font-normal text-muted">(até 3)</span></h3>
        {d.buttons.map((b, i) => (
          <div key={b.id} className="flex flex-col gap-2 rounded-[8px] border border-line p-2.5">
            <div className="flex items-end gap-2">
              <Field className="min-w-0 flex-1" label={`Botão ${i + 1}`} value={b.title} maxLength={20} onChange={(e) => setBtn(b.id, { title: e.target.value })} />
              <button type="button" aria-label={`Remover botão ${i + 1}`} onClick={() => upd({ buttons: d.buttons.filter((x) => x.id !== b.id) })}
                className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
            </div>
            <div role="radiogroup" aria-label={`O que o botão ${i + 1} faz`} className="flex gap-1.5 text-xs">
              <button type="button" role="radio" aria-checked={b.url == null} onClick={() => setBtn(b.id, { url: null })}
                className={`flex-1 rounded-[6px] border px-2 py-1.5 ${b.url == null ? 'border-primary bg-accent-soft font-medium' : 'border-line'}`}>Continua o fluxo</button>
              <button type="button" role="radio" aria-checked={b.url != null} onClick={() => setBtn(b.id, { url: b.url ?? 'https://' })}
                className={`flex flex-1 items-center justify-center gap-1 rounded-[6px] border px-2 py-1.5 ${b.url != null ? 'border-primary bg-accent-soft font-medium' : 'border-line'}`}><Link2 size={12} aria-hidden />Abre um link</button>
            </div>
            {b.url != null ? <Field label="Link" type="url" value={b.url} maxLength={2000} onChange={(e) => setBtn(b.id, { url: e.target.value })} /> : (
              <p className="text-xs text-muted">Ligue a bolinha “{b.title || 'Botão'}” do bloco ao próximo passo.</p>
            )}
          </div>
        ))}
        {d.buttons.length < 3 ? (
          <Button variant="secondary" onClick={() => upd({ buttons: [...d.buttons, { id: newId('b'), title: d.buttons.length ? 'Saber mais' : 'Quero', url: null }] })}>
            <Plus size={15} aria-hidden />Adicionar botão
          </Button>
        ) : null}
      </section>
    </>
  );
}

/**
 * WhatsApp por QR code: mensagem com até 10 opções numeradas. A pessoa
 * responde com o número, o nome ou uma palavra da opção; cada opção é uma saída.
 */
function QrMessageSettings({ d, upd }: { d: NodeData['text']; upd: Upd<NodeData['text']> }) {
  const opts = d.buttons.filter((b) => b.url == null);
  const links = d.buttons.filter((b) => b.url != null);
  const setBtn = (id: string, patch: Partial<FlowButton>) => upd({ buttons: d.buttons.map((b) => (b.id === id ? { ...b, ...patch } : b)) }, `btn:${id}`);
  const move = (id: string, dir: -1 | 1) => {
    const i = opts.findIndex((b) => b.id === id);
    const j = i + dir;
    if (j < 0 || j >= opts.length) return;
    const next = [...opts];
    [next[i], next[j]] = [next[j]!, next[i]!];
    upd({ buttons: [...next, ...links] });
  };
  const [kw, setKw] = useState<Record<string, string>>({});
  const addKw = (b: FlowButton) => {
    const v = (kw[b.id] ?? '').trim();
    if (!v) return;
    setBtn(b.id, { keywords: [...new Set([...(b.keywords ?? []), v])].slice(0, 10) });
    setKw({ ...kw, [b.id]: '' });
  };
  return (
    <>
      <p className="text-[13px] text-muted">No WhatsApp por QR code, as opções chegam numeradas (1️⃣, 2️⃣…) e a pessoa responde com o número ou o nome. Botões clicáveis só existem no WhatsApp oficial.</p>
      <TextVars label="Mensagem" value={d.text} max={1000} rows={5} onChange={(text) => upd({ text }, 'text')} placeholder="Oi, {{primeiro_nome}}! Quer saber mais sobre a promoção?"
        hint="Use a barra para negrito, itálico, listas…; “Prévia” mostra como chega no celular." />
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Opções de resposta <span className="font-normal text-muted">(até 10)</span></h3>
        {opts.map((b, i) => (
          <div key={b.id} className="flex flex-col gap-2 rounded-[8px] border border-line p-2.5">
            <div className="flex items-end gap-1.5">
              <span aria-hidden className="mb-2 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold">{i + 1}</span>
              <Field className="min-w-0 flex-1" label={`Opção ${i + 1}`} value={b.title} maxLength={20} onChange={(e) => setBtn(b.id, { title: e.target.value })} />
              <button type="button" aria-label={`Subir opção ${i + 1}`} disabled={i === 0} onClick={() => move(b.id, -1)}
                className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 disabled:opacity-30">↑</button>
              <button type="button" aria-label={`Remover opção ${i + 1}`} onClick={() => upd({ buttons: d.buttons.filter((x) => x.id !== b.id) })}
                className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-muted">Também vale:</span>
              {(b.keywords ?? []).map((k) => (
                <span key={k} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs">
                  {k}<button type="button" aria-label={`Tirar ${k}`} onClick={() => setBtn(b.id, { keywords: (b.keywords ?? []).filter((x) => x !== k) })} className="text-muted hover:text-bad"><X size={11} aria-hidden /></button>
                </span>
              ))}
              <input aria-label={`Outra palavra para a opção ${i + 1}`} value={kw[b.id] ?? ''} maxLength={40} placeholder="ex.: sim, quero"
                onChange={(e) => setKw({ ...kw, [b.id]: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addKw(b); } }} onBlur={() => addKw(b)}
                className="h-7 min-w-[110px] flex-1 rounded-[6px] border border-line bg-surface px-2 text-xs" />
            </div>
          </div>
        ))}
        {opts.length < 10 ? (
          <Button variant="secondary" onClick={() => upd({ buttons: [...opts, { id: newId('b'), title: opts.length ? `Opção ${opts.length + 1}` : 'Sim', url: null, keywords: [] }, ...links] })}>
            <Plus size={15} aria-hidden />Adicionar opção
          </Button>
        ) : null}
        {opts.length ? <p className="text-xs text-muted">Ligue cada bolinha (1, 2, 3…) ao próximo passo. “Outra resposta” recebe o que não for nenhuma opção.</p> : null}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Links <span className="font-normal text-muted">(vão no fim da mensagem)</span></h3>
        {links.map((b, i) => (
          <div key={b.id} className="flex flex-col gap-2 rounded-[8px] border border-line p-2.5">
            <div className="flex items-end gap-2">
              <Field className="min-w-0 flex-1" label={`Nome do link ${i + 1}`} value={b.title} maxLength={20} onChange={(e) => setBtn(b.id, { title: e.target.value })} />
              <button type="button" aria-label={`Remover link ${i + 1}`} onClick={() => upd({ buttons: d.buttons.filter((x) => x.id !== b.id) })}
                className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
            </div>
            <Field label="Endereço" type="url" value={b.url ?? ''} maxLength={2000} onChange={(e) => setBtn(b.id, { url: e.target.value })} />
          </div>
        ))}
        {links.length < 3 ? <Button variant="secondary" onClick={() => upd({ buttons: [...d.buttons, { id: newId('b'), title: 'Ver oferta', url: 'https://', keywords: [] }] })}><Link2 size={15} aria-hidden />Adicionar link</Button> : null}
      </section>
      {opts.length ? (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-primary)]" checked={d.ai !== false} onChange={(e) => upd({ ai: e.target.checked })} />
            <span>
              <span className="font-medium">Entender a resposta com IA</span>
              <span className="block text-xs text-muted">&quot;ss&quot;, &quot;pode&quot;, &quot;👍&quot;, &quot;nn&quot; já são entendidos sem IA. Com a chave da OpenAI em Configurações › Integrações, a IA entende o resto (&quot;manda aí&quot;, &quot;tô sem tempo hoje&quot;) e, se não der para saber, pergunta de volta de um jeito natural no lugar do texto abaixo.</span>
            </span>
          </label>
          <Field label="Se a resposta não for nenhuma opção, dizer" value={d.retryText ?? ''} maxLength={300} onChange={(e) => upd({ retryText: e.target.value }, 'retry')}
            hint="Manda de novo com as opções (até 2 vezes). Se ligar a saída “Outra resposta”, segue por ela em vez disso." />
          <Field label="Esperar a resposta por (horas)" type="number" min={1} max={168} value={d.timeoutHours ?? ''} placeholder="168 (7 dias)"
            onChange={(e) => upd({ timeoutHours: e.target.value ? Math.max(1, Math.min(168, Math.round(Number(e.target.value)))) : null }, 'timeout')}
            hint="Depois disso, segue pela saída “Não respondeu” (se estiver ligada) ou encerra." />
        </>
      ) : null}
    </>
  );
}

/** Sorteio: divide as pessoas entre caminhos (teste A/B de mensagens). */
function RandomSettings({ d, upd }: { d: NodeData['random']; upd: Upd<NodeData['random']> }) {
  const total = d.weights.reduce((a, w) => a + w, 0);
  return (
    <>
      <p className="text-[13px] text-muted">Cada pessoa vai por um caminho, sorteado pelo peso. Use para testar duas mensagens e ver qual responde mais em Resultados.</p>
      {d.weights.map((w, i) => (
        <div key={i} className="flex items-end gap-2">
          <Field className="min-w-0 flex-1" label={`Caminho ${'ABCDE'[i]} (%)`} type="number" min={0} max={100} value={w}
            onChange={(e) => upd({ weights: d.weights.map((x, k) => (k === i ? Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) : x)) }, `w${i}`)} />
          {d.weights.length > 2 ? (
            <button type="button" aria-label={`Remover caminho ${'ABCDE'[i]}`} onClick={() => upd({ weights: d.weights.filter((_, k) => k !== i) })}
              className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
          ) : null}
        </div>
      ))}
      {total !== 100 ? <p className="text-xs text-warn">Os pesos somam {total}%: o sorteio usa a proporção entre eles.</p> : null}
      {d.weights.length < 5 ? <Button variant="secondary" onClick={() => upd({ weights: [...d.weights, 0] })}><Plus size={15} aria-hidden />Adicionar caminho</Button> : null}
    </>
  );
}

/** WhatsApp: escolhe o modelo aprovado deste número; as respostas rápidas do modelo viram as saídas do bloco. */
function TemplateSettings({ d, accountId, upd }: { d: NodeData['template']; accountId: string; upd: Upd<NodeData['template']> }) {
  const [items, setItems] = useState<WaTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api<{ items: WaTemplate[] }>('GET', `/api/v1/whatsapp-templates?accountId=${accountId}&approved=1`)
    .then((r) => { setItems(r.items); setError(null); }).catch((e) => { setItems([]); setError(e instanceof ApiError ? e.title : 'Não foi possível buscar os modelos.'); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [accountId]);
  const chosen = items?.find((t) => t.id === d.templateId) ?? null;
  function pick(id: string) {
    const t = items?.find((x) => x.id === id);
    if (!t) { upd({ templateId: null, name: null, params: [], buttons: [] }); return; }
    const n = templateSlots(t);
    upd({
      templateId: t.id, name: `${t.name} (${t.language})`,
      params: defaultParams(t, d.params, '{{nome}}').slice(0, n),
      buttons: t.buttons.flatMap((b, i): FlowButton[] => (b.type === 'QUICK_REPLY' ? [{ id: `q${i}`, title: b.text, url: null }] : [])),
    });
  }
  const linkButtons = chosen?.buttons.filter((b) => b.type !== 'QUICK_REPLY') ?? [];
  return (
    <>
      <p className="text-[13px] text-muted">Mensagem aprovada pela Meta: chega mesmo para quem não fala com você há mais de 24 h. Cada botão de resposta rápida continua o fluxo pelo caminho dele.</p>
      <div className="flex items-end gap-2">
        <Select className="min-w-0 flex-1" label="Modelo aprovado" value={d.templateId ?? ''} onChange={(e) => pick(e.target.value)}>
          <option value="">{items === null ? 'Carregando…' : items.length ? 'Escolha o modelo' : 'Nenhum modelo aprovado neste número'}</option>
          {(items ?? []).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}
          {d.templateId && items && !chosen ? <option value={d.templateId}>{d.name ?? 'Modelo'} (não está mais aprovado)</option> : null}
        </Select>
        <button type="button" aria-label="Atualizar modelos" onClick={() => void load()} className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-ink"><RefreshCw size={15} aria-hidden /></button>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <p className="text-xs text-muted">Para criar um modelo com imagem e botões, vá em <Link href="/configuracoes/canais" className="underline">Configurações › Canais › Modelos</Link>. A Meta aprova em minutos ou horas.</p>
      {chosen ? (
        <>
          {d.params.length ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Variáveis do modelo</h3>
              {d.params.map((v, i) => (
                <TextVars key={i} label={`${slotLabel(chosen, i)}${chosen.examples[i] ? ` · ex.: ${chosen.examples[i]}` : ''}`} value={v} max={1000} rows={1}
                  hint={slotHint(chosen, i, v)}
                  onChange={(x) => upd({ params: d.params.map((p, k) => (k === i ? x : p)) }, `p${i}`)} />
              ))}
            </section>
          ) : null}
          <div className="rounded-[10px] border border-line bg-surface-2 p-3 text-[13px]">
            {chosen.headerFormat && chosen.headerFormat !== 'TEXT' ? <p className="mb-1 text-xs text-muted">[{chosen.headerFormat === 'IMAGE' ? 'Imagem' : chosen.headerFormat === 'VIDEO' ? 'Vídeo' : 'Documento'} no topo]</p> : null}
            {chosen.header && chosen.headerFormat !== 'IMAGE' && chosen.headerFormat !== 'VIDEO' && chosen.headerFormat !== 'DOCUMENT' ? <p className="font-semibold">{fillHeader(chosen, d.params)}</p> : null}
            <p className="whitespace-pre-wrap">{fillTemplate(chosen.body, d.params)}</p>
            {chosen.footer ? <p className="mt-1 text-xs text-muted">{chosen.footer}</p> : null}
          </div>
          <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-semibold">Botões</h3>
            {d.buttons.length ? d.buttons.map((b) => <p key={b.id} className="rounded-[6px] border border-line px-2.5 py-1.5 text-[13px]">↩ {b.title} <span className="text-xs text-muted">— ligue a bolinha “{b.title}” ao próximo passo</span></p>)
              : <p className="text-xs text-muted">Este modelo não tem botões de resposta rápida: o fluxo segue direto para o próximo passo.</p>}
            {linkButtons.map((b, i) => <p key={i} className="text-xs text-muted">🔗 {b.text} (abre {b.type === 'URL' ? 'o link' : 'a ligação'}; não continua o fluxo)</p>)}
          </section>
        </>
      ) : null}
    </>
  );
}

function MediaSettings({ d, upd }: { d: NodeData['media']; upd: Upd<NodeData['media']> }) {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = () => api<{ items: MediaItem[] }>('GET', '/api/v1/instagram/media').then((r) => setItems(r.items)).catch(() => setItems([]));
  useEffect(() => { void load(); }, []);
  async function upload(f: File) {
    setBusy(true);
    setError(null);
    try {
      const m = await apiUpload<MediaItem>('/api/v1/instagram/media', f);
      upd({ fileId: m.id, name: m.name, kind: mediaKind(m.contentType) });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.errors[0]?.message ?? e.title : 'Não foi possível enviar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="text-[13px] text-muted">Imagem, vídeo, áudio ou PDF da biblioteca de mídia.</p>
      <input ref={file} type="file" className="hidden" accept="image/jpeg,image/png,video/mp4,video/quicktime,audio/mp4,audio/x-m4a,audio/aac,audio/wav,application/pdf"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} aria-label="Enviar arquivo" />
      <Button variant="secondary" loading={busy} onClick={() => file.current?.click()}><Upload size={15} aria-hidden />Enviar arquivo</Button>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {items === null ? <Spinner label="Carregando biblioteca" /> : items.length === 0 ? <p className="text-xs text-muted">A biblioteca está vazia.</p> : (
        <ul role="radiogroup" aria-label="Arquivo" className="flex max-h-[300px] flex-col gap-1 overflow-y-auto">
          {items.map((m) => (
            <li key={m.id}>
              <button type="button" role="radio" aria-checked={d.fileId === m.id} onClick={() => upd({ fileId: m.id, name: m.name, kind: mediaKind(m.contentType) })}
                className={`flex w-full items-center gap-2 rounded-[6px] border px-2.5 py-2 text-left text-[13px] ${d.fileId === m.id ? 'border-primary bg-accent-soft' : 'border-line hover:bg-surface-2'}`}>
                <span className="min-w-0 flex-1 truncate">{m.name}</span>
                <span className="shrink-0 text-xs text-muted">{bytes(m.size)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function WaitSettings({ d, upd }: { d: NodeData['wait']; upd: Upd<NodeData['wait']> }) {
  const wa = useContext(ChannelCtx) === 'whatsapp';
  return (
    <>
      <div className="flex gap-2">
        <Field className="w-28" label="Esperar" type="number" min={1} max={10000} value={d.amount}
          onChange={(e) => upd({ amount: Math.max(1, Math.min(10000, Math.round(Number(e.target.value) || 1))) }, 'amount')} />
        <Select className="flex-1" label="Unidade" value={d.unit} onChange={(e) => upd({ unit: e.target.value as NodeData['wait']['unit'] })}>
          <option value="seconds">segundos</option><option value="minutes">minutos</option><option value="hours">horas</option><option value="days">dias</option>
        </Select>
      </div>
      {wa && d.unit === 'seconds' ? <p className="text-xs text-muted">No WhatsApp por QR code, a pessoa vê &quot;digitando…&quot; nos últimos segundos da espera.</p> : null}
      <p className="text-xs text-muted">{wa
        ? 'O WhatsApp só permite mensagem livre até 24 horas depois da última mensagem da pessoa; depois disso, use um modelo aprovado.'
        : 'O Instagram só permite mensagens até 24 horas depois da última mensagem da pessoa.'}</p>
    </>
  );
}

function QuestionSettings({ d, upd }: { d: NodeData['question']; upd: Upd<NodeData['question']> }) {
  const fields = useFields('contact').data ?? [];
  return (
    <>
      <TextVars label="Pergunta" value={d.text} max={1000} rows={3} onChange={(text) => upd({ text }, 'text')} placeholder="Qual o seu melhor e-mail?" />
      <Select label="Guardar a resposta em" value={d.saveTo}
        onChange={(e) => {
          const saveTo = e.target.value as NodeData['question']['saveTo'];
          upd({ saveTo, validate: saveTo === 'email' ? 'email' : saveTo === 'phone' ? 'phone' : saveTo === 'name' ? 'text' : d.validate,
            key: saveTo === 'email' ? 'email' : saveTo === 'phone' ? 'telefone' : saveTo === 'name' ? 'nome_informado' : d.key });
        }}>
        <option value="var">Variável do fluxo</option>
        <option value="name">Nome do contato (atualiza o cadastro)</option>
        <option value="field">Campo do contato</option>
        <option value="email">E-mail do contato</option>
        <option value="phone">Telefone do contato</option>
      </Select>
      {d.saveTo === 'field' ? (
        <Select label="Campo" value={d.key} onChange={(e) => upd({ key: e.target.value })}>
          <option value="">Escolha…</option>
          {fields.map((f) => <option key={f.id} value={f.key}>{f.label}</option>)}
        </Select>
      ) : d.saveTo === 'name' ? (
        <p className="text-xs text-muted">A resposta vira o nome e o sobrenome do contato (e fica em {'{{nome_informado}}'}). Se não parecer um nome (“oi”, números, emoji), o cadastro fica como estava.</p>
      ) : d.saveTo === 'var' ? (
        <Field label="Nome da variável" value={d.key} maxLength={40} hint={`Use nas mensagens seguintes como {{${d.key || 'resposta'}}}.`}
          onChange={(e) => upd({ key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }, 'key')} />
      ) : null}
      <Select label="Aceitar" value={d.validate} onChange={(e) => upd({ validate: e.target.value as NodeData['question']['validate'] })}>
        <option value="text">Qualquer texto</option><option value="email">Só e-mail válido</option>
        <option value="phone">Só telefone válido</option><option value="number">Só número</option>
      </Select>
      {d.validate !== 'text' ? <Field label="Se a resposta não servir, dizer" value={d.retryText} maxLength={300} onChange={(e) => upd({ retryText: e.target.value }, 'retry')} hint="Pergunta de novo até 2 vezes." /> : null}
      <Select label="Esperar a resposta por" value={String(d.timeoutHours ?? '')} onChange={(e) => upd({ timeoutHours: e.target.value ? Number(e.target.value) : null })}>
        <option value="1">1 hora</option><option value="6">6 horas</option><option value="23">23 horas</option><option value="">7 dias</option>
      </Select>
      <p className="text-xs text-muted">Sem resposta no prazo, o fluxo segue pela saída “Não respondeu” (se estiver ligada).</p>
    </>
  );
}

function AiChatSettings({ d, upd }: { d: NodeData['ai_chat']; upd: Upd<NodeData['ai_chat']> }) {
  const id = useId();
  return (
    <>
      <p className="text-xs text-muted">
        A IA da empresa conversa com a pessoa com as próprias palavras, seguindo as instruções, até atingir o objetivo, a pessoa pedir alguém da equipe
        ou chegar no limite de respostas. Escolha a IA (OpenAI ou Claude) em <Link className="text-info underline" href="/configuracoes/integracoes">Configurações › Integrações</Link>.
      </p>
      <TextVars label="Primeira mensagem (opcional)" value={d.firstMessage} max={1000} rows={3} onChange={(firstMessage) => upd({ firstMessage }, 'first')}
        placeholder="Oi, {{nome}}! Vi que você se interessou pelo consórcio. Posso te fazer duas perguntas rápidas?"
        hint="Vazia: a IA escreve a primeira mensagem a partir das instruções." />
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-[13px] font-medium">Instruções para a IA</label>
        <textarea id={id} rows={8} maxLength={4000} value={d.instructions} onChange={(e) => upd({ instructions: e.target.value }, 'instructions')}
          placeholder={'Você é a Ana, da Servocar Consórcios. Pergunte qual bem a pessoa quer (imóvel, carro…), o valor aproximado e se ela tem pressa.\nInformações: parcelas a partir de R$ 300; sem juros, só taxa de administração; não prometa contemplação em data certa.'}
          className="rounded-[6px] border border-line-strong bg-surface px-3 py-2 text-sm" />
        <p className="text-xs text-muted">Quem a IA é, como falar, o que perguntar e o que ela pode (e não pode) dizer. {d.instructions.length}/4000</p>
      </div>
      <Field label="Objetivo da conversa" value={d.goal} maxLength={300} onChange={(e) => upd({ goal: e.target.value }, 'goal')}
        placeholder="A pessoa aceitar uma ligação com um consultor" hint="Quando a IA perceber que chegou nisso, o fluxo segue pela saída “Objetivo atingido”." />
      <div className="flex gap-2">
        <Field className="w-36" label="Máximo de respostas" type="number" min={1} max={30} value={d.maxReplies}
          onChange={(e) => upd({ maxReplies: Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 1))) }, 'max')} />
        <Select className="flex-1" label="Esperar cada resposta por" value={String(d.timeoutHours ?? '')} onChange={(e) => upd({ timeoutHours: e.target.value ? Number(e.target.value) : null })}>
          <option value="1">1 hora</option><option value="6">6 horas</option><option value="23">23 horas</option><option value="">7 dias</option>
        </Select>
      </div>
      <SchedulingSettings s={{ ...DEFAULT_SCHEDULING, ...(d.scheduling ?? {}) }} upd={(patch, key) => upd({ scheduling: { ...DEFAULT_SCHEDULING, ...(d.scheduling ?? {}), ...patch } }, key)} />
      <p className="text-xs text-muted">
        Saídas: “Objetivo atingido”; “Pediu alguém da equipe” (também quando a pessoa se irrita ou pede para parar); “Limite ou IA fora do ar”; “Não respondeu”.
        O resumo da conversa fica em {'{{ia_resumo}}'} (use num aviso para a equipe). Se alguém da equipe responder pelo celular, a IA para.
      </p>
    </>
  );
}

const WEEKDAYS = [[1, 'seg'], [2, 'ter'], [3, 'qua'], [4, 'qui'], [5, 'sex'], [6, 'sáb'], [7, 'dom']] as const;

/** Conversa com IA: de onde vêm os horários livres e como marcar. */
function SchedulingSettings({ s, upd }: { s: FlowScheduling; upd: (patch: Partial<FlowScheduling>, key?: string) => void }) {
  const members = useDirectory().data?.members ?? [];
  const [types, setTypes] = useState<{ uri: string; name: string; duration: number | null }[] | null>(null);
  const [typesError, setTypesError] = useState<string | null>(null);
  useEffect(() => {
    if (s.provider !== 'calendly' || types) return;
    api<{ items: { uri: string; name: string; duration: number | null }[] }>('GET', '/api/v1/integrations/calendly/event-types')
      .then((r) => { setTypes(r.items); setTypesError(null); })
      .catch((e) => setTypesError(e instanceof ApiError ? e.title : 'Não foi possível ler o Calendly.'));
  }, [s.provider, types]);
  return (
    <div className="flex flex-col gap-3 rounded-[8px] border border-line p-3">
      <Select label="Marcar horário na conversa" value={s.provider} onChange={(e) => upd({ provider: e.target.value as FlowScheduling['provider'] })}>
        <option value="none">Não marcar horário</option>
        <option value="crm">Agenda do CRM (a IA já marca a reunião)</option>
        <option value="calendly">Calendly (a pessoa confirma pelo link do horário)</option>
      </Select>
      {s.provider !== 'none' ? (
        <p className="text-xs text-muted">A IA oferece só horários livres de verdade (2 ou 3 por vez). Quando a pessoa escolhe, o fluxo segue pela saída “Marcou horário”, com {'{{compromisso_data}}'} e {'{{compromisso_hora}}'}.</p>
      ) : null}
      {s.provider === 'crm' ? (
        <>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-[13px] font-medium">Quem atende</legend>
            {members.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={s.memberIds.includes(m.id)}
                  onChange={(e) => upd({ memberIds: e.target.checked ? [...s.memberIds, m.id].slice(0, 10) : s.memberIds.filter((x) => x !== m.id) })} />
                {m.name}
              </label>
            ))}
            <p className="text-xs text-muted">Nenhum marcado: o responsável pelo contato. Com vários, cada horário vai para quem estiver livre (na ordem).</p>
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Duração (min)" type="number" min={10} max={480} value={s.duration} onChange={(e) => upd({ duration: Math.max(10, Math.min(480, Math.round(Number(e.target.value) || 45))) }, 'duration')} />
            <Field label="Próximos dias" type="number" min={1} max={30} value={s.days} onChange={(e) => upd({ days: Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 7))) }, 'days')} />
            <Field label="Das" type="time" value={s.from} onChange={(e) => upd({ from: e.target.value || '09:00' }, 'from')} />
            <Field label="Até" type="time" value={s.to} onChange={(e) => upd({ to: e.target.value || '18:00' }, 'to')} />
          </div>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-[13px] font-medium">Dias da semana</legend>
            {WEEKDAYS.map(([n, label]) => (
              <label key={n} className="flex items-center gap-1 text-[13px]">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={s.weekdays.includes(n)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...s.weekdays, n].sort() : s.weekdays.filter((x) => x !== n);
                    if (next.length) upd({ weekdays: next });
                  }} />
                {label}
              </label>
            ))}
          </fieldset>
          <Select label="Antecedência mínima" value={String(s.notice)} onChange={(e) => upd({ notice: Number(e.target.value) })}>
            <option value="60">1 hora</option><option value="120">2 horas</option><option value="240">4 horas</option><option value="1440">1 dia</option>
          </Select>
          <Field label="Título na Agenda" value={s.title} maxLength={150} onChange={(e) => upd({ title: e.target.value }, 'title')} hint="Use {{nome}} para o nome da pessoa." />
          <Field label="Local ou link da reunião (opcional)" value={s.location} maxLength={500} onChange={(e) => upd({ location: e.target.value }, 'location')} />
        </>
      ) : null}
      {s.provider === 'calendly' ? (
        <>
          {typesError ? <Alert tone="warning">{typesError} Conecte o Calendly em <Link className="underline" href="/configuracoes/integracoes">Configurações › Integrações</Link>.</Alert> : null}
          {!types && !typesError ? <Spinner /> : null}
          {types ? (
            <Select label="Tipo de evento do Calendly" value={s.eventType ?? ''} onChange={(e) => {
              const t = types.find((x) => x.uri === e.target.value);
              upd({ eventType: t?.uri ?? null, eventName: t?.name ?? null, duration: t?.duration ?? s.duration });
            }}>
              <option value="">Escolha…</option>
              {s.eventType && !types.some((t) => t.uri === s.eventType) ? <option value={s.eventType}>{s.eventName ?? 'Evento escolhido'}</option> : null}
              {types.map((t) => <option key={t.uri} value={t.uri}>{t.name}{t.duration ? ` (${t.duration} min)` : ''}</option>)}
            </Select>
          ) : null}
          <Select label="Antecedência mínima" value={String(s.notice)} onChange={(e) => upd({ notice: Number(e.target.value) })}>
            <option value="60">1 hora</option><option value="120">2 horas</option><option value="240">4 horas</option><option value="1440">1 dia</option>
          </Select>
          <p className="text-xs text-muted">O Calendly mostra os horários dos próximos 7 dias. A pessoa recebe o link do horário escolhido, com o nome e o e-mail já preenchidos, e confirma lá.</p>
        </>
      ) : null}
    </div>
  );
}

// ---- Condição e ações --------------------------------------------------------------

const RULE_LABEL: Record<FlowRule['kind'], string> = {
  has_tag: 'Tem a etiqueta', not_tag: 'Não tem a etiqueta', follows: 'Segue a conta', not_follows: 'Não segue a conta',
  var_equals: 'Resposta é igual a', var_set: 'Variável tem valor (respondeu)', var_empty: 'Variável está vazia (não respondeu)',
};

/** Variáveis do fluxo que dá para conferir na condição (as respostas guardadas ficam com o nome escolhido). */
const RULE_VARS = [
  { key: 'primeira_resposta', label: 'primeira_resposta (primeira mensagem da pessoa no fluxo)' },
  { key: 'resposta', label: 'resposta (última resposta)' },
];

function TagSelect({ value, onChange, label = 'Etiqueta' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const tags = useTags().data ?? [];
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Escolha…</option>
      {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </Select>
  );
}

function ConditionSettings({ d, upd }: { d: NodeData['condition']; upd: Upd<NodeData['condition']> }) {
  const wa = useContext(ChannelCtx) === 'whatsapp';
  const set = (i: number, r: FlowRule) => upd({ rules: d.rules.map((x, k) => (k === i ? r : x)) }, `r${i}`);
  const blank = (kind: FlowRule['kind']): FlowRule =>
    kind === 'has_tag' || kind === 'not_tag' ? { kind, tagId: '' } : kind === 'var_equals' ? { kind, key: '', value: '' } : kind === 'var_set' || kind === 'var_empty' ? { kind, key: 'primeira_resposta' } : { kind };
  return (
    <>
      <p className="text-[13px] text-muted">Divide o caminho: segue pelo “Sim” ou pelo “Não”.</p>
      <Select label="Seguir pelo Sim quando" value={d.match} onChange={(e) => upd({ match: e.target.value as 'all' | 'any' })}>
        <option value="all">Todas as regras valerem</option><option value="any">Qualquer regra valer</option>
      </Select>
      {d.rules.map((r, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-[8px] border border-line p-2.5">
          <div className="flex items-end gap-2">
            <Select className="min-w-0 flex-1" label={`Regra ${i + 1}`} value={r.kind} onChange={(e) => set(i, blank(e.target.value as FlowRule['kind']))}>
              {Object.entries(RULE_LABEL).filter(([k]) => !wa || (k !== 'follows' && k !== 'not_follows')).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
            <button type="button" aria-label={`Remover regra ${i + 1}`} onClick={() => upd({ rules: d.rules.filter((_, k) => k !== i) })}
              className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
          </div>
          {'tagId' in r ? <TagSelect value={r.tagId} onChange={(tagId) => set(i, { ...r, tagId })} /> : null}
          {'key' in r ? (
            <>
              <Field label="Variável" value={r.key} maxLength={40} list={`vars-${i}`} onChange={(e) => set(i, { ...r, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })}
                hint={r.key === 'primeira_resposta' ? 'Nativa: a primeira mensagem que a pessoa mandou depois que o fluxo começou (vazia enquanto não responde).' : 'Nome de uma resposta guardada numa pergunta, ou primeira_resposta.'} />
              <datalist id={`vars-${i}`}>{RULE_VARS.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</datalist>
            </>
          ) : null}
          {r.kind === 'var_equals' ? <Field label="Valor" value={r.value} maxLength={200} onChange={(e) => set(i, { ...r, value: e.target.value })} /> : null}
        </div>
      ))}
      {d.rules.length < 10 ? <Button variant="secondary" onClick={() => upd({ rules: [...d.rules, { kind: 'has_tag', tagId: '' }] })}><Plus size={15} aria-hidden />Adicionar regra</Button> : null}
    </>
  );
}

const OP_LABEL: Record<FlowOp['kind'], string> = {
  add_tag: 'Adicionar etiqueta', remove_tag: 'Remover etiqueta', set_name: 'Atualizar o nome do contato', set_field: 'Preencher campo do contato', create_lead: 'Criar lead',
  create_deal: 'Criar negócio', move_deal: 'Mover negócio para uma etapa', notify: 'Avisar alguém da equipe', assign: 'Passar a conversa para alguém',
  opt_out: 'Tirar das campanhas (não quer receber)',
};

function ActionSettings({ d, upd }: { d: NodeData['action']; upd: Upd<NodeData['action']> }) {
  const pipelines = (usePipelines().data ?? []).filter((p) => !p.archived);
  const members = useDirectory().data?.members ?? [];
  const fields = useFields('contact').data ?? [];
  const wa = useContext(ChannelCtx) === 'whatsapp';
  const who = wa ? '{{nome_completo}}' : '{{usuario}}';
  const set = (i: number, o: FlowOp) => upd({ ops: d.ops.map((x, k) => (k === i ? o : x)) }, `o${i}`);
  const blank = (kind: FlowOp['kind']): FlowOp => {
    switch (kind) {
      case 'add_tag': case 'remove_tag': return { kind, tagId: '' };
      case 'set_field': return { kind, key: '', value: '' };
      case 'set_name': return { kind, value: '{{resposta}}' };
      case 'create_lead': return { kind, title: `${wa ? 'WhatsApp' : 'Instagram'}: ${who}` };
      case 'create_deal': return { kind, pipelineId: pipelines[0]?.id ?? '', title: `${wa ? 'WhatsApp' : 'Instagram'}: ${who}` };
      case 'notify': return { kind, membershipId: null, text: `${who} passou pelo fluxo.`, whatsapp: true, phone: null };
      case 'assign': return { kind, membershipId: '' };
      case 'move_deal': return { kind, pipelineId: pipelines[0]?.id ?? '', stageId: pipelines[0]?.stages[0]?.id ?? '', title: `${wa ? 'WhatsApp' : 'Instagram'}: ${who}` };
      case 'opt_out': return { kind };
    }
  };
  return (
    <>
      <p className="text-[13px] text-muted">Faz coisas no CRM sem mandar mensagem.</p>
      {d.ops.map((o, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-[8px] border border-line p-2.5">
          <div className="flex items-end gap-2">
            <Select className="min-w-0 flex-1" label={`Ação ${i + 1}`} value={o.kind} onChange={(e) => set(i, blank(e.target.value as FlowOp['kind']))}>
              {Object.entries(OP_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
            <button type="button" aria-label={`Remover ação ${i + 1}`} onClick={() => upd({ ops: d.ops.filter((_, k) => k !== i) })}
              className="mb-1.5 flex size-8 items-center justify-center rounded-[6px] text-muted hover:bg-surface-2 hover:text-bad"><Trash2 size={15} aria-hidden /></button>
          </div>
          {o.kind === 'add_tag' || o.kind === 'remove_tag' ? <TagSelect value={o.tagId} onChange={(tagId) => set(i, { ...o, tagId })} /> : null}
          {o.kind === 'set_field' ? (
            <>
              <Select label="Campo" value={o.key} onChange={(e) => set(i, { ...o, key: e.target.value })}>
                <option value="">Escolha…</option>
                {fields.map((f) => <option key={f.id} value={f.key}>{f.label}</option>)}
              </Select>
              <Field label="Valor" value={o.value} maxLength={500} onChange={(e) => set(i, { ...o, value: e.target.value })} hint="Pode usar {{variáveis}}." />
            </>
          ) : null}
          {o.kind === 'set_name' ? (
            <Field label="Novo nome" value={o.value} maxLength={200} onChange={(e) => set(i, { ...o, value: e.target.value })}
              hint="Ex.: {{resposta}} logo depois da pergunta “Qual o seu nome?”. Se não parecer um nome, o cadastro fica como estava." />
          ) : null}
          {o.kind === 'create_lead' ? <Field label="Título do lead" value={o.title} maxLength={200} onChange={(e) => set(i, { ...o, title: e.target.value })} /> : null}
          {o.kind === 'create_deal' ? (
            <>
              <Select label="Funil" value={o.pipelineId} onChange={(e) => set(i, { ...o, pipelineId: e.target.value })}>
                <option value="">Escolha…</option>
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Field label="Título do negócio" value={o.title} maxLength={200} onChange={(e) => set(i, { ...o, title: e.target.value })} />
            </>
          ) : null}
          {o.kind === 'notify' ? (
            <>
              <Select label="Quem" value={o.phone != null ? '__phone__' : o.membershipId ?? ''}
                onChange={(e) => set(i, e.target.value === '__phone__' ? { ...o, membershipId: null, phone: o.phone ?? '' } : { ...o, membershipId: e.target.value || null, phone: null })}>
                <option value="">Responsável pelo contato</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                <option value="__phone__">Outro número (não é usuário do CRM)</option>
              </Select>
              {o.phone != null ? (
                <Field label="WhatsApp de quem recebe" inputMode="tel" value={o.phone} maxLength={30} placeholder="(19) 99999-0000"
                  onChange={(e) => set(i, { ...o, phone: e.target.value })}
                  hint="Com DDD. De outro país, comece com + e o código do país. O aviso sai pelo número deste fluxo." />
              ) : (
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={o.whatsapp !== false} onChange={(e) => set(i, { ...o, whatsapp: e.target.checked })} />
                  <span>Também mandar no WhatsApp<span className="block text-xs text-muted">Vai para o “WhatsApp para avisos” da pessoa em Configurações › Usuários. Sem ele, o aviso fica só no sininho do CRM.</span></span>
                </label>
              )}
              <Field label="Aviso" value={o.text} maxLength={300} onChange={(e) => set(i, { ...o, text: e.target.value })} />
            </>
          ) : null}
          {o.kind === 'move_deal' ? (
            <>
              <Select label="Funil" value={o.pipelineId} onChange={(e) => set(i, { ...o, pipelineId: e.target.value, stageId: pipelines.find((p) => p.id === e.target.value)?.stages[0]?.id ?? '' })}>
                <option value="">Escolha…</option>
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Select label="Etapa" value={o.stageId} onChange={(e) => set(i, { ...o, stageId: e.target.value })}>
                <option value="">Escolha…</option>
                {(pipelines.find((p) => p.id === o.pipelineId)?.stages ?? []).map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
              </Select>
              <p className="text-xs text-muted">Move o negócio aberto do contato neste funil. Se não houver, cria um com o título abaixo.</p>
              <Field label="Título (se criar)" value={o.title} maxLength={200} onChange={(e) => set(i, { ...o, title: e.target.value })} />
            </>
          ) : null}
          {o.kind === 'opt_out' ? <p className="text-xs text-muted">O contato sai das campanhas e das mensagens automáticas do WhatsApp. Coloque a mensagem de confirmação antes desta ação.</p> : null}
          {o.kind === 'assign' ? (
            <Select label="Para" value={o.membershipId} onChange={(e) => set(i, { ...o, membershipId: e.target.value })}>
              <option value="">Escolha…</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          ) : null}
        </div>
      ))}
      {d.ops.length < 10 ? <Button variant="secondary" onClick={() => upd({ ops: [...d.ops, { kind: 'add_tag', tagId: '' }] })}><Plus size={15} aria-hidden />Adicionar ação</Button> : null}
    </>
  );
}

/** Paleta de passos para adicionar. */
export const PALETTE: { type: Exclude<NodeType, 'trigger'>; title: string; desc: string; commentOnly?: boolean; only?: FlowChannel; notQr?: boolean }[] = [
  { type: 'comment_reply', title: 'Responder no comentário', desc: 'Resposta pública, sorteia até 3', commentOnly: true, only: 'instagram' },
  { type: 'private_reply', title: 'Responder no privado', desc: 'Abre o direct de quem comentou', commentOnly: true, only: 'instagram' },
  { type: 'template', title: 'Modelo aprovado', desc: 'Chega mesmo fora das 24 h, com botões', only: 'whatsapp', notQr: true },
  { type: 'text', title: 'Texto', desc: 'Mensagem com até 3 botões' },
  { type: 'media', title: 'Imagem, vídeo, áudio ou PDF', desc: 'Da biblioteca de mídia' },
  { type: 'wait', title: 'Esperar', desc: 'Minutos, horas ou dias' },
  { type: 'question', title: 'Pergunta', desc: 'Guarda a resposta (e-mail, telefone…)' },
  { type: 'ai_chat', title: 'Conversa com IA', desc: 'A IA conversa até o objetivo (OpenAI ou Claude)' },
  { type: 'condition', title: 'Condição', desc: 'Sim ou não: etiqueta, seguidor…' },
  { type: 'random', title: 'Sorteio (teste A/B)', desc: 'Divide as pessoas entre caminhos' },
  { type: 'action', title: 'Ações no CRM', desc: 'Etiqueta, lead, negócio, aviso' },
];

export function Palette({ commentFlow, onAdd, from, channel = 'instagram' }: { commentFlow: boolean; onAdd: (t: Exclude<NodeType, 'trigger'>) => void; from: string | null; channel?: FlowChannel }) {
  const qr = useContext(QrCtx);
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h3 className="text-sm font-semibold">{from ? 'Adicione o próximo passo' : 'Adicionar passo'}</h3>
        <p className="text-xs text-muted">{from ? 'Entra ligado ao bloco escolhido.' : 'Escolha um bloco na tela para já ligar o passo novo a ele.'}</p>
      </div>
      <ul className="grid grid-cols-1 gap-1.5">
        {PALETTE.filter((p) => (commentFlow || !p.commentOnly) && (!p.only || p.only === channel) && !(qr && p.notQr)).map((p) => (
          <li key={p.type}>
            <button type="button" onClick={() => onAdd(p.type)} className="flex w-full items-center gap-2.5 rounded-[8px] border border-line bg-surface px-2.5 py-2 text-left hover:border-primary hover:bg-accent-soft">
              <NodeIcon type={p.type} size={28} />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">{p.title}</span>
                <span className="block truncate text-xs text-muted">{qr && p.type === 'text' ? 'Mensagem com até 10 opções e links' : p.type === 'action' ? 'Etiqueta, negócio, aviso, tirar das campanhas' : p.desc}</span>
              </span>
              <Plus size={15} aria-hidden className="ml-auto shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

