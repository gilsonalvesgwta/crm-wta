'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from '@/components/shell/session';
import { ApiError } from '@/lib/api';
import { LoadError } from '@/components/ui/states';

type Tab = { href: string; label: string; perm: string; module?: string };
/** Configurações agrupadas pelo assunto; os endereços continuam os mesmos. */
const groups: { label: string; tabs: Tab[] }[] = [
  { label: 'Sua empresa', tabs: [
    { href: '/configuracoes/empresa', label: 'Empresa e plano', perm: 'settings:admin' },
    { href: '/configuracoes/identidade-visual', label: 'Identidade visual', perm: 'settings:admin' },
    { href: '/configuracoes/dominio', label: 'Domínio próprio', perm: 'settings:admin' },
  ] },
  { label: 'Equipe e acessos', tabs: [
    { href: '/configuracoes/usuarios', label: 'Usuários', perm: 'users:admin' },
    { href: '/configuracoes/equipes', label: 'Equipes', perm: 'users:admin' },
    { href: '/configuracoes/perfis', label: 'Perfis e permissões', perm: 'users:admin' },
    { href: '/configuracoes/distribuicao', label: 'Distribuição de leads', perm: 'deals:assign', module: 'distribuicao' },
  ] },
  { label: 'Vendas', tabs: [
    { href: '/configuracoes/funis', label: 'Funis', perm: 'pipelines:admin' },
    { href: '/configuracoes/campos', label: 'Campos', perm: 'pipelines:admin' },
    { href: '/configuracoes/motivos', label: 'Motivos de ganho e perda', perm: 'pipelines:admin' },
    { href: '/configuracoes/produtos', label: 'Produtos', perm: 'products:admin' },
    { href: '/configuracoes/etiquetas', label: 'Etiquetas', perm: 'contacts:delete' },
  ] },
  { label: 'Canais e integrações', tabs: [
    { href: '/configuracoes/canais', label: 'Canais: WhatsApp, Meta, e-mail e voz', perm: 'channels:admin' },
    { href: '/configuracoes/formularios', label: 'Formulários do site', perm: 'integrations:admin', module: 'formularios_site' },
    { href: '/configuracoes/integracoes', label: 'Integrações: Greenn, Google, API e n8n', perm: 'integrations:admin' },
  ] },
  { label: 'Segurança', tabs: [
    { href: '/configuracoes/auditoria', label: 'Auditoria', perm: 'audit:view' },
    { href: '/configuracoes/backup', label: 'Cópias de segurança', perm: 'settings:admin' },
  ] },
];
const tabs = groups.flatMap((g) => g.tabs);
/** Áreas que pedem a verificação em duas etapas confirmada (iguais às da API). */
const MFA_PERMS = new Set(['settings:admin', 'users:admin', 'channels:admin', 'integrations:admin']);

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { can, me, has } = useSession();
  const router = useRouter();
  const allowed = (t: Tab) => can(t.perm) && (!t.module || has(t.module)) && (t.perm !== 'deals:assign' || me.permissions['deals:assign'] === 'tenant');
  const shown = groups.map((g) => ({ ...g, tabs: g.tabs.filter(allowed) })).filter((g) => g.tabs.length);
  const current = tabs.find((t) => pathname.startsWith(t.href));
  // Áreas administrativas só abrem com a verificação em duas etapas confirmada.
  const needsMfa = me.mfa.adminRequired && current && MFA_PERMS.has(current.perm) && !me.mfa.verified;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">Configurações</h1>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <nav aria-label="Seções de configurações" className="lg:sticky lg:top-4 lg:w-60 lg:shrink-0">
          <div className="lg:hidden">
            <select aria-label="Seção das configurações" value={current?.href ?? ''} onChange={(e) => router.push(e.target.value)}
              className="h-11 w-full rounded-[6px] border border-line-strong bg-surface px-3 text-sm font-medium">
              {shown.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.tabs.map((t) => <option key={t.href} value={t.href}>{t.label}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="hidden flex-col gap-4 rounded-[12px] border border-line bg-surface p-3 lg:flex">
            {shown.map((g) => (
              <div key={g.label} className="flex flex-col gap-0.5">
                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{g.label}</p>
                {g.tabs.map((t) => {
                  const active = pathname.startsWith(t.href);
                  return (
                    <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined}
                      className={`flex min-h-9 items-center rounded-[6px] px-2 text-sm ${active ? 'bg-surface-2 font-semibold text-ink' : 'font-medium text-muted hover:bg-surface-2 hover:text-ink'}`}>
                      {t.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>
        <div className="min-w-0 flex-1">
      {needsMfa ? <LoadError error={new ApiError(403, 'mfa-required', '')} /> : children}
        </div>
      </div>
    </div>
  );
}
