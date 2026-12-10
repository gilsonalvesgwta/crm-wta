'use client';
import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function CopyLink({ text, label = 'Copiar link' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      <Copy size={16} aria-hidden />{done ? 'Copiado' : label}
    </Button>
  );
}

export function FormStatus({ status, closed }: { status: string; closed?: boolean }) {
  if (status !== 'published') return <Badge>Rascunho</Badge>;
  if (closed) return <Badge tone="warn">Pausado</Badge>;
  return <Badge tone="ok">No ar</Badge>;
}

export const linkButton = 'inline-flex h-10 items-center gap-2 rounded-[6px] border border-line bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-2';
export const linkPrimary = 'inline-flex h-10 items-center gap-2 rounded-[6px] bg-primary px-3.5 text-sm font-semibold text-primary-fg hover:brightness-95';
