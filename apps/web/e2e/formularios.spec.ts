import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';
import { expectAccessible, loginAdmin, shot } from './util';

test.describe.configure({ mode: 'serial' });

/** As telas do formulário entram com animação (opacidade): espera terminar antes de medir o contraste. */
async function settled(p: Page) {
  await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
}

// Configuração exportada do WTA Forms (o formulário "Consultoria de Consórcio" que está no ar).
const EXPORT = fileURLToPath(new URL('../../api/test/fixtures/wta-forms/consultoria-consorcio.json', import.meta.url));

test('formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await loginAdmin(page);
  await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Formulários' }).click();
  await expect(page.getByRole('heading', { name: 'Formulários', level: 1 })).toBeVisible();
  await page.getByLabel('Arquivo do WTA Forms (.json)').setInputFiles(EXPORT);
  await expect(page.getByRole('status').filter({ hasText: 'importado como rascunho' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('link', { name: 'Consultoria de Consórcio — Servocar' }).click();
  await expect(page.getByText('Rascunho', { exact: true })).toBeVisible();

  // Editor: muda a pergunta, o rascunho é salvo sozinho e a pré-visualização mostra na hora.
  const preview = page.frameLocator('iframe[title="Pré-visualização do formulário"]');
  await expect(preview.getByRole('heading', { name: /Sua estratégia personalizada/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'Perguntas do formulário' }).getByRole('button', { name: /Qual é o seu principal objetivo/ }).click();
  const title = page.getByLabel('Pergunta', { exact: true });
  await title.fill('Qual é o seu principal objetivo hoje?');
  await expect(page.getByText('Rascunho salvo')).toBeVisible();
  await expect(preview.getByRole('heading', { name: 'Qual é o seu principal objetivo hoje?' })).toBeVisible();
  await page.waitForTimeout(900); // animação da tela na pré-visualização
  await expectAccessible(page);
  await shot(page, '63-formulario-editor');
  await page.getByRole('tab', { name: 'Qualificação' }).click();
  await expect(page.getByRole('region', { name: 'Simulador' })).toBeVisible();
  await page.getByRole('tab', { name: 'Telas finais' }).click();
  await expect(page.getByRole('navigation', { name: 'Telas finais' })).toContainText('Agendamento (qualificado)');
  await page.getByRole('tab', { name: 'Design' }).click();
  await expect(page.getByRole('button', { name: /Noite dourada/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('tab', { name: 'Rastreamento' }).click();
  await expect(page.getByLabel('ID do Pixel', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByText('No ar', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Compartilhar' }).click();
  const link = (await page.locator('code').first().innerText()).trim();
  expect(link).toMatch(/^https:\/\/f\.wtatech\.com\.br\/[a-z0-9-]+\/consultoria-consorcio$/);
  await expectAccessible(page);
  await shot(page, '61-formularios-crm');

  // Integrações: API de Conversões e webhooks (n8n, Make, Zapier) com histórico de envios.
  await page.getByRole('tab', { name: 'Integrações' }).click();
  await expect(page.getByLabel('Token da API de Conversões (opcional)')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar webhook' }).click();
  await page.getByRole('button', { name: 'n8n', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Webhook n8n' })).toBeVisible();
  await expect(page.getByText('Nenhum envio ainda.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '64-formulario-integracoes');

  // Quem responde: a página pública (no ar fica em f.wtatech.com.br; aqui, pelo mesmo caminho na API).
  const visitor = await browser.newContext();
  const p = await visitor.newPage();
  await p.goto(`/api/p/page${new URL(link).pathname}?utm_source=facebook&utm_content=P2-A`);
  await expect(p.getByRole('heading', { name: /Sua estratégia personalizada/ })).toBeVisible();
  await settled(p);
  await expectAccessible(p);
  await p.getByRole('button', { name: /Montar minha estratégia patrimonial/ }).click();
  await expect(p.getByRole('heading', { name: 'Para começar, como podemos falar com você?' })).toBeVisible();
  await p.getByLabel('Nome completo').fill('Maria Teste');
  await p.getByLabel('WhatsApp com DDD').fill('+55 (48) 98888-7777');
  await expect(p.getByLabel('WhatsApp com DDD')).toHaveValue('(48) 98888-7777');
  await settled(p);
  await expectAccessible(p);
  await shot(p, '62-formulario-publico');
  await p.getByRole('button', { name: /Continuar/ }).click();
  await expect(p.getByRole('heading', { name: 'Qual é o seu principal objetivo hoje?' })).toBeVisible();
  await p.getByRole('radio', { name: /Comprar meu imóvel/ }).click();
  await expect(p.getByRole('heading', { name: 'Em quanto tempo pretende começar?' })).toBeVisible();
  await visitor.close();

  // A resposta parcial já está no CRM, com o anúncio de origem.
  await page.getByRole('tab', { name: 'Respostas' }).click();
  const row = page.getByRole('row').filter({ hasText: 'Maria Teste' });
  await expect(row).toContainText('Parou no meio');
  await expect(row).toContainText('(48) 98888-7777');
  await expect(row).toContainText('P2-A');

  // Detalhe da resposta e análise do formulário.
  await row.getByRole('button', { name: 'Maria Teste' }).click();
  const dlg = page.getByRole('dialog', { name: 'Maria Teste' });
  await expect(dlg.getByText('Comprar meu imóvel e sair do aluguel')).toBeVisible();
  await expect(dlg.getByRole('heading', { name: 'Linha do tempo' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '65-formulario-resposta');
  await dlg.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('link', { name: /Exportar planilha/ })).toHaveAttribute('href', /export\.csv\?filter=all/);
  await page.getByRole('tab', { name: 'Análise' }).click();
  await expect(page.getByRole('heading', { name: 'Funil por pergunta' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'P2-A', exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '66-formulario-analise');
});
