-- 0057_fluxo_anuncio
-- Novo gatilho de fluxo do WhatsApp oficial: "Quando a pessoa chega por um
-- anúncio" (anúncio de clique para o WhatsApp). Só amplia as listas aceitas.
-- Compatível com PostgreSQL 16 ou superior.

set local role crm_owner;

alter table ig_flows drop constraint ig_flows_trigger_type_check;
alter table ig_flows add constraint ig_flows_trigger_type_check check (trigger_type in (
  'comment', 'live_comment', 'dm_keyword', 'story_reply', 'story_mention', 'reaction', 'wa_broadcast', 'wa_keyword', 'wa_ad'));
alter table ig_flows drop constraint ig_flows_channel_trigger_check;
alter table ig_flows add constraint ig_flows_channel_trigger_check check (
  (channel = 'whatsapp') = (trigger_type in ('wa_broadcast', 'wa_keyword', 'wa_ad')));
