-- Dados do CRM para as empresas A e B, em todas as tabelas da Fase 2.
-- Os testes de isolamento percorrem toda tabela com tenant_id e exigem linhas
-- das duas empresas.

create function t.id(p_tenant uuid, p_n int) returns uuid
language sql immutable
as $$
  select md5(p_tenant::text || ':' || p_n)::uuid
$$;

-- Identificadores fixos: t.id(empresa, n), com n por tipo de registro.
-- 1 organização, 2 contato, 3 funil, 4 etapa aberta, 5 etapa ganha, 6 etapa
-- perdida, 7 negócio, 8 lead, 9 produto, 10 motivo, 11 atividade, 12 arquivo,
-- 13 importação, 14 etiqueta, 15 roteiro, 16 série, 17 campo, 18 conta de canal, 19 mensagem, 20 automação,
-- 28 conta de anúncios, 29 funil de KPI, 30 conta do Instagram, 31 fluxo, 32 execução.

create function t.seed_crm(p_tenant uuid, p_member uuid, p_team uuid) returns void
language plpgsql
as $$
begin
  insert into organizations (id, tenant_id, name, domain, owner_membership_id, team_id, created_by)
  values (t.id(p_tenant, 1), p_tenant, 'Organização', 'org.test', p_member, p_team, p_member);

  insert into contacts (id, tenant_id, first_name, last_name, organization_id, owner_membership_id, team_id, birth_day, birth_month)
  values (t.id(p_tenant, 2), p_tenant, 'José', 'da Silva', t.id(p_tenant, 1), p_member, p_team, 29, 2);
  insert into contact_emails (tenant_id, contact_id, email, is_primary) values (p_tenant, t.id(p_tenant, 2), 'jose@org.test', true);
  insert into contact_phones (tenant_id, contact_id, e164, is_primary) values (p_tenant, t.id(p_tenant, 2), '+5511999990000', true);

  insert into tags (id, tenant_id, name) values (t.id(p_tenant, 14), p_tenant, 'VIP');
  insert into contact_tags (tenant_id, contact_id, tag_id) values (p_tenant, t.id(p_tenant, 2), t.id(p_tenant, 14));
  insert into organization_tags (tenant_id, organization_id, tag_id) values (p_tenant, t.id(p_tenant, 1), t.id(p_tenant, 14));
  insert into custom_field_definitions (id, tenant_id, entity, key, label, type)
  values (t.id(p_tenant, 17), p_tenant, 'contact', 'cpf', 'CPF', 'text');

  insert into pipelines (id, tenant_id, name, restricted) values (t.id(p_tenant, 3), p_tenant, 'Vendas', true);
  insert into pipeline_access (tenant_id, pipeline_id, team_id) values (p_tenant, t.id(p_tenant, 3), p_team);
  insert into pipeline_stages (id, tenant_id, pipeline_id, name, position, kind, probability, required_fields) values
    (t.id(p_tenant, 4), p_tenant, t.id(p_tenant, 3), 'Proposta', 0, 'open', 50, '{}'),
    (t.id(p_tenant, 5), p_tenant, t.id(p_tenant, 3), 'Ganho', 1, 'won', 100, '{value}'),
    (t.id(p_tenant, 6), p_tenant, t.id(p_tenant, 3), 'Perdido', 2, 'lost', 0, '{}');
  insert into stage_transition_rules (tenant_id, pipeline_id, from_stage_id, to_stage_id)
  values (p_tenant, t.id(p_tenant, 3), t.id(p_tenant, 4), t.id(p_tenant, 5));

  insert into products (id, tenant_id, name, sku, price_cents) values (t.id(p_tenant, 9), p_tenant, 'Plano', 'PL-1', 10000);
  insert into outcome_reasons (id, tenant_id, kind, name) values (t.id(p_tenant, 10), p_tenant, 'lost', 'Preço');

  insert into leads (id, tenant_id, contact_id, title, source, owner_membership_id, team_id)
  values (t.id(p_tenant, 8), p_tenant, t.id(p_tenant, 2), 'Lead do site', 'site', p_member, p_team);
  insert into assignment_rules (id, tenant_id, name, team_id) values (t.id(p_tenant, 15), p_tenant, 'Rodízio', p_team);
  insert into assignment_rule_members (tenant_id, rule_id, membership_id, position) values (p_tenant, t.id(p_tenant, 15), p_member, 0);

  insert into deals (id, tenant_id, pipeline_id, stage_id, title, value_cents, contact_id, organization_id, lead_id, owner_membership_id, team_id)
  values (t.id(p_tenant, 7), p_tenant, t.id(p_tenant, 3), t.id(p_tenant, 4), 'Negócio', 10000, t.id(p_tenant, 2), t.id(p_tenant, 1), t.id(p_tenant, 8), p_member, p_team);
  update leads set deal_id = t.id(p_tenant, 7) where id = t.id(p_tenant, 8);
  insert into deal_participants (tenant_id, deal_id, membership_id) values (p_tenant, t.id(p_tenant, 7), p_member);
  insert into deal_tags (tenant_id, deal_id, tag_id) values (p_tenant, t.id(p_tenant, 7), t.id(p_tenant, 14));
  insert into deal_items (tenant_id, deal_id, product_id, name, quantity, unit_price_cents)
  values (p_tenant, t.id(p_tenant, 7), t.id(p_tenant, 9), 'Plano', 1, 10000);

  insert into notes (tenant_id, body, author_membership_id, contact_id) values (p_tenant, 'Ligou pedindo proposta', p_member, t.id(p_tenant, 2));
  insert into timeline_entries (tenant_id, kind, actor_membership_id, contact_id) values (p_tenant, 'contact.created', p_member, t.id(p_tenant, 2));
  insert into attribution_touches (tenant_id, contact_id, recorded_via, source, medium) values (p_tenant, t.id(p_tenant, 2), 'form', 'google', 'cpc');
  insert into consents (tenant_id, contact_id, channel, status, source) values (p_tenant, t.id(p_tenant, 2), 'email', 'granted', 'formulário do site');
  insert into suppression_list (tenant_id, channel, value, reason) values (p_tenant, 'email', 'saiu@org.test', 'opt_out');
  insert into contact_merges (tenant_id, kept_contact_id, merged_contact_id, snapshot)
  values (p_tenant, t.id(p_tenant, 2), gen_random_uuid(), '{"first_name":"Jose"}');

  insert into activity_series (id, tenant_id, rule, timezone, horizon_until)
  values (t.id(p_tenant, 16), p_tenant, '{"freq":"weekly","interval":1}', 'America/Sao_Paulo', now() + interval '1 year');
  insert into activities (id, tenant_id, type, title, starts_at, owner_membership_id, team_id, contact_id, deal_id, series_id, series_index, reminder_minutes)
  values (t.id(p_tenant, 11), p_tenant, 'call', 'Ligar', now() + interval '1 day', p_member, p_team, t.id(p_tenant, 2), t.id(p_tenant, 7), t.id(p_tenant, 16), 0, 30);
  insert into notifications (tenant_id, membership_id, kind, title, activity_id)
  values (p_tenant, p_member, 'activity.reminder', 'Ligar', t.id(p_tenant, 11));

  insert into files (id, tenant_id, storage_key, purpose, original_name, content_type, size_bytes, sha256, uploaded_by, contact_id)
  values (t.id(p_tenant, 12), p_tenant, p_tenant::text || '/2026/10/' || t.id(p_tenant, 12)::text, 'attachment', 'proposta.pdf', 'application/pdf', 10,
          sha256('x'), p_member, t.id(p_tenant, 2));
  insert into imports (id, tenant_id, entity, status, file_id, mapping, created_by)
  values (t.id(p_tenant, 13), p_tenant, 'contacts', 'done', t.id(p_tenant, 12), '{}', p_member);
  insert into import_rows (tenant_id, import_id, row_number, status, errors)
  values (p_tenant, t.id(p_tenant, 13), 2, 'error', '[{"field":"email","message":"inválido"}]');
  insert into exports (tenant_id, entity, row_count, created_by) values (p_tenant, 'contacts', 1, p_member);
  insert into import_changes (tenant_id, import_id, contact_id, action) values (p_tenant, t.id(p_tenant, 13), t.id(p_tenant, 2), 'created');
  insert into contact_deletions (tenant_id, kind, tag_name, contact_count, created_by) values (p_tenant, 'tag', 'Teste', 0, p_member);
  insert into contact_trash_settings (tenant_id, days, updated_by) values (p_tenant, 30, p_member);
  insert into saved_views (tenant_id, membership_id, entity, name, shared) values (p_tenant, p_member, 'contacts', 'Meus VIP', true);

  -- Canais (lote 2): uma conta de WhatsApp e uma mensagem recebida.
  insert into channel_accounts (id, tenant_id, kind, name, status, external_id, address, webhook_token_hash, created_by)
  values (t.id(p_tenant, 18), p_tenant, 'whatsapp_evolution', 'Comercial', 'connected',
          'crmwta-' || right(replace(p_tenant::text, '-', ''), 12), '+5511988887777', sha256(convert_to('token-' || p_tenant::text, 'UTF8')), p_member);
  insert into whatsapp_name_jobs (tenant_id, channel_account_id, status, started_by) values (p_tenant, t.id(p_tenant, 18), 'paused', p_member);
  insert into messages (id, tenant_id, channel_account_id, channel, direction, status, contact_id, external_id, remote, body)
  values (t.id(p_tenant, 19), p_tenant, t.id(p_tenant, 18), 'whatsapp', 'in', 'received', t.id(p_tenant, 2), 'MSG-1', '+5511999990000', 'Olá');
  insert into whatsapp_lids (tenant_id, channel_account_id, lid, e164) values (p_tenant, t.id(p_tenant, 18), '123456789012345', '+5511999990000');

  -- Automações (lote 3): uma regra e uma execução.
  insert into automation_rules (id, tenant_id, name, trigger, actions, created_by)
  values (t.id(p_tenant, 20), p_tenant, 'Boas-vindas', '{"type": "contact.created"}', '[{"type": "add_tag", "tagId": "x"}]', p_member);
  insert into automation_runs (tenant_id, rule_id, source_key, contact_id, status)
  values (p_tenant, t.id(p_tenant, 20), 'fixo', t.id(p_tenant, 2), 'done');

  -- Conversas: a mensagem acima já criou a conversa. Uma resposta pronta.
  insert into quick_replies (tenant_id, channel, shortcut, title, body, created_by)
  values (p_tenant, 'whatsapp', 'fixo', 'Fixo', 'Olá!', p_member);

  -- Campanhas: um rascunho com um destinatário.
  insert into campaigns (id, tenant_id, name, channel, body, created_by)
  values (t.id(p_tenant, 23), p_tenant, 'Black Friday', 'whatsapp', 'Oferta!', p_member);
  insert into campaign_recipients (tenant_id, campaign_id, contact_id, address)
  values (p_tenant, t.id(p_tenant, 23), t.id(p_tenant, 2), '+5511999990000');

  -- Mensagem agendada.
  insert into scheduled_messages (id, tenant_id, contact_id, channel_account_id, channel, body, send_at, owner_membership_id)
  values (t.id(p_tenant, 24), p_tenant, t.id(p_tenant, 2), t.id(p_tenant, 18), 'whatsapp', 'Lembrete', now() + interval '1 day', p_member);

  -- Meta: WhatsApp oficial com um modelo e o Instagram do contato.
  insert into channel_accounts (id, tenant_id, kind, name, status, external_id, created_by)
  values (t.id(p_tenant, 25), p_tenant, 'whatsapp_cloud', 'Oficial', 'connected',
          case when p_tenant = t.a() then '100000000001' else '100000000002' end, p_member);
  insert into whatsapp_templates (tenant_id, channel_account_id, name, language, category, body)
  values (p_tenant, t.id(p_tenant, 25), 'boas_vindas', 'pt_BR', 'UTILITY', 'Olá {{1}}!');
  insert into contact_handles (tenant_id, contact_id, kind, value, username)
  values (p_tenant, t.id(p_tenant, 2), 'instagram', case when p_tenant = t.a() then '17841400000001' else '17841400000002' end, 'jose.silva');

  -- Anúncios: conta da Meta com um dia importado e um lançamento manual.
  insert into ad_accounts (id, tenant_id, platform, external_id, name, secret, created_by)
  values (t.id(p_tenant, 28), p_tenant, 'meta', case when p_tenant = t.a() then '1000001' else '1000002' end, 'Conta de anúncios', '\x00', p_member);
  insert into ad_spend (tenant_id, platform, ad_account_id, first_day, last_day, amount_cents)
  values (p_tenant, 'meta', t.id(p_tenant, 28), current_date - 1, current_date - 1, 15000);
  insert into ad_spend (tenant_id, platform, description, first_day, last_day, amount_cents, created_by)
  values (p_tenant, 'google', 'Pesquisa', current_date - 7, current_date - 1, 70000, p_member);
  insert into google_settings (tenant_id, client_id, client_secret, updated_by)
  values (p_tenant, 'cliente-' || left(p_tenant::text, 8) || '.apps.googleusercontent.com', '\x00', p_member);
  insert into google_connections (id, tenant_id, membership_id, purpose, email, secret, calendar_enabled)
  values (t.id(p_tenant, 64), p_tenant, p_member, 'calendar', 'agenda@gmail.test', '\x00', true);
  insert into google_connections (id, tenant_id, membership_id, purpose, email, secret, contacts_enabled)
  values (t.id(p_tenant, 65), p_tenant, p_member, 'contacts', 'rhus@gmail.test', '\x00', true);
  insert into google_event_links (tenant_id, connection_id, activity_id, event_id, origin)
  values (p_tenant, t.id(p_tenant, 64), t.id(p_tenant, 11), 'ev-' || p_tenant::text, 'crm');
  insert into google_contact_links (tenant_id, connection_id, contact_id, resource_name)
  values (p_tenant, t.id(p_tenant, 65), t.id(p_tenant, 2), 'people/c' || left(md5(p_tenant::text), 10));
  insert into ad_insights (tenant_id, ad_account_id, day, ad_id, ad_name, campaign_name, spend_cents, impressions, clicks)
  values (p_tenant, t.id(p_tenant, 28), current_date - 1, '120200000001', 'P2-A', 'Dezembro', 15000, 4000, 80);
  insert into ad_audience (tenant_id, ad_account_id, day, dimension, value, spend_cents, impressions, clicks)
  values (p_tenant, t.id(p_tenant, 28), current_date - 1, 'age', '25-34', 9000, 2500, 50);
  insert into client_reports (tenant_id, title, share_token_hash) values (p_tenant, 'Resultados', encode(sha256(p_tenant::text::bytea), 'hex'));

  -- KPIs: etiqueta de lead e um registro fora da conta.
  insert into kpi_settings (tenant_id, lead_tag_ids) values (p_tenant, array[t.id(p_tenant, 14)]);
  -- Transcrição das notas de áudio no próprio servidor.
  insert into transcription_settings (tenant_id, provider, updated_by) values (p_tenant, 'local', p_member);
  -- IA da empresa nos fluxos: OpenAI (padrão).
  insert into ai_settings (tenant_id, provider, updated_by) values (p_tenant, 'openai', p_member);
  insert into calendly_settings (tenant_id, token, token_hint, updated_by) values (p_tenant, '\x01', 'abcd', p_member);
  -- Webinário com uma inscrição, uma mensagem e a retenção de um minuto.
  insert into webinars (id, tenant_id, name, slug, status, config, created_by)
  values (t.id(p_tenant, 71), p_tenant, 'Aula de consórcio', 'aula-' || left(md5(p_tenant::text), 8), 'published', '{"video": {"durationSeconds": 3600}}', p_member);
  insert into webinar_registrations (id, tenant_id, webinar_id, token_hash, name, email, session_at, contact_id)
  values (t.id(p_tenant, 72), p_tenant, t.id(p_tenant, 71), '\x01', 'Ana', 'ana@cliente.test', now() - interval '3 hours', t.id(p_tenant, 2));
  insert into webinar_messages (tenant_id, webinar_id, registration_id, kind, author_name, text, video_second)
  values (p_tenant, t.id(p_tenant, 71), t.id(p_tenant, 72), 'attendee', 'Ana', 'Boa noite!', 30);
  insert into webinar_minutes (tenant_id, webinar_id, minute, viewers) values (p_tenant, t.id(p_tenant, 71), 0, 1);
  -- Operadora de voz (campanhas de ligação).
  insert into voice_providers (tenant_id, name, provider, config, created_by) values (p_tenant, 'Central', 'sip', '{"ariUrl": "https://pbx.test"}', p_member);
  -- Pós-venda: configuração e a situação de um negócio.
  insert into aftersale_settings (tenant_id, enabled, alert_text, customer_text, updated_by) values (p_tenant, false, 'Aviso', 'Mensagem', p_member);
  insert into lead_forms (tenant_id, name, created_by) values (p_tenant, 'Formulário do site', p_member);
  insert into sales_webhooks (id, tenant_id, created_by) values (t.id(p_tenant, 66), p_tenant, p_member);
  insert into sales_events (tenant_id, webhook_id, fingerprint, kind, status, product_id, product_name, customer_email, contact_id)
  values (p_tenant, t.id(p_tenant, 66), 'fp-' || p_tenant::text, 'greenn.paid', 'paid', '1234', 'Curso', 'comprador@cliente.test', t.id(p_tenant, 2));
  insert into sales_products (tenant_id, product_id, role) values (p_tenant, '1234', 'main');
  insert into whatsapp_ad_clicks (id, tenant_id, channel_account_id, contact_id, ctwa_clid, source_id)
  values (t.id(p_tenant, 67), p_tenant, t.id(p_tenant, 18), t.id(p_tenant, 2), 'clid-' || p_tenant::text, '120000000001');
  insert into meta_conversions (tenant_id, click_id, event_name, source, source_id, value_cents)
  values (p_tenant, t.id(p_tenant, 67), 'Purchase', 'greenn', 'venda-1', 9700);
  insert into qual_forms (tenant_id, name, slug, status, config, published, created_by)
  values (p_tenant, 'Consultoria', 'consultoria', 'published', '{"questions": []}', '{"questions": []}', p_member);
  insert into qual_form_responses (tenant_id, form_id, token_hash, is_lead, contact_id)
  values (p_tenant, (select id from qual_forms where tenant_id = p_tenant limit 1), '\x00', true, t.id(p_tenant, 2));
  insert into qual_form_events (tenant_id, response_id, type)
  values (p_tenant, (select id from qual_form_responses where tenant_id = p_tenant limit 1), 'lead.created');
  insert into calendly_bookings (tenant_id, form_id, event_uri, status)
  values (p_tenant, (select id from qual_forms where tenant_id = p_tenant limit 1), 'https://api.calendly.com/scheduled_events/' || p_tenant::text, 'active');
  insert into qual_form_deliveries (tenant_id, form_id, response_id, kind, target_id, target_name, event, url, payload)
  values (p_tenant, (select id from qual_forms where tenant_id = p_tenant limit 1), (select id from qual_form_responses where tenant_id = p_tenant limit 1),
          'webhook', 'w_1', 'n8n', 'lead.created', 'https://n8n.exemplo.test/webhook/x', '{"event": "lead.created"}');
  insert into qual_form_daily (tenant_id, form_id, day, views, starts)
  values (p_tenant, (select id from qual_forms where tenant_id = p_tenant limit 1), current_date, 3, 1);
  insert into lead_form_responses (tenant_id, form_id, response_key, contact_id)
  values (p_tenant, (select id from lead_forms where tenant_id = p_tenant limit 1), 'resp-1', t.id(p_tenant, 2));
  insert into deal_aftersale (tenant_id, deal_id, notified_count) values (p_tenant, (select id from deals where tenant_id = p_tenant limit 1), 1);
  insert into kpi_exclusions (tenant_id, kind, record_id, created_by) values (p_tenant, 'contact', t.id(p_tenant, 2), p_member);
  insert into kpi_funnels (id, tenant_id, name, tag_ids, manual_prospecting, created_by)
  values (t.id(p_tenant, 29), p_tenant, 'Prospecção ativa', array[t.id(p_tenant, 14)], true, p_member);
  insert into kpi_prospecting (tenant_id, funnel_id, membership_id, day, count)
  values (p_tenant, t.id(p_tenant, 29), p_member, current_date, 40);

  -- Instagram: conta, fluxo publicado, uma execução esperando clique, eventos e avisos.
  insert into channel_accounts (id, tenant_id, kind, name, status, external_id, created_by)
  values (t.id(p_tenant, 30), p_tenant, 'instagram', '@empresa', 'connected',
          case when p_tenant = t.a() then '17841400000901' else '17841400000902' end, p_member);
  insert into ig_flows (id, tenant_id, channel_account_id, name, trigger_type, draft, published, version, status, published_at, created_by)
  values (t.id(p_tenant, 31), p_tenant, t.id(p_tenant, 30), 'Eu quero', 'comment', '{"nodes": []}', '{"nodes": []}', 1, 'active', now(), p_member);
  insert into ig_flow_runs (id, tenant_id, flow_id, flow_version, channel_account_id, contact_id, ig_user_id, status, node_id, wait_kind)
  values (t.id(p_tenant, 32), p_tenant, t.id(p_tenant, 31), 1, t.id(p_tenant, 30), t.id(p_tenant, 2), '900000001', 'waiting', 'n2', 'click');
  insert into ig_flow_events (tenant_id, flow_id, run_id, node_id, kind) values (p_tenant, t.id(p_tenant, 31), t.id(p_tenant, 32), 'n1', 'sent');
  insert into ig_trigger_log (tenant_id, flow_id, ig_user_id, scope) values (p_tenant, t.id(p_tenant, 31), '900000001', 'post-1');
  insert into ig_webhook_log (tenant_id, channel_account_id, event_key, kind, flow_id)
  values (p_tenant, t.id(p_tenant, 30), 'comment:1', 'comment', t.id(p_tenant, 31));
end
$$;

select t.seed_crm(t.a(), t.ma(), t.team_a());
select t.seed_crm(t.b(), t.mb(), t.team_b());

-- Planos e assinaturas (Fase 2, venda do CRM).
insert into plans (id, name, limits) values
  ('00000000-0000-7000-8000-0000000000f1', 'Essencial', '{"max_users": 3, "custom_domain": false}');
insert into tenant_subscriptions (tenant_id, plan_id, status, current_period_end) values
  (t.a(), '00000000-0000-7000-8000-0000000000f1', 'active', now() + interval '30 days'),
  (t.b(), '00000000-0000-7000-8000-0000000000f1', 'active', now() + interval '30 days');
