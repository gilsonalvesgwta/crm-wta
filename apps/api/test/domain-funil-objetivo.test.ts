import { test } from 'node:test';
import assert from 'node:assert/strict';
import { funnelOf } from '../src/crm/client-report.service.js';

test('campanha de mensagem ou engajamento cai no funil de WhatsApp mesmo sem conversa ainda', () => {
  assert.equal(funnelOf({ objective: 'OUTCOME_ENGAGEMENT', conversations: 0, leads: 0, name: 'LM [ENGAJAMENTO - MSG WHATS]' }), 'whatsapp');
  assert.equal(funnelOf({ objective: 'MESSAGES', conversations: 0, leads: 0 }), 'whatsapp');
  assert.equal(funnelOf({ objective: null, conversations: 0, leads: 0, name: 'Campanha [MSG WHATS]' }), 'whatsapp');
  assert.equal(funnelOf({ objective: 'OUTCOME_LEADS', conversations: 0, leads: 0, name: 'LM [CADASTRO]' }), 'leads');
  assert.equal(funnelOf({ objective: null, conversations: 0, leads: 0, name: 'LM [CADASTRO][CBO]' }), 'leads');
  assert.equal(funnelOf({ objective: 'OUTCOME_SALES', conversations: 3, leads: 0, name: 'Vendas WhatsApp' }), 'sales');
});
