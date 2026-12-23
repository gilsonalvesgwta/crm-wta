'use client';
import { useState } from 'react';
import { Eye } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Loading } from '@/components/ui/states';
import { useSession } from './session';

async function setViewAs(roleId: string | null) {
  await api('POST', '/api/v1/auth/view-as', { roleId });
  // Recarrega para todas as telas abrirem com o novo acesso.
  window.location.reload();
}

/** Faixa no topo enquanto o administrador vê o sistema com outro perfil. */
export function ViewAsBanner() {
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  if (!me.viewAs) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-accent px-4 py-2 text-center text-sm font-medium text-white">
      <Eye size={16} aria-hidden />
      <span>Você está vendo como <b>{me.viewAs.roleName}</b>. Só para olhar: nada é salvo.</span>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); void setViewAs(null).catch(() => setBusy(false)); }}
        className="rounded-[6px] bg-white/20 px-3 py-1 font-semibold hover:bg-white/30">
        {busy ? 'Voltando…' : 'Voltar ao meu acesso'}
      </button>
    </div>
  );
}

type Role = { id: string; name: string; members: number; grants: Record<string, string> | null };

/** Escolher o perfil para ver o sistema como ele. */
export function ViewAsDialog({ onClose }: { onClose: () => void }) {
  const roles = useLoad(() => api<{ items: Role[] }>('GET', '/api/v1/roles'));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function pick(id: string) {
    setBusy(id); setErr(null);
    try { await setViewAs(id); } catch (e) { setErr(e instanceof ApiError ? e.title : 'Não foi possível trocar.'); setBusy(null); }
  }
  return (
    <Dialog open title="Ver o sistema como outro perfil" onClose={onClose} width={480}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">Você vê exatamente o menu, as telas e os dados que esse perfil vê. É só para olhar: nada é salvo. Para voltar, use a faixa no topo.</p>
        {err ? <Alert tone="error">{err}</Alert> : null}
        {!roles.data ? <Loading /> : (
          <ul className="flex flex-col gap-2">
            {roles.data.items.map((r) => (
              <li key={r.id}>
                <button type="button" disabled={!!busy} onClick={() => void pick(r.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-[8px] border border-line px-4 py-3 text-left hover:bg-surface-2">
                  <span>
                    <span className="block font-medium">{r.name}</span>
                    <span className="text-[13px] text-muted">{Object.keys(r.grants ?? {}).length} permissões · {r.members} {r.members === 1 ? 'pessoa' : 'pessoas'}</span>
                  </span>
                  <span className="text-sm font-semibold text-accent">{busy === r.id ? 'Abrindo…' : 'Ver como'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="ghost" className="self-end" onClick={onClose}>Cancelar</Button>
      </div>
    </Dialog>
  );
}
