import type { Q } from '../infra/db.js';
import { REAL_ESTATE_FIELDS } from './realestate.service.js';
import { SCHOOL_FIELDS } from './school.service.js';

/** Campos que cada nicho cria no negócio. */
export const NICHE_FIELDS: Record<string, string[]> = {
  imobiliaria: REAL_ESTATE_FIELDS.map((f) => f.key),
  escola: SCHOOL_FIELDS.map((f) => f.key),
};

/**
 * Deixa à vista só os campos do nicho escolhido: os campos criados por outro
 * nicho são arquivados (os valores ficam guardados nos negócios) e os do nicho
 * atual voltam, se estavam arquivados. Campos criados pela empresa não mudam.
 */
export async function syncNicheFields(q: Q, niche: string): Promise<{ archived: number; restored: number }> {
  const own = NICHE_FIELDS[niche] ?? [];
  const others = [...new Set(Object.entries(NICHE_FIELDS).filter(([n]) => n !== niche).flatMap(([, keys]) => keys))].filter((k) => !own.includes(k));
  const a = others.length
    ? await q.query("update custom_field_definitions set archived_at = now() where entity = 'deal' and key = any($1::text[]) and archived_at is null", [others])
    : { rowCount: 0 };
  const r = own.length
    ? await q.query("update custom_field_definitions set archived_at = null where entity = 'deal' and key = any($1::text[]) and archived_at is not null", [own])
    : { rowCount: 0 };
  return { archived: a.rowCount ?? 0, restored: r.rowCount ?? 0 };
}
