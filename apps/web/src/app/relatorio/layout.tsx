import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Resultados das campanhas', robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#0a1122' };

export default function ReportLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-[#060b17]">{children}</div>;
}
