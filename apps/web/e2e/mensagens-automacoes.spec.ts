import { test, expect, type Page } from '@playwright/test';
import { expectAccessible, loginAdmin, shot } from './util';

test.describe.configure({ mode: 'serial' });

async function openSettings(page: Page, tab: string) {
  await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab }).click();
}

test('automação: contato novo vira tarefa, com o histórico da execução', async ({ page }) => {
  test.setTimeout(120_000);
  await loginAdmin(page);
  // Automações ficam no menu principal, entre Organizações e Agenda.
  const nav = page.getByRole('navigation', { name: 'Menu principal' });
  const labels = await nav.getByRole('link').allInnerTexts();
  expect(labels.map((l) => l.trim()).filter((l) => ['Organizações', 'Automações', 'Agenda'].includes(l))).toEqual(['Organizações', 'Automações', 'Agenda']);
  await nav.getByRole('link', { name: 'Automações' }).click();
  await expect(page.getByText('Nenhuma automação ainda.')).toBeVisible();
  await page.getByRole('button', { name: 'Nova automação' }).click();
  const d = page.getByRole('dialog', { name: 'Nova automação' });
  await d.getByLabel('Nome', { exact: true }).fill('Ligar para quem chega');
  await d.getByLabel('Acontecimento').selectOption({ label: 'Contato novo' });
  await d.getByLabel('Título da tarefa').fill('Ligar para {{nome}}');
  await d.getByLabel('Tipo').selectOption({ label: 'Ligação' });
  await d.getByRole('button', { name: 'Mais uma ação' }).click();
  await expect(d.getByLabel('Ação 2', { exact: true })).toHaveValue('wait');
  await d.getByRole('button', { name: 'Tirar a ação 2' }).click();
  await expectAccessible(page);
  await shot(page, '50-automacao-editor');
  await d.getByRole('button', { name: 'Criar automação' }).click();
  await expect(page.getByText('Automação criada.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Ligar para quem chega' })).toContainText('Ligada');

  const c = await page.request.post('/api/v1/contacts', { data: { firstName: 'Rafaela', lastName: 'Lima', allowDuplicate: true }, headers: { 'x-crm-request': '1' } });
  expect(c.status()).toBe(201);
  const runs = page.getByRole('listitem').filter({ hasText: 'Rafaela Lima' });
  await expect(async () => {
    await page.getByRole('button', { name: 'Atualizar' }).click();
    await expect(runs.first()).toContainText('Concluída', { timeout: 1000 });
  }).toPass({ timeout: 40_000 });
  await expect(runs.first()).toContainText('tarefa "Ligar para Rafaela Lima" criada');
  await expectAccessible(page);
  await shot(page, '51-automacoes');

  // Desligar.
  await page.getByRole('listitem').filter({ hasText: 'Ligar para quem chega' }).first().getByRole('checkbox').click({ timeout: 5000 });
  await expect(page.getByRole('listitem').filter({ hasText: 'Ligar para quem chega' }).first()).toContainText('Desligada');
  // Avisar a equipe: escolher pessoas, e-mail extra e anexo.
  await page.getByRole('button', { name: 'Nova automação' }).click();
  const n = page.getByRole('dialog', { name: 'Nova automação' });
  await n.getByLabel('Nome', { exact: true }).fill('Avisar venda');
  await n.getByLabel('Acontecimento').selectOption({ label: 'Negócio ganho' });
  await n.getByLabel('Ação 1', { exact: true }).selectOption({ label: 'Avisar a equipe (WhatsApp ou e-mail)' });
  await n.getByRole('checkbox').first().check();
  await n.getByLabel('Outros e-mails (opcional)').fill('financeiro@exemplo.com');
  await n.getByLabel('Anexo do aviso').setInputFiles({ name: 'contrato.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await expect(n.getByText('contrato.pdf')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '52-avisar-equipe');
  await n.getByRole('button', { name: 'Criar automação' }).click();
  // Sem número nem caixa conectados neste teste: a regra pede por onde avisar.
  await expect(n.getByText(/por onde avisar|Escolha um número|caixa de e-mail/).first()).toBeVisible();
  await n.getByRole('button', { name: 'Cancelar' }).click();
});

test('n8n: chave de API mostrada uma vez, cadastro de contato e negócio pela entrada, revogar', async ({ page, browser }) => {
  await loginAdmin(page);
  await openSettings(page, 'API e n8n');
  await page.getByLabel('Nome da chave').fill('n8n de teste');
  await page.getByRole('button', { name: 'Criar chave' }).click();
  await expect(page.getByText('Copie agora: ela não aparece de novo.')).toBeVisible();
  const key = (await page.locator('code').filter({ hasText: /^crm_/ }).textContent())!.trim();
  expect(key).toMatch(/^crm_[a-z0-9]{12}_/);
  await expect(page.getByText(/api\/v1\/inbound/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '52-api-n8n');

  // O n8n chama sem sessão, só com a chave.
  const ctx = await browser.newContext();
  const r = await ctx.request.post('/api/v1/inbound', {
    headers: { authorization: `Bearer ${key}` },
    data: { contact: { name: 'Lucas Pereira', email: 'lucas@cliente.test' }, deal: { title: 'Pedido via n8n', value: 900 } },
  });
  expect(r.status()).toBe(200);
  const body = await r.json() as { contactId: string; dealId: string };
  await page.goto(`/negocios/${body.dealId}`);
  await expect(page.getByRole('heading', { name: /Pedido via n8n/ })).toBeVisible();

  await openSettings(page, 'API e n8n');
  await page.getByRole('button', { name: 'Revogar n8n de teste' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Revogar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'n8n de teste' })).toContainText('Revogada');
  const denied = await ctx.request.post('/api/v1/inbound', { headers: { authorization: `Bearer ${key}` }, data: { contact: { name: 'X' } } });
  expect(denied.status()).toBe(401);
  await ctx.close();
});

test('formulário externo: endereço exclusivo, envio sem chave e campos recebidos na tela', async ({ page }) => {
  test.setTimeout(90_000);
  await loginAdmin(page);
  await openSettings(page, 'Formulários');
  await page.getByRole('button', { name: 'Novo formulário' }).first().click();
  const d = page.getByRole('dialog', { name: 'Novo formulário' });
  await d.getByLabel('Nome do formulário').fill('Página de captura');
  await expectAccessible(page);
  await d.getByRole('button', { name: 'Salvar' }).click();
  const item = page.getByRole('listitem').filter({ hasText: 'Página de captura' });
  await expect(item).toContainText('Recebendo');
  const url = (await item.locator('code').innerText()).trim();
  expect(url).toMatch(/\/api\/v1\/public\/formularios\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{32}$/);

  // Envio como a ferramenta do formulário faria: sem login e sem chave.
  const r = await page.request.post(new URL(url).pathname, { form: { nome: 'Lúcia Prado', whatsapp: '11 98888-7777', 'Qual seu objetivo?': 'Imóvel' } });
  expect(r.status()).toBe(200);
  await page.reload();
  await expect(item).toContainText('1 recebido(s)');
  await item.getByRole('button', { name: 'Como usar e campos recebidos' }).click();
  const fields = item.getByRole('region', { name: 'Campos do último envio' });
  await expect(fields.getByRole('row').filter({ hasText: 'Qual seu objetivo?' })).toContainText('Resposta (na nota)');
  await expect(fields.getByRole('row').filter({ hasText: 'whatsapp' })).toContainText('Telefone');
  await expectAccessible(page);
  await shot(page, '60-formularios');
  const c = await page.request.get('/api/v1/contacts?q=L%C3%BAcia');
  expect(JSON.stringify(await c.json())).toContain('Prado');
});
