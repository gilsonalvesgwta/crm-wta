// Importação de contatos: como uma linha da planilha acha o contato que já
// existe e o que muda nele. Regras puras (sem banco), as mesmas na prévia e
// na importação de verdade.
import { nameProblem } from './names.js';

export type ImportMode = 'create' | 'upsert' | 'update';
export type UpdatePolicy = 'overwrite' | 'fill';

/** Contatos achados por cada critério (ids sem repetição). */
export type MatchInput = {
  /** Contato com o ID interno da planilha (se a coluna ID veio e existe). */
  byId: string | null;
  byEmail: string[];
  byPhone: string[];
  /** Pelo nome completo, só entre contatos sem e-mail e sem telefone (null: critério desligado). */
  byName: string[] | null;
};

export type Match =
  | { kind: 'match'; id: string; via: 'id' | 'email' | 'phone' | 'name' }
  | { kind: 'none' }
  | { kind: 'ambiguous'; candidates: string[]; reason: string };

const uniq = (xs: string[]) => [...new Set(xs)];

/**
 * Ordem: ID interno, e-mail, telefone e (se ligado) nome completo. Mais de um
 * contato possível, ou o e-mail de um e o telefone de outro, vai para revisão:
 * nunca atualiza sozinho na dúvida.
 */
export function decideMatch(m: MatchInput): Match {
  if (m.byId) return { kind: 'match', id: m.byId, via: 'id' };
  const emails = uniq(m.byEmail);
  const phones = uniq(m.byPhone);
  if (emails.length > 1) return { kind: 'ambiguous', candidates: uniq([...emails, ...phones]), reason: 'Os e-mails da linha são de contatos diferentes.' };
  if (emails.length === 1) {
    const other = phones.filter((p) => p !== emails[0]);
    if (other.length) return { kind: 'ambiguous', candidates: uniq([emails[0]!, ...other]), reason: 'O e-mail é de um contato e o telefone é de outro.' };
    return { kind: 'match', id: emails[0]!, via: 'email' };
  }
  if (phones.length > 1) return { kind: 'ambiguous', candidates: phones, reason: 'O telefone está em mais de um contato.' };
  if (phones.length === 1) return { kind: 'match', id: phones[0]!, via: 'phone' };
  if (m.byName) {
    const names = uniq(m.byName);
    if (names.length > 1) return { kind: 'ambiguous', candidates: names, reason: 'Há mais de um contato com este nome (sem e-mail e sem telefone).' };
    if (names.length === 1) return { kind: 'match', id: names[0]!, via: 'name' };
  }
  return { kind: 'none' };
}

/** O que fazer com a linha, pelo modo da importação. */
export function planRow(mode: ImportMode, match: Match): 'create' | 'update' | 'skip' | 'review' {
  if (match.kind === 'match') return mode === 'create' ? 'skip' : 'update';
  if (match.kind === 'ambiguous') return mode === 'create' ? 'skip' : 'review';
  return mode === 'update' ? 'skip' : 'create';
}

/** Nome completo comparável: minúsculas, sem acento e sem espaço repetido (precisa de nome e sobrenome). */
export function nameKey(full: string | null | undefined): string | null {
  const s = (full ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.split(' ').length >= 2 ? s : null;
}

/** Campos simples do contato que a importação pode mudar (chave → valor). */
export type Flat = Record<string, unknown>;

const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
/** Forma comparável de um valor (texto, número, lista). */
const canon = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/**
 * Campos que mudam: só valores válidos da planilha; vazio nunca apaga.
 * "overwrite" troca o que estiver diferente; "fill" só completa o que está em
 * branco. Nome que não parece nome ("sem nome", frase) não troca um nome bom,
 * e um nome bom sempre troca um cadastro "sem nome". Aniversário muda junto
 * (dia, mês e ano).
 */
export function diffContact(cur: Flat, incoming: Flat, policy: UpdatePolicy): { before: Flat; after: Flat; fields: string[] } {
  const before: Flat = {};
  const after: Flat = {};
  const fields: string[] = [];
  const put = (k: string) => {
    if (empty(incoming[k]) || canon(incoming[k]) === canon(cur[k])) return;
    before[k] = cur[k] ?? null;
    after[k] = incoming[k]!;
    fields.push(k);
  };
  const keys = Object.keys(incoming).filter((k) => !empty(incoming[k]));
  // Nome e sobrenome.
  const curFull = [cur.first_name, cur.last_name].filter(Boolean).join(' ');
  const newFull = [incoming.first_name ?? cur.first_name, incoming.last_name ?? cur.last_name].filter(Boolean).join(' ');
  const curBad = !!nameProblem(curFull);
  const newBad = !!nameProblem(newFull);
  const nameKeys = ['first_name', 'last_name'];
  if (keys.some((k) => nameKeys.includes(k)) && !newBad && (curBad || policy === 'overwrite' || empty(cur.first_name))) {
    for (const k of nameKeys) put(k);
  } else if (keys.includes('last_name') && !newBad && empty(cur.last_name) && !curBad) {
    put('last_name');
  }
  // Aniversário (os três juntos).
  if (!empty(incoming.birth_day) && (policy === 'overwrite' || empty(cur.birth_day))) {
    // Planilha sem o ano não apaga o ano de uma data igual.
    if (empty(incoming.birth_year) && canon(incoming.birth_day) === canon(cur.birth_day) && canon(incoming.birth_month) === canon(cur.birth_month)) {
      incoming = { ...incoming, birth_year: cur.birth_year ?? null };
    }
    const same = ['birth_day', 'birth_month', 'birth_year'].every((k) => canon(incoming[k]) === canon(cur[k]));
    if (!same) {
      for (const k of ['birth_day', 'birth_month', 'birth_year']) {
        before[k] = cur[k] ?? null;
        after[k] = incoming[k] ?? null;
        fields.push(k);
      }
    }
  }
  for (const k of keys) {
    if (nameKeys.includes(k) || k.startsWith('birth_')) continue;
    if (policy === 'fill' && !empty(cur[k])) continue;
    put(k);
  }
  return { before, after, fields };
}

/** Valor atual igual ao que a importação gravou? (para saber se mudou depois). */
export function sameValue(a: unknown, b: unknown): boolean {
  return canon(a) === canon(b);
}
