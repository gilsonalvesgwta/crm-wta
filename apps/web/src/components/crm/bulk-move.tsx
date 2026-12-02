'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '@/lib/api';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';

type StageOpt = { id: string; name: string; kind: string };
type Skipped = { id: string; title: string; reason: string };

/**
 * Mover todos os negócios em andamento de uma etapa para outra do mesmo funil.
 * Mostra quantos vão mudar antes de confirmar. Por padrão não dispara as
 * automações de "mudou de etapa", para não mandar mensagens a muita gente.
 */
export function BulkMoveDialog({ from, stages, ownerId, onClose, onDone }: {
  from: StageOpt; stages: StageOpt[]; ownerId: string;
  onClose: () => void; onDone: (moved: number, skipped: Skipped[]) => void;
}) {
  const options = stages.filter((s) => s.kind === 'open' && s.id !== from.id);
  const [to, setTo] = useState('');
  const [automations, setAutomations] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const body = (dryRun: boolean) => ({ fromStageId: from.id, toStageId: to, ownerId: ownerId || null, runAutomations: automations, dryRun });

  useEffect(() => {
    if (!to) { setCount(null); return; }
    let live = true;
    setCount(null);
    setErr(null);
    api<{ count: number }>('POST', '/api/v1/deals/bulk-move', body(true))
      .then((r) => { if (live) setCount(r.count); })
      .catch((e) => { if (live) setErr(e instanceof ApiError ? (e.errors[0]?.message ?? e.title) : 'Não foi possível contar os negócios.'); });
    return () => { live = false; };
  }, [to]); // eslint-disable-line react-hooks/exhaustive-deps

  async function go(e: FormEvent) {
    e.preventDefault();
    if (!to || !count) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ moved: number; skipped: Skipped[] }>('POST', '/api/v1/deals/bulk-move', body(false));
      onDone(r.moved, r.skipped);
    } catch (e2) {
      setErr(e2 instanceof ApiError ? (e2.errors[0]?.message ?? e2.title) : 'Não foi possível mover os negócios.');
    } finally {
      setBusy(false);
    }
  }

  const toName = options.find((s) => s.id === to)?.name ?? '';
  return (
    <Dialog open onClose={onClose} title={`Mover todos de “${from.name}”`}
      description="Passa todos os negócios em andamento desta etapa para outra etapa do mesmo funil. O histórico de cada negócio registra a mudança.">
      <form onSubmit={go} className="flex flex-col gap-4">
        {err ? <Alert tone="error">{err}</Alert> : null}
        <Select label="Para a etapa" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Escolha a etapa</option>
          {options.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={automations} onChange={(e) => setAutomations(e.target.checked)} />
          <span>Disparar as automações de “mudou de etapa”
            <span className="block text-[12px] text-muted">Desmarcado (recomendado): os negócios só mudam de etapa. Marcado: as automações dessa etapa rodam para cada negócio e podem mandar mensagens a todos de uma vez.</span>
          </span>
        </label>
        {to ? (
          <p role="status" className="rounded-[8px] bg-surface-2 px-3 py-2.5 text-sm">
            {count === null ? 'Contando…'
              : count === 0 ? 'Nenhum negócio em andamento nesta etapa.'
              : <><strong>{count}</strong> {count === 1 ? 'negócio vai' : 'negócios vão'} para <strong>{toName}</strong>{ownerId ? ' (só do responsável filtrado)' : ''}.</>}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={!to || !count}>{count ? `Mover ${count}` : 'Mover'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
