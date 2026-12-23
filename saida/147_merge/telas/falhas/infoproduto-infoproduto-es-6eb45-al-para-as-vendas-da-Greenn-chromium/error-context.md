# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: infoproduto.spec.ts >> infoproduto: escolher o nicho muda o painel inicial para as vendas da Greenn
- Location: e2e/infoproduto.spec.ts:9:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Resultados das campanhas' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Resultados das campanhas' }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Resultados das campanhas' })

```

```yaml
- alert: Olá, Gilson
- navigation "Menu principal":
  - img "WTA"
  - link "Início":
    - /url: /inicio
  - paragraph: Atendimento
  - link "Conversas":
    - /url: /conversas
  - link "Agenda":
    - /url: /agenda
  - paragraph: Vendas
  - link "Leads":
    - /url: /leads
  - link "Negócios":
    - /url: /negocios
  - link "Pós-venda":
    - /url: /pos-venda
  - paragraph: Clientes
  - link "Contatos":
    - /url: /contatos
  - link "Organizações":
    - /url: /organizacoes
  - paragraph: Marketing
  - link "Campanhas":
    - /url: /campanhas
  - link "Formulários":
    - /url: /formularios
  - link "Webinários":
    - /url: /webinarios
  - paragraph: Automação
  - link "Automações":
    - /url: /automacoes
  - link "Fluxos de WhatsApp":
    - /url: /whatsapp
  - link "Instagram":
    - /url: /instagram
  - link "Plataforma":
    - /url: /plataforma
  - link "Configurações":
    - /url: /configuracoes
  - link "Minha conta":
    - /url: /conta
  - paragraph: versão dev
- banner:
  - 'button "Avisos: 4 não lidos"'
  - text: WTA Gestão e Automações
  - button "Menu de Gilson Alves": GA
- main:
  - heading "Olá, Gilson" [level=1]
  - paragraph: WTA Gestão e Automações · quarta-feira, 23 de dezembro
  - group "Visão do painel":
    - button "Vendas"
    - button "Comercial"
    - button "Indicadores"
    - button "Atendimento"
    - button "KPIs"
    - button "Campanhas e anúncios"
    - button "Painel do cliente" [pressed]
  - paragraph: Painel para o seu cliente
  - paragraph: Monte o painel e crie um link para mandar ao cliente (expert).
  - button "Configurar e compartilhar"
  - alert:
    - paragraph: Erro interno. Tente de novo em instantes.
    - button "Tentar de novo"
