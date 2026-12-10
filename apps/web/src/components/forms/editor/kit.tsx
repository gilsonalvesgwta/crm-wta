'use client';
// Peças do editor de formulários: campos ligados direto ao objeto da configuração
// (mesmo jeito do painel do WTA Forms: altera o objeto e avisa o editor).
import { useId, useRef, useState, type ReactNode } from 'react';
import { Upload, X } from 'lucide-react';
import { ApiError, apiUpload } from '@/lib/api';
import * as EngineModule from '@/lib/forms-engine/engine';
import * as BRModule from '@/lib/forms-engine/br';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Motor do WTA Forms (o mesmo da página pública), sem checagem de tipos. */
export const E: any = EngineModule;
export const BR: any = BRModule;

export type Ctx = { cfg: any; changed: (opts?: { focus?: string }) => void; preview: (focus: string) => void; formId: string };

export const uid = (p: string) => p + Math.random().toString(36).slice(2, 9);
export const slugKey = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const qTitle = (cfg: any, q: any) => `${cfg.questions.indexOf(q) + 1}. ${String(q.title || 'Sem título').replace(/\*\*/g, '').slice(0, 70)}`;

const inputCls = 'h-10 w-full rounded-[6px] border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-primary';

export function Label({ htmlFor, children, hint }: { htmlFor?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink">{children}</label>
      {hint ? <span className="text-[12px] text-muted">{hint}</span> : null}
    </div>
  );
}

/** Campo de texto ligado a obj[key]. */
export function TextIn({ obj, k, label, hint, placeholder, ctx, type = 'text', mono, onChange, className = '' }: {
  obj: any; k: string; label: string; hint?: ReactNode; placeholder?: string; ctx: Ctx; type?: 'text' | 'number' | 'url' | 'password';
  mono?: boolean; onChange?: (v: any) => void; className?: string;
}) {
  const id = useId();
  const v = obj[k];
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <Label htmlFor={id} hint={hint}>{label}</Label>
      <input id={id} type={type} className={`${inputCls} ${mono ? 'font-mono text-[13px]' : ''}`} placeholder={placeholder}
        value={v === undefined || v === null ? '' : String(v)}
        onChange={(e) => {
          const raw = e.target.value;
          obj[k] = type === 'number' ? (raw === '' ? '' : Number(raw)) : raw;
          onChange?.(obj[k]);
          ctx.changed();
        }} />
    </div>
  );
}

export function AreaIn({ obj, k, label, hint, placeholder, ctx, rows = 3, onChange, big }: {
  obj: any; k: string; label: string; hint?: ReactNode; placeholder?: string; ctx: Ctx; rows?: number; onChange?: (v: string) => void; big?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} hint={hint}>{label}</Label>
      <textarea id={id} rows={rows} placeholder={placeholder}
        className={`w-full rounded-[6px] border border-line bg-surface px-3 py-2 text-ink outline-none focus:border-primary ${big ? 'text-[15px] font-semibold' : 'text-sm'}`}
        value={obj[k] ?? ''} onChange={(e) => { obj[k] = e.target.value; onChange?.(e.target.value); ctx.changed(); }} />
    </div>
  );
}

