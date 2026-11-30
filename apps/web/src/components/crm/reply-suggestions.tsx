'use client';
// Na conversa: quando a pessoa responde com o nome, o e-mail ou a data de
// nascimento (depois de a equipe perguntar), aparece o botão para atualizar o
// cadastro com um clique.
import { useState } from 'react';
import { Check, UserPen } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import type { Contact } from '@/lib/crm';

export type Suggestion = { kind: 'name' | 'email' | 'birthday'; label: string; value: string; birthday?: { day: number; month: number; year: number | null } };

const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}/;
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const PLACEHOLDER = /^(sim|nao|não|ok|oi|ola|olá|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|tudo bem|blz|beleza|quero|pode ser|claro|isso|certo|cliente|teste|sem nome)$/i;

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const pad = (n: number) => String(n).padStart(2, '0');

/** "15/03/1990", "15-03", "15 de março de 1990" → data (ou null). */
export function findBirthday(text: string): Suggestion['birthday'] | null {
  let day: number; let month: number; let year: number | null = null;
  const num = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?\b/.exec(text);
  const ext = /\b(\d{1,2})\s+de\s+([a-zç]+)(?:\s+de\s+(\d{4}))?/i.exec(strip(text));
  if (num) {
    day = Number(num[1]); month = Number(num[2]);
    if (num[3]) year = num[3].length === 2 ? (Number(num[3]) > new Date().getFullYear() % 100 ? 1900 : 2000) + Number(num[3]) : Number(num[3]);
  } else if (ext && MONTHS.includes(ext[2]!)) {
    day = Number(ext[1]); month = MONTHS.indexOf(ext[2]!) + 1; year = ext[3] ? Number(ext[3]) : null;
  } else return null;
  const d = new Date(year ?? 2000, month - 1, day);
  if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  if (year !== null && (year < 1900 || year > new Date().getFullYear())) return null;
  return { day, month, year };
}

/** Texto que parece um nome de pessoa ("Meu nome é Ana Souza" → "Ana Souza"). */
export function findName(text: string): string | null {
  let s = text.replace(/[\p{Extended_Pictographic}‍️]/gu, '').replace(/\s+/g, ' ').trim()
    .replace(/^(meu nome (e|é)|me chamo|sou (o|a)|aqui (e|é) (o|a)|pode me chamar de|(e|é))\s+/i, '').replace(/[.!,]+$/, '').trim();
  if (!s || s.length > 60 || PLACEHOLDER.test(s)) return null;
  const words = s.split(' ');
  if (words.length > 5 || !words.every((w) => /^[\p{L}'-]+$/u.test(w))) return null;
  if (s === s.toLowerCase() || s === s.toUpperCase()) {
    s = s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E)\b/g, (w) => w.toLowerCase());
  }
  return s;
}

/**
 * Sugestões para uma mensagem recebida, olhando a última mensagem da equipe
 * antes dela (o que foi perguntado). E-mail vale sempre; nome e data, só
 * depois de perguntar.
 */
export function suggestionsFor(text: string, askedBefore: string | null, c: Contact | null): Suggestion[] {
  if (!c || !text) return [];
  const out: Suggestion[] = [];
  const asked = strip(askedBefore ?? '');
  const email = EMAIL.exec(text)?.[0]?.toLowerCase();
  if (email && !c.emails.some((e) => e.email.toLowerCase() === email)) out.push({ kind: 'email', value: email, label: `Salvar o e-mail ${email}` });
  if (/nasc|anivers|data de nasc/.test(asked) || /nasci|anivers/.test(strip(text))) {
    const b = findBirthday(text);
    if (b && !(c.birthday && c.birthday.day === b.day && c.birthday.month === b.month && (b.year === null || c.birthday.year === b.year))) {
      out.push({ kind: 'birthday', value: `${pad(b.day)}/${pad(b.month)}${b.year ? `/${b.year}` : ''}`, birthday: b, label: `Salvar aniversário ${pad(b.day)}/${pad(b.month)}${b.year ? `/${b.year}` : ''}` });
    }
  }
  if (/\bnome\b|como (voce|vc) se chama|com quem (eu )?falo/.test(asked) && !email) {
    const n = findName(text);
    if (n && strip(n) !== strip(c.name)) out.push({ kind: 'name', value: n, label: `Atualizar o nome para ${n}` });
  }
  return out;
}

/** Botões de "atualizar o cadastro" embaixo da mensagem. */
export function ReplySuggestions({ items, contact, onSaved }: { items: Suggestion[]; contact: Contact; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  async function save(s: Suggestion) {
    setBusy(s.value);
    setErr(null);
    try {
      if (s.kind === 'name') {
        const [first, ...rest] = s.value.split(' ');
        await api('PATCH', `/api/v1/contacts/${contact.id}`, { firstName: first, lastName: rest.join(' ') || null });
      } else if (s.kind === 'email') {
        await api('PATCH', `/api/v1/contacts/${contact.id}`, {
          emails: [...contact.emails.map((e) => ({ email: e.email, label: e.label, isPrimary: e.isPrimary })), { email: s.value, isPrimary: contact.emails.length === 0 }],
        });
      } else {
        await api('PATCH', `/api/v1/contacts/${contact.id}`, { birthday: s.birthday });
      }
      setDone((d) => [...d, s.value]);
      await onSaved();
    } catch (e) {
      setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível salvar.');
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1.5">
        {items.map((s) => done.includes(s.value) ? (
          <span key={s.value} className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-[12px] font-medium text-ok"><Check size={13} aria-hidden />Cadastro atualizado</span>
        ) : (
          <button key={s.value} type="button" disabled={!!busy} onClick={() => void save(s)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line-strong bg-surface px-2.5 py-1 text-[12px] font-medium text-accent hover:bg-surface-2 disabled:opacity-60">
            <UserPen size={13} aria-hidden />{busy === s.value ? 'Salvando…' : s.label}
          </button>
        ))}
      </div>
      {err ? <p className="text-[12px] text-bad">{err}</p> : null}
    </div>
  );
}
