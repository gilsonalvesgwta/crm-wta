'use client';
// Aba Rastreamento: Pixel do Meta, nomes dos eventos, Google (Tag Manager, Analytics, Ads),
// TikTok e código livre no <head>. Vale no formulário publicado (o token da API de
// Conversões e os webhooks ficam na aba Integrações, guardados só no servidor).
import { AreaIn, Box, TextIn, type Ctx } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const DATALAYER = `wta_page_view     → a página abriu
wta_form_start    → primeira resposta
wta_step          → cada pergunta respondida (question_key, step)
wta_lead          → lead identificado (inclui user_data p/ conversões otimizadas)
wta_qualified_lead → lead qualificado
wta_form_complete → terminou o formulário
wta_schedule      → agendou a reunião

Campos: event_id, response_id, form_id, form_name, score, qualified,
classification, utm_source, utm_campaign, utm_content, utm_term`;

export function TrackingTab({ ctx, onIntegrations }: { ctx: Ctx; onIntegrations?: () => void }) {
  const c = ctx.cfg;
  c.tracking = c.tracking || {};
  c.tracking.events = c.tracking.events || {};
  const t = c.tracking;
  const ev = t.events;
  const pixelOk = !t.metaPixelId || /^\d{5,25}$/.test(String(t.metaPixelId).trim());
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">
        Pixels e tags carregam só no formulário publicado (depois de “Publicar alterações”). Os eventos usam o mesmo ID no navegador e no servidor, então não contam duas vezes.
      </p>
      <Box title="Meta (Facebook / Instagram)">
        <TextIn obj={t} k="metaPixelId" label="ID do Pixel" placeholder="123456789012345" mono ctx={ctx}
          hint={pixelOk ? 'Gerenciador de Eventos › seu Pixel › Configurações. Só os números.' : 'Use só os números do ID do Pixel.'} />
        <p className="text-[13px] text-muted">
          Para os eventos irem também pelo servidor (API de Conversões, que não perde quem usa bloqueador ou iPhone), coloque o token na aba{' '}
          {onIntegrations ? <button type="button" className="font-medium text-primary underline" onClick={onIntegrations}>Integrações</button> : 'Integrações'}.
        </p>
      </Box>
      <Box title="Nomes dos eventos">
        <p className="text-[13px] text-muted">Padrão do Meta: Lead, CompleteRegistration e Schedule. Nomes diferentes viram eventos personalizados.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextIn obj={ev} k="lead" label="Lead identificado" placeholder="Lead" hint="Quando informa WhatsApp ou e-mail válido." ctx={ctx} />
          <TextIn obj={ev} k="qualified" label="Lead qualificado" placeholder="LeadQualificado" hint="Quando é lead e atende a regra de qualificação." ctx={ctx} />
          <TextIn obj={ev} k="complete" label="Formulário concluído" placeholder="CompleteRegistration" ctx={ctx} />
          <TextIn obj={ev} k="schedule" label="Reunião agendada" placeholder="Schedule" ctx={ctx} />
          <TextIn obj={ev} k="start" label="Início do formulário (opcional)" placeholder="vazio = não envia" hint="Primeira resposta dada." ctx={ctx} />
        </div>
        <p className="rounded-[8px] bg-surface-2 p-3 text-[13px]">
          Dica para campanhas: otimize pelo evento <b>LeadQualificado</b> depois de umas 50 conversões por semana. Assim o Meta procura gente parecida com quem tem perfil para comprar.
        </p>
      </Box>
      <Box title="Google">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextIn obj={t} k="gtmId" label="Google Tag Manager" placeholder="GTM-XXXXXXX" mono ctx={ctx} />
          <TextIn obj={t} k="ga4Id" label="Google Analytics 4" placeholder="G-XXXXXXXXXX" mono ctx={ctx} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextIn obj={t} k="googleAdsId" label="Google Ads (ID)" placeholder="AW-123456789" mono ctx={ctx} />
          <TextIn obj={t} k="googleAdsLeadLabel" label="Rótulo da conversão Lead" mono ctx={ctx} />
          <TextIn obj={t} k="googleAdsQualifiedLabel" label="Rótulo da conversão Qualificado" mono ctx={ctx} />
        </div>
        <details>
          <summary className="cursor-pointer text-[13px] font-semibold">Eventos enviados ao dataLayer (para usar no Tag Manager)</summary>
          <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-[8px] bg-surface-2 p-3 font-mono text-[12px]">{DATALAYER}</pre>
        </details>
      </Box>
      <Box title="TikTok">
        <TextIn obj={t} k="tiktokPixelId" label="ID do Pixel do TikTok" mono ctx={ctx} />
      </Box>
      <Box title="Código personalizado no <head>">
        <AreaIn obj={t} k="customHead" label="Código" rows={5} placeholder="<script>...</script>" ctx={ctx}
          hint="Para outras ferramentas (Hotjar, Clarity, Kwai…). Cuidado: o código roda no formulário publicado." />
      </Box>
      <Box title="Dados coletados automaticamente em cada resposta">
        <ul className="flex flex-col gap-1 text-[13px]">
          <li><b>UTMs:</b> utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id (o primeiro clique fica guardado por 30 dias)</li>
          <li><b>IDs de clique:</b> fbclid, gclid, gbraid, wbraid, ttclid, msclkid e qualquer outro parâmetro do endereço</li>
          <li><b>Cookies:</b> _fbp, _fbc (criado a partir do fbclid), _ga, _ttp</li>
          <li><b>Página:</b> endereço completo, página de origem (referrer) e origem deduzida quando não há UTM</li>
          <li><b>Aparelho:</b> celular ou computador, sistema, navegador (inclusive o app do Facebook ou do Instagram), idioma, fuso, tela e IP</li>
        </ul>
      </Box>
    </div>
  );
}
