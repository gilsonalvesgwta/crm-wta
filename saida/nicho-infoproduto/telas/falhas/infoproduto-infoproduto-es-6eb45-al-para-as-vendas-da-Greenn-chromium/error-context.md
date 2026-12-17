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

Locator: getByText('Faturamento líquido')
Expected: visible
Error: strict mode violation: getByText('Faturamento líquido') resolved to 2 elements:
    1) <p class="text-[13px] font-medium text-muted">Faturamento líquido</p> aka getByRole('region', { name: 'Resumo do período' }).getByText('Faturamento líquido')
    2) <span class="inline-flex items-center gap-1.5">…</span> aka locator('span').filter({ hasText: 'Faturamento líquido' })

Call log:
  - Expect "toBeVisible" getByText('Faturamento líquido') with timeout 5000ms
  - waiting for getByText('Faturamento líquido')

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - alert [ref=e2]: CRM WTA
  - generic [ref=e3]:
    - navigation "Menu principal" [ref=e4]:
      - img "WTA" [ref=e6]
      - generic [ref=e7]:
        - paragraph [ref=e8]: Trabalho
        - link "Início" [active] [ref=e9] [cursor=pointer]:
          - /url: /inicio
        - link "Conversas" [ref=e13] [cursor=pointer]:
          - /url: /conversas
        - link "Negócios" [ref=e17] [cursor=pointer]:
          - /url: /negocios
        - link "Pós-venda" [ref=e23] [cursor=pointer]:
          - /url: /pos-venda
        - link "Leads" [ref=e26] [cursor=pointer]:
          - /url: /leads
        - link "Contatos" [ref=e30] [cursor=pointer]:
          - /url: /contatos
        - link "Organizações" [ref=e36] [cursor=pointer]:
          - /url: /organizacoes
        - link "Automações" [ref=e40] [cursor=pointer]:
          - /url: /automacoes
        - link "Formulários" [ref=e43] [cursor=pointer]:
          - /url: /formularios
        - link "Webinários" [ref=e47] [cursor=pointer]:
          - /url: /webinarios
        - link "Campanhas" [ref=e51] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=e55] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=e60] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=e64] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=e67]:
        - link "Plataforma" [ref=e68] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=e73] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=e77] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=e81]: versão dev
    - generic [ref=e82]:
      - banner [ref=e83]:
        - 'button "Avisos: 4 não lidos" [ref=e85]':
          - generic [aria-hidden] [ref=e89]: "4"
        - generic [ref=e90]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=e92]: GA
      - main [ref=e93]:
        - generic [ref=e94]:
          - generic [ref=e96]:
            - heading "Olá, Gilson" [level=1] [ref=e97]
            - paragraph [ref=e98]: WTA Gestão e Automações · quinta-feira, 17 de dezembro
          - group "Visão do painel" [ref=e99]:
            - button "Vendas" [pressed] [ref=e100]
            - button "Visão comercial" [ref=e101]
            - button "Indicadores comerciais" [ref=e102]
            - button "Operação de atendimento" [ref=e103]
            - button "KPIs" [ref=e104]
          - generic [ref=e105]:
            - generic [ref=e106]:
              - group "Período" [ref=e107]:
                - button "Hoje" [ref=e108]
                - button "7 dias" [ref=e109]
                - button "30 dias" [pressed] [ref=e110]
                - button "Este mês" [ref=e111]
                - button "Mês passado" [ref=e112]
                - button "90 dias" [ref=e113]
              - combobox "Produto" [ref=e114]:
                - option "Todos os produtos" [selected]
                - option "Louvor Fácil"
                - option "Planilha de Repertório"
            - region "Resumo do período" [ref=e115]:
              - generic [ref=e116]:
                - paragraph [ref=e117]: Faturamento líquido
                - paragraph [ref=e118]: R$ 224,00
                - generic [ref=e119]:
                  - generic [ref=e120]: sem comparação
                  - generic [ref=e121]: Bruto R$ 421,00 · reembolsado R$ 197,00
                - paragraph [ref=e122]: O que ficou das vendas do período depois de tirar reembolsos e contestações.
              - generic [ref=e123]:
                - paragraph [ref=e125]: Pedidos
                - paragraph [ref=e130]: "2"
                - generic [ref=e131]:
                  - generic [ref=e132]: sem comparação
                  - generic [ref=e133]: 3 vendas · 2 compradores
                - paragraph [ref=e134]: Compras do mesmo cliente em até 30 min (produto + order bump + upsell) contam como um pedido.
              - generic [ref=e135]:
                - paragraph [ref=e137]: Ticket médio
                - paragraph [ref=e142]: R$ 210,50
                - generic [ref=e143]: sem comparação
                - paragraph [ref=e145]: Faturamento bruto dividido pelo número de pedidos.
            - region "Indicadores" [ref=e146]:
              - generic [ref=e147]:
                - paragraph [ref=e149]: Order bump
                - paragraph [ref=e155]: 0%
                - generic [ref=e156]:
                  - generic [ref=e157]: sem comparação
                  - generic [ref=e158]: 0 de 2 pedidos
                - paragraph [ref=e159]: Dos pedidos com o produto principal, quantos levaram o order bump junto.
              - generic [ref=e160]:
                - paragraph [ref=e162]: Upsell
                - paragraph [ref=e168]: 0%
                - generic [ref=e169]:
                  - generic [ref=e170]: sem comparação
                  - generic [ref=e171]: 0 pedidos
                - paragraph [ref=e172]: Dos pedidos com o produto principal, quantos compraram o upsell ou downsell.
              - generic [ref=e173]:
                - paragraph [ref=e175]: Reembolso
                - paragraph [ref=e180]: 33,3%
                - generic [ref=e181]:
                  - generic [ref=e182]: sem comparação
                  - generic [ref=e183]: 1 reembolsos · 0 contestações
                - paragraph [ref=e184]: Das vendas do período, quantas foram devolvidas ou contestadas no cartão.
              - generic [ref=e185]:
                - paragraph [ref=e187]: ROAS
                - paragraph [ref=e192]: —
                - generic [ref=e193]: sem investimento lançado
                - paragraph [ref=e195]: Lance o investimento em anúncios no fim da página para ver o retorno e o custo por pedido.
            - generic [ref=e196]:
              - generic [ref=e197]:
                - generic [ref=e199]:
                  - heading "Faturamento por dia" [level=2] [ref=e200]
                  - generic [ref=e201]: Passe o mouse numa barra para ver o dia.
                - generic [ref=e203]:
                  - generic [ref=e204]:
                    - generic [ref=e205]: Faturamento líquido
                    - generic [ref=e207]: Reembolsado
                  - generic [aria-hidden] [ref=e243]:
                    - generic [ref=e244]: 18/11
                    - generic [ref=e247]: 21/11
                    - generic [ref=e250]: 24/11
                    - generic [ref=e253]: 27/11
                    - generic [ref=e256]: 30/11
                    - generic [ref=e259]: 03/12
                    - generic [ref=e262]: 06/12
                    - generic [ref=e265]: 09/12
                    - generic [ref=e268]: 12/12
                    - generic [ref=e271]: 15/12
                  - table [ref=e274]:
                    - caption [ref=e275]: Faturamento por dia
                    - rowgroup [ref=e276]:
                      - row [ref=e277]:
                        - columnheader "Dia" [ref=e278]
                        - columnheader "Líquido" [ref=e279]
                        - columnheader "Bruto" [ref=e280]
                        - columnheader "Vendas" [ref=e281]
                        - columnheader "Investimento" [ref=e282]
                    - rowgroup [ref=e283]:
                      - row [ref=e284]:
                        - cell "18/11" [ref=e285]
                        - cell "R$ 0,00" [ref=e286]
                        - cell "R$ 0,00" [ref=e287]
                        - cell "0" [ref=e288]
                        - cell "R$ 0,00" [ref=e289]
                      - row [ref=e290]:
                        - cell "19/11" [ref=e291]
                        - cell "R$ 0,00" [ref=e292]
                        - cell "R$ 0,00" [ref=e293]
                        - cell "0" [ref=e294]
                        - cell "R$ 0,00" [ref=e295]
                      - row [ref=e296]:
                        - cell "20/11" [ref=e297]
                        - cell "R$ 0,00" [ref=e298]
                        - cell "R$ 0,00" [ref=e299]
                        - cell "0" [ref=e300]
                        - cell "R$ 0,00" [ref=e301]
                      - row [ref=e302]:
                        - cell "21/11" [ref=e303]
                        - cell "R$ 0,00" [ref=e304]
                        - cell "R$ 0,00" [ref=e305]
                        - cell "0" [ref=e306]
                        - cell "R$ 0,00" [ref=e307]
                      - row [ref=e308]:
                        - cell "22/11" [ref=e309]
                        - cell "R$ 0,00" [ref=e310]
                        - cell "R$ 0,00" [ref=e311]
                        - cell "0" [ref=e312]
                        - cell "R$ 0,00" [ref=e313]
                      - row [ref=e314]:
                        - cell "23/11" [ref=e315]
                        - cell "R$ 0,00" [ref=e316]
                        - cell "R$ 0,00" [ref=e317]
                        - cell "0" [ref=e318]
                        - cell "R$ 0,00" [ref=e319]
                      - row [ref=e320]:
                        - cell "24/11" [ref=e321]
                        - cell "R$ 0,00" [ref=e322]
                        - cell "R$ 0,00" [ref=e323]
                        - cell "0" [ref=e324]
                        - cell "R$ 0,00" [ref=e325]
                      - row [ref=e326]:
                        - cell "25/11" [ref=e327]
                        - cell "R$ 0,00" [ref=e328]
                        - cell "R$ 0,00" [ref=e329]
                        - cell "0" [ref=e330]
                        - cell "R$ 0,00" [ref=e331]
                      - row [ref=e332]:
                        - cell "26/11" [ref=e333]
                        - cell "R$ 0,00" [ref=e334]
                        - cell "R$ 0,00" [ref=e335]
                        - cell "0" [ref=e336]
                        - cell "R$ 0,00" [ref=e337]
                      - row [ref=e338]:
                        - cell "27/11" [ref=e339]
                        - cell "R$ 0,00" [ref=e340]
                        - cell "R$ 0,00" [ref=e341]
                        - cell "0" [ref=e342]
                        - cell "R$ 0,00" [ref=e343]
                      - row [ref=e344]:
                        - cell "28/11" [ref=e345]
                        - cell "R$ 0,00" [ref=e346]
                        - cell "R$ 0,00" [ref=e347]
                        - cell "0" [ref=e348]
                        - cell "R$ 0,00" [ref=e349]
                      - row [ref=e350]:
                        - cell "29/11" [ref=e351]
                        - cell "R$ 0,00" [ref=e352]
                        - cell "R$ 0,00" [ref=e353]
                        - cell "0" [ref=e354]
                        - cell "R$ 0,00" [ref=e355]
                      - row [ref=e356]:
                        - cell "30/11" [ref=e357]
                        - cell "R$ 0,00" [ref=e358]
                        - cell "R$ 0,00" [ref=e359]
                        - cell "0" [ref=e360]
                        - cell "R$ 0,00" [ref=e361]
                      - row [ref=e362]:
                        - cell "01/12" [ref=e363]
                        - cell "R$ 0,00" [ref=e364]
                        - cell "R$ 0,00" [ref=e365]
                        - cell "0" [ref=e366]
                        - cell "R$ 0,00" [ref=e367]
                      - row [ref=e368]:
                        - cell "02/12" [ref=e369]
                        - cell "R$ 0,00" [ref=e370]
                        - cell "R$ 0,00" [ref=e371]
                        - cell "0" [ref=e372]
                        - cell "R$ 0,00" [ref=e373]
                      - row [ref=e374]:
                        - cell "03/12" [ref=e375]
                        - cell "R$ 0,00" [ref=e376]
                        - cell "R$ 0,00" [ref=e377]
                        - cell "0" [ref=e378]
                        - cell "R$ 0,00" [ref=e379]
                      - row [ref=e380]:
                        - cell "04/12" [ref=e381]
                        - cell "R$ 0,00" [ref=e382]
                        - cell "R$ 0,00" [ref=e383]
                        - cell "0" [ref=e384]
                        - cell "R$ 0,00" [ref=e385]
                      - row [ref=e386]:
                        - cell "05/12" [ref=e387]
                        - cell "R$ 0,00" [ref=e388]
                        - cell "R$ 0,00" [ref=e389]
                        - cell "0" [ref=e390]
                        - cell "R$ 0,00" [ref=e391]
                      - row [ref=e392]:
                        - cell "06/12" [ref=e393]
                        - cell "R$ 0,00" [ref=e394]
                        - cell "R$ 0,00" [ref=e395]
                        - cell "0" [ref=e396]
                        - cell "R$ 0,00" [ref=e397]
                      - row [ref=e398]:
                        - cell "07/12" [ref=e399]
                        - cell "R$ 0,00" [ref=e400]
                        - cell "R$ 0,00" [ref=e401]
                        - cell "0" [ref=e402]
                        - cell "R$ 0,00" [ref=e403]
                      - row [ref=e404]:
                        - cell "08/12" [ref=e405]
                        - cell "R$ 0,00" [ref=e406]
                        - cell "R$ 0,00" [ref=e407]
                        - cell "0" [ref=e408]
                        - cell "R$ 0,00" [ref=e409]
                      - row [ref=e410]:
                        - cell "09/12" [ref=e411]
                        - cell "R$ 0,00" [ref=e412]
                        - cell "R$ 0,00" [ref=e413]
                        - cell "0" [ref=e414]
                        - cell "R$ 0,00" [ref=e415]
                      - row [ref=e416]:
                        - cell "10/12" [ref=e417]
                        - cell "R$ 0,00" [ref=e418]
                        - cell "R$ 0,00" [ref=e419]
                        - cell "0" [ref=e420]
                        - cell "R$ 0,00" [ref=e421]
                      - row [ref=e422]:
                        - cell "11/12" [ref=e423]
                        - cell "R$ 0,00" [ref=e424]
                        - cell "R$ 0,00" [ref=e425]
                        - cell "0" [ref=e426]
                        - cell "R$ 0,00" [ref=e427]
                      - row [ref=e428]:
                        - cell "12/12" [ref=e429]
                        - cell "R$ 0,00" [ref=e430]
                        - cell "R$ 0,00" [ref=e431]
                        - cell "0" [ref=e432]
                        - cell "R$ 0,00" [ref=e433]
                      - row [ref=e434]:
                        - cell "13/12" [ref=e435]
                        - cell "R$ 0,00" [ref=e436]
                        - cell "R$ 0,00" [ref=e437]
                        - cell "0" [ref=e438]
                        - cell "R$ 0,00" [ref=e439]
                      - row [ref=e440]:
                        - cell "14/12" [ref=e441]
                        - cell "R$ 0,00" [ref=e442]
                        - cell "R$ 0,00" [ref=e443]
                        - cell "0" [ref=e444]
                        - cell "R$ 0,00" [ref=e445]
                      - row [ref=e446]:
                        - cell "15/12" [ref=e447]
                        - cell "R$ 224,00" [ref=e448]
                        - cell "R$ 224,00" [ref=e449]
                        - cell "2" [ref=e450]
                        - cell "R$ 0,00" [ref=e451]
                      - row [ref=e452]:
                        - cell "16/12" [ref=e453]
                        - cell "R$ 0,00" [ref=e454]
                        - cell "R$ 197,00" [ref=e455]
                        - cell "1" [ref=e456]
                        - cell "R$ 0,00" [ref=e457]
                      - row [ref=e458]:
                        - cell "17/12" [ref=e459]
                        - cell "R$ 0,00" [ref=e460]
                        - cell "R$ 0,00" [ref=e461]
                        - cell "0" [ref=e462]
                        - cell "R$ 0,00" [ref=e463]
              - generic [ref=e464]:
                - generic [ref=e466]:
                  - heading "De onde vêm as vendas" [level=2] [ref=e467]
                  - generic [ref=e468]: Pelo histórico de cada comprador no CRM.
                - list [ref=e470]:
                  - listitem [ref=e471]:
                    - generic [ref=e472]:
                      - generic "Clicou num anúncio de “Enviar mensagem” e comprou depois." [ref=e473]: Anúncio → WhatsApp
                      - generic [ref=e478]: 0%
                    - generic [ref=e480]: 0 vendas · R$ 0,00
                  - listitem [ref=e481]:
                    - generic [ref=e482]:
                      - generic "Conversou com vocês no WhatsApp antes de comprar." [ref=e483]: Conversa no WhatsApp
                      - generic [ref=e487]: 0%
                    - generic [ref=e489]: 0 vendas · R$ 0,00
                  - listitem [ref=e490]:
                    - generic [ref=e491]:
                      - generic "Comprou direto pelo checkout, sem conversa antes." [ref=e492]: Página de vendas
                      - generic [ref=e500]: 100%
                    - generic [ref=e503]: 3 vendas · R$ 421,00
            - generic [ref=e504]:
              - generic [ref=e505]:
                - generic [ref=e506]:
                  - heading "Produtos" [level=2] [ref=e507]
                  - generic [ref=e508]: Diga o papel de cada produto para separar o principal do order bump e do upsell.
                - generic [ref=e509]: Produto principal 100%
              - generic [ref=e515]:
                - paragraph [ref=e516]: Todos estão como “Produto principal”. Marque qual é order bump e qual é upsell para ver as taxas de aceitação.
                - table [ref=e518]:
                  - rowgroup [ref=e519]:
                    - row [ref=e520]:
                      - columnheader "Produto" [ref=e521]
                      - columnheader "Papel" [ref=e522]
                      - columnheader "Vendas" [ref=e523]
                      - columnheader "Faturamento" [ref=e524]
                      - columnheader "Reembolsos" [ref=e525]
                  - rowgroup [ref=e526]:
                    - row [ref=e527]:
                      - 'cell "Louvor Fácil #777" [ref=e528]':
                        - text: Louvor Fácil
                        - generic [ref=e529]: "#777"
                      - cell "Produto principal" [ref=e530]:
                        - combobox "Papel de Louvor Fácil" [ref=e531]:
                          - option "Produto principal" [selected]
                          - option "Order bump"
                          - option "Upsell"
                          - option "Downsell"
                      - cell "2" [ref=e532]
                      - cell "R$ 394,00" [ref=e533]
                      - cell "1" [ref=e534]
                    - row [ref=e535]:
                      - 'cell "Planilha de Repertório #888" [ref=e536]':
                        - text: Planilha de Repertório
                        - generic [ref=e537]: "#888"
                      - cell "Produto principal" [ref=e538]:
                        - combobox "Papel de Planilha de Repertório" [ref=e539]:
                          - option "Produto principal" [selected]
                          - option "Order bump"
                          - option "Upsell"
                          - option "Downsell"
                      - cell "1" [ref=e540]
                      - cell "R$ 27,00" [ref=e541]
                      - cell "0" [ref=e542]
            - generic [ref=e543]:
              - generic [ref=e544]:
                - generic [ref=e546]:
                  - heading "Pagamentos" [level=2] [ref=e547]
                  - generic [ref=e548]: Pedidos gerados (pagos, aguardando ou recusados) e quantos viraram dinheiro.
                - list [ref=e550]:
                  - listitem [ref=e551]:
                    - generic [ref=e552]:
                      - generic [ref=e553]: Cartão de crédito
                      - generic [ref=e554]: 100% pagos
                    - generic [ref=e557]: 2 de 2 · R$ 224,00
                  - listitem [ref=e558]:
                    - generic [ref=e559]:
                      - generic [ref=e560]: Pix
                      - generic [ref=e561]: 50% pagos
                    - generic [ref=e564]: 1 de 2 · R$ 197,00
              - generic [ref=e565]:
                - generic [ref=e566]:
                  - paragraph [ref=e568]: Carrinho abandonado
                  - paragraph [ref=e573]: "0"
                  - generic [ref=e574]: 0 compraram depois (—)
                  - paragraph [ref=e576]: Quem começou a compra e não terminou. Ótimo público para chamar no WhatsApp.
                - generic [ref=e577]:
                  - paragraph [ref=e579]: Compradores
                  - paragraph [ref=e586]: "2"
                  - generic [ref=e587]: sem comparação
                  - paragraph [ref=e589]: Pessoas diferentes que compraram no período.
            - generic [ref=e590]:
              - generic [ref=e591]:
                - generic [ref=e592]:
                  - heading "Investimento em anúncios" [level=2] [ref=e593]
                  - generic [ref=e594]: Lançamentos que tocam o período de 18/11/2026 a 17/12/2026.
                - generic [ref=e595]:
                  - button "Importar da Meta" [ref=e596]
                  - button "Lançar investimento" [ref=e600]
              - paragraph [ref=e604]: Nenhum investimento no período. Lance o gasto de cada plataforma (valor e período) ou importe da Meta.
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
> 28 |     await expect(page.getByText('Faturamento líquido')).toBeVisible();
     |                                                         ^ Error: expect(locator).toBeVisible() failed
  29 |     const resumo = page.getByRole('region', { name: 'Resumo do período' });
  30 |     await expect(resumo).toContainText(/R\$\s?224,00/); // 197 + 27 + 197 − 197 reembolsado
  31 |     await expect(resumo).toContainText(/Bruto R\$\s?421,00/);
  32 |     // A planilha vira order bump: 1 de 2 pedidos com o curso levou junto.
  33 |     await page.getByLabel('Papel de Planilha de Repertório').selectOption('order_bump');
  34 |     const ind = page.getByRole('region', { name: 'Indicadores' });
  35 |     await expect(ind).toContainText('50%');
  36 |     await expect(ind).toContainText('1 de 2 pedidos');
  37 |     await expect(page.getByText('Pix', { exact: true })).toBeVisible();
  38 |     await expectAccessible(page);
  39 |     await shot(page, '60-painel-infoproduto');
  40 | 
  41 |     // A visão comercial continua numa aba.
  42 |     await page.getByRole('button', { name: 'Visão comercial' }).click();
  43 |     await expect(page.getByText('Em negociação')).toBeVisible();
  44 |   } finally {
  45 |     sql(`update tenants set niche = 'consorcio' where id = '${tenant}';
  46 |       delete from sales_products where tenant_id = '${tenant}';
  47 |       delete from sales_events where fingerprint like 'e2e-%';
  48 |       delete from sales_webhooks where id = '${hook}';`);
  49 |   }
  50 | });
  51 | 
```