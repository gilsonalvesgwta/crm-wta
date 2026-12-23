import { test, expect, type Page } from '@playwright/test';
import { expectAccessible, loginAdmin, shot, sql } from './util';

async function openSettings(page: Page, tab: string) {
  await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab }).click();
}

test('infoproduto: escolher o nicho muda o painel inicial para as vendas da Greenn', async ({ page }) => {
  await loginAdmin(page);
  const tenant = (await (await page.request.get('/api/v1/tenant')).json()).id as string;
  const hook = '00000000-0000-7000-8000-0000000e2e01';
  // Vendas de exemplo: curso (principal) + planilha (order bump) da mesma compradora, um curso reembolsado e um Pix pendente.
  sql(`insert into sales_webhooks (id, tenant_id) values ('${hook}', '${tenant}');
    insert into sales_events (tenant_id, webhook_id, fingerprint, kind, event_type, status, product_id, product_name, sale_id, amount_cents, method, customer_email, received_at) values
      ('${tenant}', '${hook}', 'e2e-1', 'greenn.paid', 'sale', 'paid', '777', 'Louvor Fácil', '9001', 19700, 'CREDIT_CARD', 'ana@e2e.test', now() - interval '2 days'),
      ('${tenant}', '${hook}', 'e2e-2', 'greenn.paid', 'sale', 'paid', '888', 'Planilha de Repertório', '9002', 2700, 'CREDIT_CARD', 'ana@e2e.test', now() - interval '2 days' + interval '1 minute'),
      ('${tenant}', '${hook}', 'e2e-3', 'greenn.paid', 'sale', 'paid', '777', 'Louvor Fácil', '9003', 19700, 'PIX', 'bia@e2e.test', now() - interval '1 day'),
      ('${tenant}', '${hook}', 'e2e-4', 'greenn.refunded', 'sale', 'refunded', '777', 'Louvor Fácil', '9003', 19700, 'PIX', 'bia@e2e.test', now() - interval '1 hour'),
      ('${tenant}', '${hook}', 'e2e-5', 'greenn.waiting_payment', 'sale', 'waiting_payment', '777', 'Louvor Fácil', '9004', 19700, 'PIX', 'caio@e2e.test', now() - interval '3 hours');`);
  try {
    await openSettings(page, 'Empresa');
    await page.getByRole('radio', { name: /Infoproduto/ }).click();
    await expect(page.getByRole('radio', { name: /Infoproduto/ })).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Início' }).click();
    await expect(page.getByRole('button', { name: 'Vendas', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // Abre em "Hoje"; os exemplos são dos últimos dias.
    await expect(page.getByRole('button', { name: 'Hoje', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '30 dias' }).click();
    const resumo = page.getByRole('region', { name: 'Resumo do período' });
    await expect(resumo.getByText('Faturamento líquido', { exact: true })).toBeVisible();
    await expect(resumo).toContainText(/R\$\s?224,00/); // 197 + 27 + 197 − 197 reembolsado
    await expect(resumo).toContainText(/Bruto R\$\s?421,00/);
    // Sem anúncio lançado: lucro = faturamento (líquido 224, bruto 421).
    await expect(resumo).toContainText(/Lucro bruto R\$\s?421,00/);
    // A planilha vira order bump: 1 de 2 pedidos com o curso levou junto.
    await page.getByLabel('Papel de Planilha de Repertório').selectOption('order_bump');
    const ind = page.getByRole('region', { name: 'Ofertas e clientes' });
    await expect(ind).toContainText('50%');
    await expect(ind).toContainText('1 de 2 pedidos');
    await expect(page.getByText('Pix', { exact: true })).toBeVisible();
    await expectAccessible(page);
    await shot(page, '60-painel-infoproduto');

    // A visão comercial continua numa aba.
    await page.getByRole('button', { name: 'Comercial', exact: true }).click();
    await expect(page.getByText('Em negociação')).toBeVisible();

    // Funil de campanhas: sem anúncio importado, as vendas aparecem como "sem anúncio identificado".
    await page.getByRole('button', { name: 'Campanhas e anúncios' }).click();
    await page.getByRole('button', { name: '30 dias' }).click();
    await expect(page.getByText('sem anúncio identificado', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Escolher métricas' }).click();
    await page.getByLabel('Visualizações de vídeo').check();
    await expect(page.getByRole('columnheader', { name: 'Visualizações de vídeo' })).toBeVisible();
    await expectAccessible(page);
    await shot(page, '61-funil-campanhas');

    // Painel do cliente: o gestor configura, cria o link e o cliente abre sem login.
    await page.getByRole('button', { name: 'Painel do cliente' }).click();
    await expect(page.getByRole('heading', { name: 'Resultados das campanhas' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Resultado financeiro' })).toBeVisible();
    await expectAccessible(page);
    await shot(page, '62-painel-do-cliente');
    await page.getByRole('button', { name: 'Configurar e compartilhar' }).click();
    await page.getByLabel('Impostos (%)').fill('6');
    await page.getByRole('checkbox', { name: /Quem compra/ }).uncheck();
    await page.getByRole('button', { name: 'Salvar painel' }).click();
    await expect(page.getByText('Painel salvo.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Criar link para o cliente' }).click();
    const link = await page.getByLabel('Link do painel do cliente').inputValue();
    expect(link).toContain('/relatorio?t=');
    const visitor = await page.context().browser()!.newContext();
    const pub = await visitor.newPage();
    await pub.goto(link);
    await expect(pub.getByRole('heading', { name: 'Resultados das campanhas' })).toBeVisible();
    await expect(pub.getByText('Impostos (6%)')).toBeVisible();
    await expect(pub.getByRole('region', { name: 'Quem compra' })).toHaveCount(0);
    await expectAccessible(pub);
    await pub.setViewportSize({ width: 390, height: 844 });
    await shot(pub, '63-painel-do-cliente-celular');
    await visitor.close();
    await page.getByRole('button', { name: 'Desligar link' }).click();
    await expect(page.getByText('Link desligado.', { exact: false })).toBeVisible();
  } finally {
    sql(`update tenants set niche = 'consorcio' where id = '${tenant}';
      delete from sales_products where tenant_id = '${tenant}';
      delete from sales_events where fingerprint like 'e2e-%';
      delete from sales_webhooks where id = '${hook}';`);
  }
});
