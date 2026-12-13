'use client';
import { useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Alert } from '@/components/ui/alert';

type Info = { ready: boolean; appId: string | null; configId: string | null; graphVersion: string };
type FbLoginResponse = { authResponse?: { code?: string } | null; status?: string };
type Fb = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: FbLoginResponse) => void, o: Record<string, unknown>) => void;
};
declare global { interface Window { FB?: Fb; fbAsyncInit?: () => void } }

/** Carrega o SDK da Meta uma vez. */
function loadSdk(appId: string, version: string): Promise<Fb> {
  return new Promise((resolve, reject) => {
    const ready = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB!);
    };
    if (window.FB) { ready(); return; }
    window.fbAsyncInit = ready;
    const s = document.createElement('script');
    s.src = 'https://connect.facebook.net/pt_BR/sdk.js';
    s.async = true;
    s.defer = true;
    s.crossOrigin = 'anonymous';
    s.onerror = () => reject(new Error('Não foi possível abrir a janela da Meta. Desligue bloqueadores de anúncio para este site e tente de novo.'));
    document.body.appendChild(s);
  });
}

/**
 * Botão "Conectar pelo QR code da Meta": cadastro incorporado do WhatsApp com
 * coexistência. A pessoa entra com o Facebook, escolhe o número que já usa no app
 * WhatsApp Business e lê o QR code da Meta pelo app. O número continua no celular.
 */
export function MetaSignupButton({ disabled, onDone }: { disabled: boolean; onDone: (ok: string | null, err: string | null) => void }) {
  const info = useLoad(() => api<Info>('GET', '/api/v1/meta/signup').catch(() => ({ ready: false, appId: null, configId: null, graphVersion: 'v21.0' })));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Anúncios');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const session = useRef<{ wabaId?: string; phoneNumberId?: string; finished?: boolean; cancelled?: string | null }>({});

  // A janela da Meta avisa o fim (ou onde a pessoa parou) por mensagem.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (typeof e.origin !== 'string' || !/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(e.origin)) return;
      try {
        const d = typeof e.data === 'string' ? JSON.parse(e.data) as Record<string, any> : e.data as Record<string, any>;
        if (d?.type !== 'WA_EMBEDDED_SIGNUP') return;
        if (d.event === 'FINISH' || d.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || d.event === 'FINISH_ONLY_WABA') {
          session.current = { ...session.current, wabaId: d.data?.waba_id, phoneNumberId: d.data?.phone_number_id, finished: true };
        } else if (d.event === 'CANCEL') {
          session.current = { ...session.current, cancelled: d.data?.current_step ?? 'cancelado' };
        } else if (d.event === 'ERROR') {
          session.current = { ...session.current, cancelled: d.data?.error_message ?? 'erro' };
        }
      } catch { /* outra mensagem da página */ }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  async function start() {
    const i = info.data;
    if (!i?.ready || !i.appId || !i.configId) return;
    setErr(null);
    setBusy(true);
    session.current = {};
    try {
      const fb = await loadSdk(i.appId, i.graphVersion);
      const code = await new Promise<string | null>((resolve) => {
        fb.login((r) => resolve(r.authResponse?.code ?? null), {
          config_id: i.configId,
          response_type: 'code',
          override_default_response_type: true,
          extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
        });
      });
      // O aviso de fim pode chegar logo depois do retorno do login.
      for (let n = 0; n < 20 && !session.current.finished && code; n++) await new Promise((r) => setTimeout(r, 150));
      const s = session.current;
      if (!code || !s.finished || !s.wabaId || !s.phoneNumberId) {
        setErr(s.cancelled ? `A conexão não terminou na Meta (${s.cancelled}). Tente de novo e vá até o fim.` : 'A conexão foi fechada antes do fim. Tente de novo.');
        return;
      }
      const r = await api<{ status: string; lastError: string | null; warnings: string[] }>('POST', '/api/v1/meta/signup',
        { code, wabaId: s.wabaId, phoneNumberId: s.phoneNumberId, name: name.trim() || 'WhatsApp oficial' });
      setOpen(false);
      onDone(r.status === 'connected' ? 'WhatsApp oficial conectado. O número continua no app do celular; o histórico e os contatos do app chegam aos poucos.' : null,
        [r.lastError, ...(r.warnings ?? [])].filter(Boolean).join(' ') || null);
    } catch (x) {
      setErr(x instanceof ApiError ? `${x.title} ${x.errors.map((e) => e.message).join(' ')}`.trim() : x instanceof Error ? x.message : 'Não foi possível conectar.');
    } finally {
      setBusy(false);
    }
  }

  if (!info.data?.ready) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={disabled}><QrCode size={16} aria-hidden />Conectar pelo QR code da Meta</Button>
      {open ? (
        <Dialog open title="Conectar WhatsApp oficial pelo QR code" onClose={() => setOpen(false)} width={560}>
          <div className="flex flex-col gap-4 text-sm">
            <p>O número continua funcionando no app <strong>WhatsApp Business</strong> do celular e passa a usar também a API oficial no CRM (anúncios que levam ao WhatsApp, devolução das compras para a Meta).</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Clique em <strong>Continuar com a Meta</strong> e entre com o Facebook que administra a empresa.</li>
              <li>Escolha <strong>Conectar o app WhatsApp Business</strong> e informe o número.</li>
              <li>No celular, a Meta manda uma mensagem com o QR code: abra no app WhatsApp Business e leia.</li>
              <li>Escolha se quer trazer o histórico das conversas e vá até o fim.</li>
            </ol>
            <Field label="Nome do número no CRM" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            {err ? <Alert tone="error">{err}</Alert> : null}
            <Alert tone="info">O número precisa estar em uso no app WhatsApp Business há alguns dias. Depois de conectar, abra o app pelo menos uma vez a cada 13 dias para a conexão não cair.</Alert>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Fechar</Button>
              <Button loading={busy} onClick={() => void start()}>Continuar com a Meta</Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
