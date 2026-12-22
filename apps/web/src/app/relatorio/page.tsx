'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiError, api } from '@/lib/api';
import { RANGES, iso, rangeOf } from '@/components/crm/infoproduct-dashboard';
import { ClientReportView, ReportPeriods, type ClientReport } from '@/components/report/client-report-view';

/** Painel do cliente pelo link: só leitura, sem login. */
function Report() {
  const token = useSearchParams().get('t') ?? '';
  const [range, setRange] = useState('hoje');
  const [data, setData] = useState<ClientReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) { setError('Link incompleto. Peça um novo link a quem enviou.'); setLoading(false); return; }
    const r = rangeOf(range);
    let alive = true;
    setLoading(true);
    api<ClientReport>('GET', `/api/v1/public/client-report/${encodeURIComponent(token)}?from=${iso(r.from)}&to=${iso(new Date(r.to.getTime() - 86_400_000))}`)
      .then((d) => { if (alive) { setData(d); setError(null); document.title = d.title; } })
      .catch((e) => { if (alive) setError(e instanceof ApiError && e.status === 404 ? 'Este link não está mais disponível. Peça um novo link a quem enviou.' : e instanceof ApiError ? e.title : 'Não foi possível carregar. Tente de novo.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [token, range]);

  if (error && !data) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div className="max-w-sm rounded-[18px] border border-[#24314f] bg-[#111a2e] p-6 text-center text-[#eef2fb]">
          <h1 className="text-lg font-semibold">Painel indisponível</h1>
          <p className="mt-2 text-sm text-[#9aa7c4]">{error}</p>
        </div>
      </main>
    );
  }
  if (!data) {
    return <main className="flex min-h-dvh items-center justify-center text-sm text-[#9aa7c4]" aria-busy="true">Carregando resultados…</main>;
  }
  return (
    <main className="mx-auto max-w-[1280px] p-2 sm:p-6" aria-busy={loading}>
      <ClientReportView data={data} header={
        <div className="flex flex-col gap-2">
          <ReportPeriods value={range} onChange={setRange} options={RANGES} />
          {loading ? <p className="text-[12px] text-[#9aa7c4]" role="status">Atualizando…</p> : null}
          {error ? <p className="text-[12px] text-[#fb7185]" role="alert">{error}</p> : null}
        </div>
      } />
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={null}><Report /></Suspense>;
}
