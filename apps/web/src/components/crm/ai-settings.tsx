'use client';
import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { ApiError, api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { Panel } from '@/components/ui/panel';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { LoadError, Loading } from '@/components/ui/states';

type Provider = 'openai' | 'anthropic';
type Settings = {
  provider: Provider;
  openai: { configured: boolean };
  anthropic: { configured: boolean; hint: string | null; model: string };
  models: string[];
  calendly: { configured: boolean; hint: string | null };
};

const MODEL_LABEL: Record<string, string> = {
  'claude-haiku-5-5': 'Claude Haiku (mais rápido e mais barato)',
  'claude-sonnet-5-5': 'Claude Sonnet (conversa mais caprichada)',
};

/** Configurações › Integrações: qual IA os fluxos usam (entender respostas e "Conversa com IA"). */
export function AiSettings() {
  const s = useLoad(() => api<Settings>('GET', '/api/v1/integrations/ai'));
  const [provider, setProvider] = useState<Provider>('openai');
  const [model, setModel] = useState('claude-haiku-5-5');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [calToken, setCalToken] = useState('');

  useEffect(() => {
    if (s.data) { setProvider(s.data.provider); setModel(s.data.anthropic.model); }
  }, [s.data]);

  if (s.error) return <LoadError error={s.error} retry={s.reload} />;
  if (!s.data) return <Loading />;
  const d = s.data;

  async function save(e: { preventDefault(): void }, removeKey = false) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const body: Record<string, unknown> = { provider: removeKey ? 'openai' : provider, anthropicModel: model };
      if (removeKey) body.anthropicKey = null;
      else if (key.trim()) body.anthropicKey = key.trim();
      const r = await api<Settings>('PUT', '/api/v1/integrations/ai', body);
      s.setData(r);
      setKey('');
      setMsg({ tone: 'success', text: removeKey ? 'Chave do Claude removida. Os fluxos usam a OpenAI.' : 'IA dos fluxos salva.' });
    } catch (e2) {
      setMsg({ tone: 'error', text: e2 instanceof ApiError ? [e2.title, e2.errors[0]?.message].filter(Boolean).join(' ') : 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  }

  async function saveCalendly(remove = false) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<Settings>('PUT', '/api/v1/integrations/calendly', { token: remove ? null : calToken.trim() });
      s.setData(r);
      setCalToken('');
      setMsg({ tone: 'success', text: remove ? 'Calendly desconectado da Conversa com IA.' : 'Calendly conectado.' });
    } catch (e2) {
      setMsg({ tone: 'error', text: e2 instanceof ApiError ? [e2.title, e2.errors[0]?.message].filter(Boolean).join(' ') : 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="IA dos fluxos" description="Usada nos fluxos do WhatsApp e do Instagram para entender as respostas livres e no bloco “Conversa com IA”.">
      <form onSubmit={(e) => save(e)} className="flex flex-col gap-4 text-sm">
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-[13px] font-medium">Qual IA usar</legend>
          <label className="flex items-start gap-2.5 rounded-[8px] border border-line p-3">
            <input type="radio" name="ai-provider" className="mt-0.5 size-4 accent-[var(--primary)]" checked={provider === 'openai'} onChange={() => setProvider('openai')} />
            <span>
              <span className="flex flex-wrap items-center gap-2 font-medium">OpenAI (ChatGPT)
                {d.openai.configured ? <Badge tone="ok">Chave cadastrada</Badge> : <Badge tone="warn">Sem chave</Badge>}</span>
              <span className="block text-[13px] text-muted">Usa a mesma chave da OpenAI da transcrição de áudio (logo acima).</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-[8px] border border-line p-3">
            <input type="radio" name="ai-provider" className="mt-0.5 size-4 accent-[var(--primary)]" checked={provider === 'anthropic'} onChange={() => setProvider('anthropic')} />
            <span>
              <span className="flex flex-wrap items-center gap-2 font-medium">Claude (Anthropic), com a chave da empresa
                {d.anthropic.configured ? <Badge tone="ok">Chave …{d.anthropic.hint}</Badge> : null}</span>
              <span className="block text-[13px] text-muted">Conversa natural em português. A Anthropic cobra pelo uso na sua conta: frações de centavo por mensagem.</span>
            </span>
          </label>
        </fieldset>
        {provider === 'anthropic' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={d.anthropic.configured ? 'Trocar a chave da API (opcional)' : 'Chave da API da Anthropic'} type="password" autoComplete="off"
              placeholder={d.anthropic.configured ? `Chave atual termina em ${d.anthropic.hint}` : 'sk-ant-…'} value={key} onChange={(e) => setKey(e.target.value)} />
            <Select label="Modelo" value={model} onChange={(e) => setModel(e.target.value)}>
              {d.models.map((m) => <option key={m} value={m}>{MODEL_LABEL[m] ?? m}</option>)}
            </Select>
            <p className="text-[13px] text-muted sm:col-span-2">
              Crie a chave em console.anthropic.com › API Keys. Ela fica guardada cifrada e não aparece de novo aqui. Ao salvar, o CRM confere a chave com a Anthropic.
            </p>
          </div>
        ) : !d.openai.configured ? (
          <p className="text-[13px] text-muted">Para usar a OpenAI, cadastre a chave em “Transcrição de áudio” (pode deixar a transcrição no servidor).</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy} disabled={provider === 'anthropic' && !d.anthropic.configured && !key.trim()}>
            <Sparkles size={16} aria-hidden />Salvar IA dos fluxos
          </Button>
          {d.anthropic.configured ? <Button type="button" variant="ghost" disabled={busy} onClick={(e) => save(e, true)}>Remover a chave do Claude</Button> : null}
        </div>
      </form>
      <div className="mt-5 flex flex-col gap-3 border-t border-line pt-4 text-sm">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">Calendly para marcar horário
            {d.calendly.configured ? <Badge tone="ok">Conectado …{d.calendly.hint}</Badge> : null}</h3>
          <p className="text-[13px] text-muted">
            Usado na Conversa com IA quando o bloco marca pelo Calendly. Crie um token pessoal em calendly.com › Integrações › API e webhooks,
            com permissão para ler usuários, tipos de evento, disponibilidade e eventos agendados.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field className="min-w-[260px] flex-1" label={d.calendly.configured ? 'Trocar o token (opcional)' : 'Token pessoal do Calendly'} type="password" autoComplete="off"
            value={calToken} onChange={(e) => setCalToken(e.target.value)} />
          <Button type="button" variant="secondary" loading={busy} disabled={!calToken.trim()} onClick={() => void saveCalendly()}>Salvar Calendly</Button>
          {d.calendly.configured ? <Button type="button" variant="ghost" disabled={busy} onClick={() => void saveCalendly(true)}>Desconectar</Button> : null}
        </div>
      </div>
    </Panel>
  );
}
