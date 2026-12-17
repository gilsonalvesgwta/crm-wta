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

Locator: getByRole('region', { name: 'Resumo do período' }).getByText('Faturamento líquido')
Expected: visible
Error: strict mode violation: getByRole('region', { name: 'Resumo do período' }).getByText('Faturamento líquido') resolved to 2 elements:
    1) <p class="text-[13px] font-medium text-muted">Faturamento líquido</p> aka getByRole('region', { name: 'Resumo do período' }).getByText('Faturamento líquido', { exact: true })
    2) <p class="text-[12px] leading-snug text-muted">Líquido = faturamento líquido − anúncios. Bruto =…</p> aka getByText('Líquido = faturamento líquido')

Call log:
  - Expect "toBeVisible" getByRole('region', { name: 'Resumo do período' }).getByText('Faturamento líquido') with timeout 5000ms
  - waiting for getByRole('region', { name: 'Resumo do período' }).getByText('Faturamento líquido')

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
                - paragraph [ref=e125]: Investimento em anúncios
                - paragraph [ref=e130]: R$ 0,00
                - generic [ref=e131]: nada lançado no período
                - paragraph [ref=e133]: Quanto foi gasto em anúncios no período (lance no fim da página ou conecte a conta de anúncios).
              - generic [ref=e134]:
                - paragraph [ref=e136]: Lucro líquido
                - paragraph [ref=e141]: R$ 224,00
                - generic [ref=e142]:
                  - generic [ref=e143]: sem comparação
                  - generic [ref=e144]: Lucro bruto R$ 421,00
                - paragraph [ref=e145]: Líquido = faturamento líquido − anúncios. Bruto = faturamento bruto − anúncios. Taxas da Greenn e impostos não entram.
            - region "Indicadores" [ref=e146]:
              - generic [ref=e147]:
                - paragraph [ref=e149]: Pedidos
                - paragraph [ref=e154]: "2"
                - generic [ref=e155]:
                  - generic [ref=e156]: sem comparação
                  - generic [ref=e157]: 3 vendas · 2 compradores
                - paragraph [ref=e158]: Compras do mesmo cliente em até 30 min (produto + order bump + upsell) contam como um pedido.
              - generic [ref=e159]:
                - paragraph [ref=e161]: Ticket médio
                - paragraph [ref=e166]: R$ 210,50
                - generic [ref=e167]: sem comparação
                - paragraph [ref=e169]: Faturamento bruto dividido pelo número de pedidos.
              - generic [ref=e170]:
                - paragraph [ref=e172]: ROAS
                - paragraph [ref=e177]: —
                - generic [ref=e178]: sem investimento lançado
                - paragraph [ref=e180]: Lance o investimento em anúncios no fim da página para ver o retorno e o custo por pedido.
              - generic [ref=e181]:
                - paragraph [ref=e183]: Reembolso
                - paragraph [ref=e188]: 33,3%
                - generic [ref=e189]:
                  - generic [ref=e190]: sem comparação
                  - generic [ref=e191]: 1 reembolsos · 0 contestações
                - paragraph [ref=e192]: Das vendas do período, quantas foram devolvidas ou contestadas no cartão.
            - region "Ofertas e clientes" [ref=e193]:
              - generic [ref=e194]:
                - paragraph [ref=e196]: Order bump
                - paragraph [ref=e202]: 0%
                - generic [ref=e203]:
                  - generic [ref=e204]: sem comparação
                  - generic [ref=e205]: 0 de 2 pedidos
                - paragraph [ref=e206]: Dos pedidos com o produto principal, quantos levaram o order bump junto.
              - generic [ref=e207]:
                - paragraph [ref=e209]: Upsell
                - paragraph [ref=e215]: 0%
                - generic [ref=e216]:
                  - generic [ref=e217]: sem comparação
                  - generic [ref=e218]: 0 pedidos
                - paragraph [ref=e219]: Dos pedidos com o produto principal, quantos compraram o upsell ou downsell.
              - generic [ref=e220]:
                - paragraph [ref=e222]: CAC (custo por cliente)
                - paragraph [ref=e229]: —
                - generic [ref=e230]: sem investimento lançado
                - paragraph [ref=e232]: Investimento em anúncios dividido pelo número de clientes que compraram no período.
              - generic [ref=e233]:
                - paragraph [ref=e235]: Carrinho abandonado
                - paragraph [ref=e240]: "0"
                - generic [ref=e241]: 0 compraram depois (—)
                - paragraph [ref=e243]: Quem começou a compra e não terminou. Ótimo público para chamar no WhatsApp.
            - generic [ref=e244]:
              - generic [ref=e245]:
                - generic [ref=e247]:
                  - heading "Faturamento por dia" [level=2] [ref=e248]
                  - generic [ref=e249]: Passe o mouse numa barra para ver o dia.
                - generic [ref=e251]:
                  - generic [ref=e252]:
                    - generic [ref=e253]: Faturamento líquido
                    - generic [ref=e255]: Reembolsado
                  - generic [aria-hidden] [ref=e291]:
                    - generic [ref=e292]: 18/11
                    - generic [ref=e295]: 21/11
                    - generic [ref=e298]: 24/11
                    - generic [ref=e301]: 27/11
                    - generic [ref=e304]: 30/11
                    - generic [ref=e307]: 03/12
                    - generic [ref=e310]: 06/12
                    - generic [ref=e313]: 09/12
                    - generic [ref=e316]: 12/12
                    - generic [ref=e319]: 15/12
                  - table [ref=e322]:
                    - caption [ref=e323]: Faturamento por dia
                    - rowgroup [ref=e324]:
                      - row [ref=e325]:
                        - columnheader "Dia" [ref=e326]
                        - columnheader "Líquido" [ref=e327]
                        - columnheader "Bruto" [ref=e328]
                        - columnheader "Vendas" [ref=e329]
                        - columnheader "Investimento" [ref=e330]
                    - rowgroup [ref=e331]:
                      - row [ref=e332]:
                        - cell "18/11" [ref=e333]
                        - cell "R$ 0,00" [ref=e334]
                        - cell "R$ 0,00" [ref=e335]
                        - cell "0" [ref=e336]
                        - cell "R$ 0,00" [ref=e337]
                      - row [ref=e338]:
                        - cell "19/11" [ref=e339]
                        - cell "R$ 0,00" [ref=e340]
                        - cell "R$ 0,00" [ref=e341]
                        - cell "0" [ref=e342]
                        - cell "R$ 0,00" [ref=e343]
                      - row [ref=e344]:
                        - cell "20/11" [ref=e345]
                        - cell "R$ 0,00" [ref=e346]
                        - cell "R$ 0,00" [ref=e347]
                        - cell "0" [ref=e348]
                        - cell "R$ 0,00" [ref=e349]
                      - row [ref=e350]:
                        - cell "21/11" [ref=e351]
                        - cell "R$ 0,00" [ref=e352]
                        - cell "R$ 0,00" [ref=e353]
                        - cell "0" [ref=e354]
                        - cell "R$ 0,00" [ref=e355]
                      - row [ref=e356]:
                        - cell "22/11" [ref=e357]
                        - cell "R$ 0,00" [ref=e358]
                        - cell "R$ 0,00" [ref=e359]
                        - cell "0" [ref=e360]
                        - cell "R$ 0,00" [ref=e361]
                      - row [ref=e362]:
                        - cell "23/11" [ref=e363]
                        - cell "R$ 0,00" [ref=e364]
                        - cell "R$ 0,00" [ref=e365]
                        - cell "0" [ref=e366]
                        - cell "R$ 0,00" [ref=e367]
                      - row [ref=e368]:
                        - cell "24/11" [ref=e369]
                        - cell "R$ 0,00" [ref=e370]
                        - cell "R$ 0,00" [ref=e371]
                        - cell "0" [ref=e372]
                        - cell "R$ 0,00" [ref=e373]
                      - row [ref=e374]:
                        - cell "25/11" [ref=e375]
                        - cell "R$ 0,00" [ref=e376]
                        - cell "R$ 0,00" [ref=e377]
                        - cell "0" [ref=e378]
                        - cell "R$ 0,00" [ref=e379]
                      - row [ref=e380]:
                        - cell "26/11" [ref=e381]
                        - cell "R$ 0,00" [ref=e382]
                        - cell "R$ 0,00" [ref=e383]
                        - cell "0" [ref=e384]
                        - cell "R$ 0,00" [ref=e385]
                      - row [ref=e386]:
                        - cell "27/11" [ref=e387]
                        - cell "R$ 0,00" [ref=e388]
                        - cell "R$ 0,00" [ref=e389]
                        - cell "0" [ref=e390]
                        - cell "R$ 0,00" [ref=e391]
                      - row [ref=e392]:
                        - cell "28/11" [ref=e393]
                        - cell "R$ 0,00" [ref=e394]
                        - cell "R$ 0,00" [ref=e395]
                        - cell "0" [ref=e396]
                        - cell "R$ 0,00" [ref=e397]
                      - row [ref=e398]:
                        - cell "29/11" [ref=e399]
                        - cell "R$ 0,00" [ref=e400]
                        - cell "R$ 0,00" [ref=e401]
                        - cell "0" [ref=e402]
                        - cell "R$ 0,00" [ref=e403]
                      - row [ref=e404]:
                        - cell "30/11" [ref=e405]
                        - cell "R$ 0,00" [ref=e406]
                        - cell "R$ 0,00" [ref=e407]
                        - cell "0" [ref=e408]
                        - cell "R$ 0,00" [ref=e409]
                      - row [ref=e410]:
                        - cell "01/12" [ref=e411]
                        - cell "R$ 0,00" [ref=e412]
                        - cell "R$ 0,00" [ref=e413]
                        - cell "0" [ref=e414]
                        - cell "R$ 0,00" [ref=e415]
                      - row [ref=e416]:
                        - cell "02/12" [ref=e417]
                        - cell "R$ 0,00" [ref=e418]
                        - cell "R$ 0,00" [ref=e419]
                        - cell "0" [ref=e420]
                        - cell "R$ 0,00" [ref=e421]
                      - row [ref=e422]:
                        - cell "03/12" [ref=e423]
                        - cell "R$ 0,00" [ref=e424]
                        - cell "R$ 0,00" [ref=e425]
                        - cell "0" [ref=e426]
                        - cell "R$ 0,00" [ref=e427]
                      - row [ref=e428]:
                        - cell "04/12" [ref=e429]
                        - cell "R$ 0,00" [ref=e430]
                        - cell "R$ 0,00" [ref=e431]
                        - cell "0" [ref=e432]
                        - cell "R$ 0,00" [ref=e433]
                      - row [ref=e434]:
                        - cell "05/12" [ref=e435]
                        - cell "R$ 0,00" [ref=e436]
                        - cell "R$ 0,00" [ref=e437]
                        - cell "0" [ref=e438]
                        - cell "R$ 0,00" [ref=e439]
                      - row [ref=e440]:
                        - cell "06/12" [ref=e441]
                        - cell "R$ 0,00" [ref=e442]
                        - cell "R$ 0,00" [ref=e443]
                        - cell "0" [ref=e444]
                        - cell "R$ 0,00" [ref=e445]
                      - row [ref=e446]:
                        - cell "07/12" [ref=e447]
                        - cell "R$ 0,00" [ref=e448]
                        - cell "R$ 0,00" [ref=e449]
                        - cell "0" [ref=e450]
                        - cell "R$ 0,00" [ref=e451]
                      - row [ref=e452]:
                        - cell "08/12" [ref=e453]
                        - cell "R$ 0,00" [ref=e454]
                        - cell "R$ 0,00" [ref=e455]
                        - cell "0" [ref=e456]
                        - cell "R$ 0,00" [ref=e457]
                      - row [ref=e458]:
                        - cell "09/12" [ref=e459]
                        - cell "R$ 0,00" [ref=e460]
                        - cell "R$ 0,00" [ref=e461]
                        - cell "0" [ref=e462]
                        - cell "R$ 0,00" [ref=e463]
                      - row [ref=e464]:
                        - cell "10/12" [ref=e465]
                        - cell "R$ 0,00" [ref=e466]
                        - cell "R$ 0,00" [ref=e467]
                        - cell "0" [ref=e468]
                        - cell "R$ 0,00" [ref=e469]
                      - row [ref=e470]:
                        - cell "11/12" [ref=e471]
                        - cell "R$ 0,00" [ref=e472]
                        - cell "R$ 0,00" [ref=e473]
                        - cell "0" [ref=e474]
                        - cell "R$ 0,00" [ref=e475]
                      - row [ref=e476]:
                        - cell "12/12" [ref=e477]
                        - cell "R$ 0,00" [ref=e478]
                        - cell "R$ 0,00" [ref=e479]
                        - cell "0" [ref=e480]
                        - cell "R$ 0,00" [ref=e481]
                      - row [ref=e482]:
                        - cell "13/12" [ref=e483]
                        - cell "R$ 0,00" [ref=e484]
                        - cell "R$ 0,00" [ref=e485]
                        - cell "0" [ref=e486]
                        - cell "R$ 0,00" [ref=e487]
                      - row [ref=e488]:
                        - cell "14/12" [ref=e489]
                        - cell "R$ 0,00" [ref=e490]
                        - cell "R$ 0,00" [ref=e491]
                        - cell "0" [ref=e492]
                        - cell "R$ 0,00" [ref=e493]
                      - row [ref=e494]:
                        - cell "15/12" [ref=e495]
                        - cell "R$ 224,00" [ref=e496]
                        - cell "R$ 224,00" [ref=e497]
                        - cell "2" [ref=e498]
                        - cell "R$ 0,00" [ref=e499]
                      - row [ref=e500]:
                        - cell "16/12" [ref=e501]
                        - cell "R$ 0,00" [ref=e502]
                        - cell "R$ 197,00" [ref=e503]
                        - cell "1" [ref=e504]
                        - cell "R$ 0,00" [ref=e505]
                      - row [ref=e506]:
                        - cell "17/12" [ref=e507]
                        - cell "R$ 0,00" [ref=e508]
                        - cell "R$ 0,00" [ref=e509]
                        - cell "0" [ref=e510]
                        - cell "R$ 0,00" [ref=e511]
              - generic [ref=e512]:
                - generic [ref=e514]:
                  - heading "De onde vêm as vendas" [level=2] [ref=e515]
                  - generic [ref=e516]: Pelo histórico de cada comprador no CRM.
                - list [ref=e518]:
                  - listitem [ref=e519]:
                    - generic [ref=e520]:
                      - generic "Clicou num anúncio de “Enviar mensagem” e comprou depois." [ref=e521]: Anúncio → WhatsApp
                      - generic [ref=e526]: 0%
                    - generic [ref=e528]: 0 vendas · R$ 0,00
                  - listitem [ref=e529]:
                    - generic [ref=e530]:
                      - generic "Conversou com vocês no WhatsApp antes de comprar." [ref=e531]: Conversa no WhatsApp
                      - generic [ref=e535]: 0%
                    - generic [ref=e537]: 0 vendas · R$ 0,00
                  - listitem [ref=e538]:
                    - generic [ref=e539]:
                      - generic "Comprou direto pelo checkout, sem conversa antes." [ref=e540]: Página de vendas
                      - generic [ref=e548]: 100%
                    - generic [ref=e551]: 3 vendas · R$ 421,00
            - generic [ref=e552]:
              - generic [ref=e553]:
                - generic [ref=e554]:
                  - heading "Produtos" [level=2] [ref=e555]
                  - generic [ref=e556]: Diga o papel de cada produto para separar o principal do order bump e do upsell.
                - generic [ref=e557]: Produto principal 100%
              - generic [ref=e563]:
                - paragraph [ref=e564]: Todos estão como “Produto principal”. Marque qual é order bump e qual é upsell para ver as taxas de aceitação.
                - table [ref=e566]:
                  - rowgroup [ref=e567]:
                    - row [ref=e568]:
                      - columnheader "Produto" [ref=e569]
                      - columnheader "Papel" [ref=e570]
                      - columnheader "Vendas" [ref=e571]
                      - columnheader "Faturamento" [ref=e572]
                      - columnheader "Reembolsos" [ref=e573]
                  - rowgroup [ref=e574]:
                    - row [ref=e575]:
                      - 'cell "Louvor Fácil #777" [ref=e576]':
                        - text: Louvor Fácil
                        - generic [ref=e577]: "#777"
                      - cell "Produto principal" [ref=e578]:
                        - combobox "Papel de Louvor Fácil" [ref=e579]:
                          - option "Produto principal" [selected]
                          - option "Order bump"
                          - option "Upsell"
                          - option "Downsell"
                      - cell "2" [ref=e580]
                      - cell "R$ 394,00" [ref=e581]
                      - cell "1" [ref=e582]
                    - row [ref=e583]:
                      - 'cell "Planilha de Repertório #888" [ref=e584]':
                        - text: Planilha de Repertório
                        - generic [ref=e585]: "#888"
                      - cell "Produto principal" [ref=e586]:
                        - combobox "Papel de Planilha de Repertório" [ref=e587]:
                          - option "Produto principal" [selected]
                          - option "Order bump"
                          - option "Upsell"
                          - option "Downsell"
                      - cell "1" [ref=e588]
                      - cell "R$ 27,00" [ref=e589]
                      - cell "0" [ref=e590]
            - generic [ref=e591]:
              - generic [ref=e592]:
                - generic [ref=e594]:
                  - heading "Pagamentos" [level=2] [ref=e595]
                  - generic [ref=e596]: Pedidos gerados (pagos, aguardando ou recusados) e quantos viraram dinheiro.
                - list [ref=e598]:
                  - listitem [ref=e599]:
                    - generic [ref=e600]:
                      - generic [ref=e601]: Cartão de crédito
                      - generic [ref=e602]: 100% pagos
                    - generic [ref=e605]: 2 de 2 · R$ 224,00
                  - listitem [ref=e606]:
                    - generic [ref=e607]:
                      - generic [ref=e608]: Pix
                      - generic [ref=e609]: 50% pagos
                    - generic [ref=e612]: 1 de 2 · R$ 197,00
              - generic [ref=e613]: "Campanhas (UTM): aparecem aqui quando a Greenn mandar a UTM da venda no aviso."
            - generic [ref=e615]:
              - generic [ref=e616]:
                - generic [ref=e617]:
                  - heading "Investimento em anúncios" [level=2] [ref=e618]
                  - generic [ref=e619]: Lançamentos que tocam o período de 18/11/2026 a 17/12/2026.
                - generic [ref=e620]:
                  - button "Importar da Meta" [ref=e621]
                  - button "Lançar investimento" [ref=e625]
              - paragraph [ref=e629]: Nenhum investimento no período. Lance o gasto de cada plataforma (valor e período) ou importe da Meta.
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
  28 |     const resumo = page.getByRole('region', { name: 'Resumo do período' });
