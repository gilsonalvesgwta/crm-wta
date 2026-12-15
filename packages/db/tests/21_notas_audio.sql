-- Notas com áudio e negócio parado.

set role crm_app;
select t.ctx(t.a(), t.ua());
select t.throws($$insert into notes (tenant_id, body, contact_id) values (t.a(), '  ', t.id(t.a(), 1))$$, '23514', 'nota vazia sem áudio não vale');
select t.throws($$update pipelines set stale_days = 0 where tenant_id = t.a()$$, '23514', 'prazo de parado precisa ser de 1 a 365 dias');
select t.ok(t.affected($$update pipelines set stale_days = 7, stale_notify_days = 3 where tenant_id = t.a()$$) >= 1, 'prazo de negócio parado por funil');
select t.throws($$update pipelines set stale_recipients = 'todos' where tenant_id = t.a()$$, '23514', 'quem recebe o aviso fora da lista');
select t.ok(t.affected($$update pipelines set stale_recipients = 'owner_fixed', stale_member_ids = array[t.id(t.a(), 1)], stale_in_app = true where tenant_id = t.a()$$) >= 1,
  'aviso para o responsável e pessoas fixas, no CRM');
select t.throws($$update notes set transcript_status = 'talvez' where tenant_id = t.a()$$, '23514', 'situação da transcrição fora da lista');
select t.ok(t.affected($$update notes set transcript = 'Olá', transcript_status = 'done', transcript_at = now(), transcript_by = 'local' where tenant_id = t.a()$$) >= 1, 'nota guarda a transcrição');
select t.throws($$update transcription_settings set provider = 'openai' where tenant_id = t.a()$$, '23514', 'OpenAI sem chave não vale');
select t.ok(t.affected($$update transcription_settings set provider = 'openai', openai_key = '\x01', openai_hint = 'abcd' where tenant_id = t.a()$$) = 1, 'transcrição pela OpenAI');
select t.throws($$insert into transcription_settings (tenant_id) values (t.b())$$, '42501', 'não grava a configuração de outra empresa');
select t.throws($$update transcription_settings set openai_model = 'gpt-9' where tenant_id = t.a()$$, '23514', 'modelo fora da lista');
select t.ctx(null, null);
reset role;

set role crm_app;
select t.ctx(t.b(), t.ub());
select t.ok(t.count($$select 1 from transcription_settings where openai_key is not null$$) = 0, 'outra empresa não vê a chave da OpenAI');
select t.ctx(null, null);
reset role;

-- Campanhas: dias da semana e limites.
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.throws($$update campaigns set window_days = array[8]::smallint[] where tenant_id = t.a()$$, '23514', 'dia da semana fora de 1 a 7');
select t.throws($$update campaigns set max_per_hour = 0 where tenant_id = t.a()$$, '23514', 'limite por hora precisa ser positivo');
select t.ok(t.affected($$update campaigns set window_days = array[1,2,3,4,5]::smallint[], max_per_day = 200 where tenant_id = t.a()$$) >= 0, 'dias úteis e limite por dia');
select t.ctx(null, null);
reset role;

-- IA da empresa nos fluxos: OpenAI ou Claude (Anthropic).
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.throws($$update ai_settings set provider = 'anthropic' where tenant_id = t.a()$$, '23514', 'Claude sem chave não vale');
select t.throws($$update ai_settings set provider = 'gemini' where tenant_id = t.a()$$, '23514', 'IA fora da lista');
select t.throws($$update ai_settings set anthropic_model = 'gpt-4o' where tenant_id = t.a()$$, '23514', 'modelo do Claude começa com claude-');
select t.ok(t.affected($$update ai_settings set provider = 'anthropic', anthropic_key = '\x01', anthropic_hint = 'wxyz' where tenant_id = t.a()$$) = 1, 'IA da empresa pelo Claude');
select t.throws($$insert into ai_settings (tenant_id) values (t.b())$$, '42501', 'não grava a IA de outra empresa');
select t.ctx(null, null);
reset role;

set role crm_app;
select t.ctx(t.b(), t.ub());
select t.ok(t.count($$select 1 from ai_settings where anthropic_key is not null$$) = 0, 'outra empresa não vê a chave do Claude');
select t.ctx(null, null);
reset role;

-- Calendly da empresa (Conversa com IA).
set role crm_app;
select t.ctx(t.a(), t.ua());
select t.throws($$update calendly_settings set token = null where tenant_id = t.a()$$, '23502', 'Calendly sem token não vale');
select t.throws($$insert into calendly_settings (tenant_id, token) values (t.b(), '\x01')$$, '42501', 'não grava o Calendly de outra empresa');
select t.ok(t.count($$select 1 from calendly_settings$$) = 1, 'a empresa vê só o próprio Calendly');
select t.ctx(null, null);
reset role;

-- Token do WhatsApp oficial (QR code da Meta) perto de vencer.
set role crm_dispatch;
select t.ok((select count(*) from app.meta_tokens_expiring(10)) = 0, 'sem data de vencimento, sem aviso');
reset role;
update channel_accounts set config = config || jsonb_build_object('tokenExpiresAt', to_char(now() at time zone 'utc' + interval '5 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
 where id in (t.id(t.a(), 25), t.id(t.a(), 18));
update channel_accounts set config = config || jsonb_build_object('tokenExpiresAt', to_char(now() at time zone 'utc' + interval '40 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
 where id = t.id(t.b(), 25);
set role crm_dispatch;
select t.ok((select array_agg(account_id) from app.meta_tokens_expiring(10)) = array[t.id(t.a(), 25)], 'só o WhatsApp oficial que vence em até 10 dias');
reset role;
update channel_accounts set config = config || jsonb_build_object('expiryNoticeAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
 where id = t.id(t.a(), 25);
set role crm_dispatch;
select t.ok((select count(*) from app.meta_tokens_expiring(10)) = 0, 'avisado há pouco: espera 3 dias para avisar de novo');
reset role;