export function SelectIn({ obj, k, label, options, ctx, hint, onChange, number }: {
  obj: any; k: string; label: string; options: [string | number, string][]; ctx: Ctx; hint?: ReactNode; onChange?: (v: any) => void; number?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} hint={hint}>{label}</Label>
      <select id={id} className={inputCls} value={obj[k] ?? ''} onChange={(e) => { obj[k] = number ? Number(e.target.value) : e.target.value; onChange?.(obj[k]); ctx.changed(); }}>
        {options.map(([v, l]) => <option key={String(v)} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

export function Toggle({ obj, k, label, hint, ctx, onChange }: { obj: any; k: string; label: string; hint?: ReactNode; ctx: Ctx; onChange?: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" className="mt-1 size-4 accent-[var(--color-primary,#FF6600)]" checked={!!obj[k]}
        onChange={(e) => { obj[k] = e.target.checked; onChange?.(e.target.checked); ctx.changed(); }} />
      <label htmlFor={id} className="flex flex-col text-sm">
        <span className="font-medium text-ink">{label}</span>
        {hint ? <span className="text-[12px] text-muted">{hint}</span> : null}
      </label>
    </div>
  );
}

/** Escolha entre poucas opções (botões lado a lado). */
export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink" id={`seg-${label}`}>{label}</span>
      <div role="radiogroup" aria-labelledby={`seg-${label}`} className="inline-flex flex-wrap gap-1 self-start rounded-[8px] border border-line bg-surface-2 p-1">
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
            className={`h-8 rounded-[6px] px-3 text-[13px] font-medium ${value === v ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export function ColorIn({ obj, k, label, ctx }: { obj: any; k: string; label: string; ctx: Ctx }) {
  const id = useId();
  const v = /^#[0-9a-f]{6}$/i.test(obj[k] ?? '') ? obj[k] : '#000000';
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input id={id} type="color" value={v} onChange={(e) => { obj[k] = e.target.value; ctx.changed(); }} className="h-10 w-12 cursor-pointer rounded-[6px] border border-line bg-surface p-1" />
        <input aria-label={`${label} (código)`} className={`${inputCls} font-mono text-[13px]`} value={obj[k] ?? ''} onChange={(e) => { obj[k] = e.target.value; ctx.changed(); }} />
      </div>
    </div>
  );
}

export function RangeIn({ obj, k, label, min, max, step, fmt, ctx }: { obj: any; k: string; label: string; min: number; max: number; step: number; fmt: (v: number) => string; ctx: Ctx }) {
  const id = useId();
  const v = Number(obj[k] ?? min);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}: <span className="font-normal text-muted">{fmt(v)}</span></Label>
      <input id={id} type="range" min={min} max={max} step={step} value={v} onChange={(e) => { obj[k] = Number(e.target.value); ctx.changed(); }} className="w-full accent-[var(--color-primary,#FF6600)]" />
    </div>
  );
}

/** Imagem ou vídeo enviado para o CRM (endereço público para a página do formulário). */
export function UploadIn({ obj, k, label, hint, ctx, accept = 'image/png,image/jpeg,image/webp,image/gif' }: {
  obj: any; k: string; label: string; hint?: ReactNode; ctx: Ctx; accept?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const id = useId();
  const v: string = obj[k] ?? '';
  const isVideo = /video/.test(accept);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} hint={hint}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        {v && !isVideo ? <img src={v} alt="" className="h-12 w-12 rounded-[6px] border border-line object-cover" /> : null}
        <input id={id} className={`${inputCls} min-w-0 flex-1 font-mono text-[12px]`} placeholder="https://… ou envie um arquivo" value={v}
          onChange={(e) => { obj[k] = e.target.value; ctx.changed(); }} />
        <input ref={ref} type="file" accept={accept} className="sr-only" aria-label={`Enviar arquivo: ${label}`}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            setErr(null);
            try {
              const r = await apiUpload<{ url: string }>(`/api/v1/forms/${ctx.formId}/uploads`, file);
              obj[k] = r.url;
              ctx.changed();
            } catch (x) { setErr(x instanceof ApiError ? (x.errors[0]?.message ?? x.title) : 'Não foi possível enviar.'); } finally {
              setBusy(false);
              if (ref.current) ref.current.value = '';
            }
          }} />
        <button type="button" disabled={busy} onClick={() => ref.current?.click()}
          className="inline-flex h-10 items-center gap-1.5 rounded-[6px] border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2 disabled:opacity-60">
          <Upload size={15} aria-hidden />{busy ? 'Enviando…' : 'Enviar'}
        </button>
        {v ? (
          <button type="button" aria-label={`Remover ${label}`} onClick={() => { obj[k] = ''; ctx.changed(); }}
            className="inline-flex size-10 items-center justify-center rounded-[6px] border border-line bg-surface text-muted hover:bg-surface-2"><X size={15} aria-hidden /></button>
        ) : null}
      </div>
      {err ? <span role="alert" className="text-[12px] text-bad">{err}</span> : null}
    </div>
  );
}

export function Box({ title, children, aside, icon }: { title?: ReactNode; children: ReactNode; aside?: ReactNode; icon?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4">
      {title ? <div className="flex items-center gap-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold">{icon}{title}</h3><div className="flex-1" />{aside}</div> : null}
      {children}
    </section>
  );
}

export function SmallButton({ children, onClick, tone = 'default', label }: { children: ReactNode; onClick: () => void; tone?: 'default' | 'danger' | 'ghost'; label?: string }) {
  const t = tone === 'danger' ? 'text-bad hover:bg-bad-soft border-line' : tone === 'ghost' ? 'border-transparent text-muted hover:bg-surface-2' : 'border-line hover:bg-surface-2';
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] border bg-surface px-2.5 text-[13px] font-medium ${t}`}>{children}</button>
  );
}
