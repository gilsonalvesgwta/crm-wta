'use client';
import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Panel } from '@/components/ui/panel';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { LoadError, Loading } from '@/components/ui/states';

type Info = { appId: string | null; configId: string | null; hasSecret: boolean; updatedAt: string | null; webhook: { url: string; verifyToken: string } };

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 break-all rounded-[6px] border border-line bg-surface-2 px-3 py-2.5 font-mono text-[13px]">{value}</span>
        <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          <Copy size={16} aria-hidden />{copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </div>
  );
}

/** Plataforma › Meta: o app da WTA para as empresas conectarem o WhatsApp oficial pelo QR code. */
export function MetaTab() {
  const { data, error, reload, setData } = useLoad(() => api<Info>('GET', '/api/v1/platform/meta-app'));
  const [appId, setAppId] = useState('');
  const [configId, setConfigId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const [ok, setOk] = useState(false);
  useEffect(() => { if (data) { setAppId(data.appId ?? ''); setConfigId(data.configId ?? ''); } }, [data?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <LoadError error={error} retry={reload} />;
  if (!data) return <Loading />;
  const ready = !!(data.appId && data.configId && data.hasSecret);
  const fe = (f: string) => err?.errors.find((x) => x.field === f)?.message;

  async function save() {
    setBusy(true); setErr(null); setOk(false);
    try {
      setData(await api<Info>('PUT', '/api/v1/platform/meta-app', { appId: appId.trim(), configId: configId.trim(), appSecret: secret.trim() || null }));
      setSecret(''); setOk(true);
    } catch (x) { setErr(x instanceof ApiError ? x : null); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-5">
      <Panel title="App da Meta (WhatsApp oficial pelo QR code)"
        description="Com o app da WTA aprovado como Tech Provider, cada empresa conecta o próprio WhatsApp em Configurações › Canais lendo um QR code da Meta, sem criar app. O número continua no app WhatsApp Business do celular (coexistência).">
        <div className="flex flex-col gap-4">
          <div>{ready ? <Badge tone="ok">Pronto para as empresas</Badge> : <Badge tone="neutral">Falta configurar</Badge>}</div>
          {err ? <Alert tone="error">{err.title}</Alert> : null}
          {ok ? <Alert tone="success">Salvo.</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID do app" inputMode="numeric" value={appId} onChange={(e) => setAppId(e.target.value)} error={fe('appId')} hint="Painel do app › Configurações do app › Básico." />
            <Field label="ID da configuração (Login do Facebook para Empresas)" inputMode="numeric" value={configId} onChange={(e) => setConfigId(e.target.value)} error={fe('configId')}
              hint="Login do Facebook para Empresas › Configurações › a configuração do tipo “Cadastro incorporado do WhatsApp”." />
          </div>
          <Field label="Chave secreta do app" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} error={fe('appSecret')}
            hint={data.hasSecret ? 'Já cadastrada (cifrada). Preencha só para trocar.' : 'Configurações do app › Básico › Chave secreta do app.'} />
          <div><Button loading={busy} onClick={() => void save()}>Salvar</Button></div>
        </div>
      </Panel>
      <Panel title="Webhook do app" description="No painel do app › WhatsApp › Configuração, cole estes dados e assine os campos messages, smb_message_echoes, history e smb_app_state_sync. Cada empresa conectada recebe os avisos no endereço da própria conta; este é o endereço padrão do app.">
        <div className="flex flex-col gap-4">
          <CopyLine label="URL de retorno" value={data.webhook.url} />
          <CopyLine label="Token de verificação" value={data.webhook.verifyToken} />
        </div>
      </Panel>
    </div>
  );
}