```

# Test source

```ts
  1  | import { test, expect, type Page } from '@playwright/test';
  2  | import { expectAccessible, loginAdmin, shot, sql } from './util';
  3  | 
  4  | async function openSettings(page: Page, tab: string) {
  5  |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Configurações' }).click();
  6  |   await page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab }).click();
  7  | }
  8  | 
  9  | test('infoproduto: escolher o nicho muda o painel inicial para as vendas da Greenn', async ({ page }) => {
  10 |   await loginAdmin(page);
  11 |   const tenant = (await (await page.request.get('/api/v1/tenant')).json()).id as string;
  12 |   const hook = '00000000-0000-7000-8000-0000000e2e01';
  13 |   // Vendas de exemplo: curso (principal) + planilha (order bump) da mesma compradora, um curso reembolsado e um Pix pendente.
  14 |   sql(`insert into sales_webhooks (id, tenant_id) values ('${hook}', '${tenant}');
  15 |     insert into sales_events (tenant_id, webhook_id, fingerprint, kind, event_type, status, product_id, product_name, sale_id, amount_cents, method, customer_email, received_at) values
  16 |       ('${tenant}', '${hook}', 'e2e-1', 'greenn.paid', 'sale', 'paid', '777', 'Louvor Fácil', '9001', 19700, 'CREDIT_CARD', 'ana@e2e.test', now() - interval '2 days'),
  17 |       ('${tenant}', '${hook}', 'e2e-2', 'greenn.paid', 'sale', 'paid', '888', 'Planilha de Repertório', '9002', 2700, 'CREDIT_CARD', 'ana@e2e.test', now() - interval '2 days' + interval '1 minute'),
  18 |       ('${tenant}', '${hook}', 'e2e-3', 'greenn.paid', 'sale', 'paid', '777', 'Louvor Fácil', '9003', 19700, 'PIX', 'bia@e2e.test', now() - interval '1 day'),
  19 |       ('${tenant}', '${hook}', 'e2e-4', 'greenn.refunded', 'sale', 'refunded', '777', 'Louvor Fácil', '9003', 19700, 'PIX', 'bia@e2e.test', now() - interval '1 hour'),
  20 |       ('${tenant}', '${hook}', 'e2e-5', 'greenn.waiting_payment', 'sale', 'waiting_payment', '777', 'Louvor Fácil', '9004', 19700, 'PIX', 'caio@e2e.test', now() - interval '3 hours');`);
  21 |   try {
  22 |     await openSettings(page, 'Empresa');
  23 |     await page.getByRole('radio', { name: /Infoproduto/ }).click();
  24 |     await expect(page.getByRole('radio', { name: /Infoproduto/ })).toHaveAttribute('aria-checked', 'true');
  25 | 
  26 |     await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Início' }).click();
  27 |     await expect(page.getByRole('button', { name: 'Vendas', exact: true })).toHaveAttribute('aria-pressed', 'true');
  28 |     // Abre em "Hoje"; os exemplos são dos últimos dias.
  29 |     await expect(page.getByRole('button', { name: 'Hoje', exact: true })).toHaveAttribute('aria-pressed', 'true');
  30 |     await page.getByRole('button', { name: '30 dias' }).click();
  31 |     const resumo = page.getByRole('region', { name: 'Resumo do período' });
  32 |     await expect(resumo.getByText('Faturamento líquido', { exact: true })).toBeVisible();
  33 |     await expect(resumo).toContainText(/R\$\s?224,00/); // 197 + 27 + 197 − 197 reembolsado
  34 |     await expect(resumo).toContainText(/Bruto R\$\s?421,00/);
  35 |     // Sem anúncio lançado: lucro = faturamento (líquido 224, bruto 421).
  36 |     await expect(resumo).toContainText(/Lucro bruto R\$\s?421,00/);
  37 |     // A planilha vira order bump: 1 de 2 pedidos com o curso levou junto.
  38 |     await page.getByLabel('Papel de Planilha de Repertório').selectOption('order_bump');
  39 |     const ind = page.getByRole('region', { name: 'Ofertas e clientes' });
  40 |     await expect(ind).toContainText('50%');
  41 |     await expect(ind).toContainText('1 de 2 pedidos');
  42 |     await expect(page.getByText('Pix', { exact: true })).toBeVisible();
  43 |     await expectAccessible(page);
  44 |     await shot(page, '60-painel-infoproduto');
  45 | 
  46 |     // A visão comercial continua numa aba.
  47 |     await page.getByRole('button', { name: 'Comercial', exact: true }).click();
  48 |     await expect(page.getByText('Em negociação')).toBeVisible();
  49 | 
  50 |     // Funil de campanhas: sem anúncio importado, as vendas aparecem como "sem anúncio identificado".
  51 |     await page.getByRole('button', { name: 'Campanhas e anúncios' }).click();
  52 |     await page.getByRole('button', { name: '30 dias' }).click();
  53 |     await expect(page.getByText('sem anúncio identificado', { exact: false })).toBeVisible();
  54 |     await page.getByRole('button', { name: 'Escolher métricas' }).click();
  55 |     await page.getByLabel('Visualizações de vídeo').check();
  56 |     await expect(page.getByRole('columnheader', { name: 'Visualizações de vídeo' })).toBeVisible();
  57 |     await expectAccessible(page);
  58 |     await shot(page, '61-funil-campanhas');
  59 | 
  60 |     // Painel do cliente: o gestor configura, cria o link e o cliente abre sem login.
  61 |     await page.getByRole('button', { name: 'Painel do cliente' }).click();
> 62 |     await expect(page.getByRole('heading', { name: 'Resultados das campanhas' })).toBeVisible();
     |                                                                                   ^ Error: expect(locator).toBeVisible() failed
  63 |     await expect(page.getByRole('region', { name: 'Resultado financeiro' })).toBeVisible();
  64 |     await expectAccessible(page);
  65 |     await shot(page, '62-painel-do-cliente');
  66 |     await page.getByRole('button', { name: 'Configurar e compartilhar' }).click();
  67 |     await page.getByLabel('Impostos (%)').fill('6');
  68 |     await page.getByRole('checkbox', { name: /Quem compra/ }).uncheck();
  69 |     await page.getByRole('button', { name: 'Salvar painel' }).click();
  70 |     await expect(page.getByText('Painel salvo.', { exact: false })).toBeVisible();
  71 |     await page.getByRole('button', { name: 'Criar link para o cliente' }).click();
  72 |     const link = await page.getByLabel('Link do painel do cliente').inputValue();
  73 |     expect(link).toContain('/relatorio?t=');
  74 |     const visitor = await page.context().browser()!.newContext();
  75 |     const pub = await visitor.newPage();
  76 |     await pub.goto(link);
  77 |     await expect(pub.getByRole('heading', { name: 'Resultados das campanhas' })).toBeVisible();
  78 |     await expect(pub.getByText('Impostos (6%)')).toBeVisible();
  79 |     await expect(pub.getByRole('region', { name: 'Quem compra' })).toHaveCount(0);
  80 |     await expectAccessible(pub);
  81 |     await pub.setViewportSize({ width: 390, height: 844 });
  82 |     await shot(pub, '63-painel-do-cliente-celular');
  83 |     await visitor.close();
  84 |     await page.getByRole('button', { name: 'Desligar link' }).click();
  85 |     await expect(page.getByText('Link desligado.', { exact: false })).toBeVisible();
  86 |   } finally {
  87 |     sql(`update tenants set niche = 'consorcio' where id = '${tenant}';
  88 |       delete from sales_products where tenant_id = '${tenant}';
  89 |       delete from sales_events where fingerprint like 'e2e-%';
  90 |       delete from sales_webhooks where id = '${hook}';`);
  91 |   }
  92 | });
  93 | 
```