> 29 |     await expect(resumo.getByText('Faturamento líquido')).toBeVisible();
     |                                                           ^ Error: expect(locator).toBeVisible() failed
  30 |     await expect(resumo).toContainText(/R\$\s?224,00/); // 197 + 27 + 197 − 197 reembolsado
  31 |     await expect(resumo).toContainText(/Bruto R\$\s?421,00/);
  32 |     // Sem anúncio lançado: lucro = faturamento (líquido 224, bruto 421).
  33 |     await expect(resumo).toContainText(/Lucro bruto R\$\s?421,00/);
  34 |     // A planilha vira order bump: 1 de 2 pedidos com o curso levou junto.
  35 |     await page.getByLabel('Papel de Planilha de Repertório').selectOption('order_bump');
  36 |     const ind = page.getByRole('region', { name: 'Ofertas e clientes' });
  37 |     await expect(ind).toContainText('50%');
  38 |     await expect(ind).toContainText('1 de 2 pedidos');
  39 |     await expect(page.getByText('Pix', { exact: true })).toBeVisible();
  40 |     await expectAccessible(page);
  41 |     await shot(page, '60-painel-infoproduto');
  42 | 
  43 |     // A visão comercial continua numa aba.
  44 |     await page.getByRole('button', { name: 'Visão comercial' }).click();
  45 |     await expect(page.getByText('Em negociação')).toBeVisible();
  46 |   } finally {
  47 |     sql(`update tenants set niche = 'consorcio' where id = '${tenant}';
  48 |       delete from sales_products where tenant_id = '${tenant}';
  49 |       delete from sales_events where fingerprint like 'e2e-%';
  50 |       delete from sales_webhooks where id = '${hook}';`);
  51 |   }
  52 | });
  53 | 
```