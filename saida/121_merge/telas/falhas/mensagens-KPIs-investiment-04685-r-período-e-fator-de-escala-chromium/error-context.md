# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mensagens.spec.ts >> KPIs: investimento lançado e importado da Meta, planilha por período e fator de escala
- Location: e2e/mensagens.spec.ts:329:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: 'Importar da Meta' })

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - alert [ref=e2]: Olá, Gilson
  - generic [ref=e3]:
    - navigation "Menu principal" [ref=e4]:
      - img "WTA" [ref=e6]
      - generic [ref=e7]:
        - paragraph [ref=e8]: Trabalho
        - link "Início" [ref=e9] [cursor=pointer]:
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
            - paragraph [ref=e98]: WTA Gestão e Automações · sábado, 19 de dezembro
          - group "Visão do painel" [ref=e99]:
            - button "Visão comercial" [ref=e100]
            - button "Indicadores comerciais" [ref=e101]
            - button "Operação de atendimento" [ref=e102]
            - button "KPIs" [pressed] [ref=e103]
          - generic [ref=e104]:
            - generic [ref=e105]:
              - tablist "Painel do funil"
              - button "+ Novo funil" [ref=e107]
            - generic [ref=e108]:
              - combobox "Período dos KPIs" [ref=e109]:
                - option "Últimos 7 dias"
                - option "Últimos 14 dias"
                - option "Últimos 30 dias" [selected]
                - option "Últimos 60 dias"
                - option "Últimos 90 dias"
                - option "Este mês"
                - option "Mês passado"
                - option "Personalizado"
              - combobox "Agrupar a planilha" [ref=e110]:
                - option "Diário"
                - option "A cada 3 dias"
                - option "Semanal" [selected]
                - option "Quinzenal"
                - option "A cada 30 dias"
              - generic [ref=e111]: 16/11/2026 – 19/12/2026
            - status [ref=e112]:
              - text: "Sem funil, os números misturam tudo: os leads contam"
              - strong [ref=e113]: todo contato novo
              - text: .
              - button "Crie o primeiro funil" [ref=e114]
              - text: "(ex.: \"Tráfego pago\", com a etiqueta dos leads de anúncio)."
            - region [ref=e115]:
              - generic [ref=e116]:
                - heading "Os números da escala" [level=2] [ref=e117]
                - paragraph [ref=e118]: "Custo por reunião realizada, reuniões por venda e ticket médio: com eles, a meta vira investimento."
              - group "Conferir os números" [ref=e119]:
                - generic [ref=e120]: "Conferir o que foi contado:"
                - button "Leads" [ref=e121]
                - button "Prospecções" [ref=e122]
                - button "Reuniões agendadas" [ref=e123]
                - button "Reuniões realizadas" [ref=e124]
                - button "Não compareceram" [ref=e125]
                - button "Vendas" [ref=e126]
              - generic [ref=e127]:
                - generic [ref=e128]:
                  - generic [ref=e130]:
                    - paragraph [ref=e131]: Custo por reunião realizada
                    - generic [ref=e132]: 1 realizada
                  - generic [ref=e138]:
                    - paragraph [ref=e139]: R$ 700,00
                    - paragraph [ref=e140]: "custo por agendada: R$ 175,00"
                  - paragraph [ref=e141]: Investimento em anúncios do período ÷ reuniões realizadas (sem no-show).
                - generic [ref=e142]:
                  - generic [ref=e144]:
                    - paragraph [ref=e145]: Conversão na reunião
                    - generic [ref=e146]: Sem venda na reunião
                  - generic [ref=e152]:
                    - paragraph [ref=e153]: 0,0%
                    - paragraph [ref=e154]: 0 vendas na reunião · 100% contando o follow-up
                  - paragraph [ref=e155]: Vendas fechadas no dia da reunião ÷ reuniões realizadas.
                - generic [ref=e156]:
                  - generic [ref=e158]:
                    - paragraph [ref=e159]: Ticket médio
                    - generic [ref=e160]: 1 venda
                  - generic [ref=e166]:
                    - paragraph [ref=e167]: R$ 18.500,00
                    - paragraph [ref=e168]: faturamento R$ 18.500,00
                  - paragraph [ref=e169]: Faturamento ÷ vendas do período.
                - generic [ref=e170]:
                  - generic [ref=e172]:
                    - paragraph [ref=e173]: Taxa de no-show
                    - generic [ref=e174]: Acima da meta de 20%
                  - generic [ref=e182]:
                    - paragraph [ref=e183]: 50,0%
                    - paragraph [ref=e184]: 1 não compareceu · 0 remarcadas
                  - paragraph [ref=e185]: "Não compareceu ÷ (realizadas + não compareceu). Meta: até 20%."
              - generic [ref=e186]:
                - generic [ref=e187]:
                  - generic [ref=e189]:
                    - paragraph [ref=e190]: Investimento
                    - generic [ref=e191]: Google Ads
                  - generic [ref=e197]:
                    - paragraph [ref=e198]: R$ 700,00
                    - paragraph [ref=e199]: Google Ads R$ 700
                  - paragraph [ref=e200]: Gasto em anúncios lançado ou importado, dividido pelos dias de cada lançamento.
                - generic [ref=e201]:
                  - generic [ref=e203]:
                    - paragraph [ref=e204]: Leads
                    - generic [ref=e205]: Custo por lead R$ 41,18
                  - generic [ref=e211]:
                    - paragraph [ref=e212]: "17"
                    - paragraph [ref=e213]: 13 prospecções (pessoas abordadas)
                  - paragraph [ref=e214]: Contatos e leads novos no período (cada pessoa uma vez). Crie um funil para contar só os leads dele.
                - generic [ref=e215]:
                  - generic [ref=e217]:
                    - paragraph [ref=e218]: Custo por venda
                    - generic [ref=e219]: 1 venda
                  - generic [ref=e228]:
                    - paragraph [ref=e229]: R$ 700,00
                    - paragraph [ref=e230]: 0 na reunião · 0 no follow-up
                  - paragraph [ref=e231]: Investimento ÷ vendas do período (CAC de mídia).
                - generic [ref=e232]:
                  - generic [ref=e234]:
                    - paragraph [ref=e235]: ROAS
                    - generic [ref=e236]: Retorno acima do gasto
                  - generic [ref=e242]:
                    - paragraph [ref=e243]: 26,4x
                    - paragraph [ref=e244]: R$ 18.500,00 de R$ 700,00
                  - paragraph [ref=e245]: Faturamento ÷ investimento em anúncios.
            - generic [ref=e246]:
              - generic [ref=e248]:
                - heading "Funil do período" [level=2] [ref=e249]
                - generic [ref=e250]: Quanto cada etapa pede da anterior.
              - list [ref=e252]:
                - listitem [ref=e253]:
                  - generic [ref=e254]: Leads
                  - generic [ref=e255]: "17"
                  - generic [ref=e256]: custo R$ 41,18
                  - button "Conferir Leads" [ref=e257]: Conferir
                - listitem [ref=e258]:
                  - generic [ref=e259]: Prospecções
                  - generic [ref=e260]: "13"
                  - generic [ref=e261]: pessoas abordadas
                  - button "Conferir Prospecções" [ref=e262]: Conferir
                - listitem [ref=e263]:
                  - generic [ref=e264]: Reuniões agendadas
                  - generic [ref=e265]: "4"
                  - generic [ref=e266]: 24% dos leads · 3,3 prospecções por agendada
                  - button "Conferir Reuniões agendadas" [ref=e267]: Conferir
                - listitem [ref=e268]:
                  - generic [ref=e269]: Reuniões realizadas
                  - generic [ref=e270]: "1"
                  - generic [ref=e271]: no-show 50% (meta até 20%)
                  - button "Conferir Reuniões realizadas" [ref=e272]: Conferir
                - listitem [ref=e273]:
                  - generic [ref=e274]: Vendas
                  - generic [ref=e275]: "1"
                  - generic [ref=e276]: 100% das realizadas
                  - button "Conferir Vendas" [ref=e277]: Conferir
            - generic [ref=e278]:
              - generic [ref=e280]:
                - heading "Fator de escala" [level=2] [ref=e281]
                - generic [ref=e282]: Quanto investir para chegar à meta, com as taxas do período (pode mudar qualquer número).
              - generic [ref=e284]:
                - generic [ref=e285]:
                  - generic [ref=e286]:
                    - generic [ref=e287]: Meta de faturamento (R$)
                    - textbox "Meta de faturamento (R$)" [ref=e289]:
                      - /placeholder: "Ex.: 100.000,00"
                  - generic [ref=e290]:
                    - generic [ref=e291]: Prazo (dias)
                    - textbox "Prazo (dias)" [ref=e293]: "30"
                  - generic [ref=e294]:
                    - generic [ref=e295]: Ticket médio (R$)
                    - textbox "Ticket médio (R$)" [ref=e297]: 18.500,00
                    - paragraph [ref=e298]: Do período
                  - generic [ref=e299]:
                    - generic [ref=e300]: Conversão na reunião (%)
                    - textbox "Conversão na reunião (%)" [ref=e302]: "0"
                    - paragraph [ref=e303]: Vendas na reunião ÷ realizadas
                  - generic [ref=e304]:
                    - generic [ref=e305]: Custo por reunião realizada (R$)
                    - textbox "Custo por reunião realizada (R$)" [ref=e307]: 700,00
                    - paragraph [ref=e308]: Investimento ÷ realizadas
                  - generic [ref=e309]:
                    - generic [ref=e310]: No-show (%)
                    - textbox "No-show (%)" [ref=e312]: "50"
                    - paragraph [ref=e313]: "Meta: até 20%"
                - paragraph [ref=e315]: Informe a meta de faturamento. Ticket, conversão e custo por reunião vêm do período; se o período ainda não tem vendas ou investimento, preencha com os números que vocês usam.
            - generic [ref=e316]:
              - generic [ref=e317]:
                - generic [ref=e318]:
                  - heading "Planilha por período" [level=2] [ref=e319]
                  - generic [ref=e320]: "Semanal: uma linha por período, com o total no fim. Fuso America/Sao_Paulo."
                - generic [ref=e321]:
                  - button "Copiar para planilha" [ref=e322]
                  - button "Baixar CSV" [ref=e326]
              - region "Planilha de KPIs por período" [ref=e331]:
                - table [ref=e332]:
                  - rowgroup [ref=e333]:
                    - row [ref=e334]:
                      - columnheader "Período" [ref=e335]
                      - columnheader "Investimento" [ref=e336]
                      - columnheader "Leads" [ref=e337]
                      - columnheader "Custo/lead" [ref=e338]
                      - columnheader "Prospecções" [ref=e339]
                      - columnheader "Agendadas" [ref=e340]
                      - columnheader "Custo/agendada" [ref=e341]
                      - columnheader "Realizadas" [ref=e342]
                      - columnheader "No-show" [ref=e343]
                      - columnheader "Custo/realizada" [ref=e344]
                      - columnheader "Vendas" [ref=e345]
                      - columnheader "Na reunião" [ref=e346]
                      - columnheader "Conv. reunião" [ref=e347]
                      - columnheader "Faturamento" [ref=e348]
                      - columnheader "Ticket médio" [ref=e349]
                      - columnheader "Custo/venda" [ref=e350]
                      - columnheader "ROAS" [ref=e351]
                  - rowgroup [ref=e352]:
                    - row [ref=e353]:
                      - rowheader "16/11 a 22/11" [ref=e354]
                      - cell "R$ 0,00" [ref=e355]
                      - cell "0" [ref=e356]
                      - cell "—" [ref=e357]
                      - cell "0" [ref=e358]
                      - cell "0" [ref=e359]
                      - cell "—" [ref=e360]
                      - cell "0" [ref=e361]
                      - cell "—" [ref=e362]
                      - cell "—" [ref=e363]
                      - cell "0" [ref=e364]
                      - cell "0" [ref=e365]
                      - cell "—" [ref=e366]
                      - cell "R$ 0,00" [ref=e367]
                      - cell "—" [ref=e368]
                      - cell "—" [ref=e369]
                      - cell "—" [ref=e370]
                    - row [ref=e371]:
                      - rowheader "23/11 a 29/11" [ref=e372]
                      - cell "R$ 0,00" [ref=e373]
                      - cell "0" [ref=e374]
                      - cell "—" [ref=e375]
                      - cell "0" [ref=e376]
                      - cell "0" [ref=e377]
                      - cell "—" [ref=e378]
                      - cell "0" [ref=e379]
                      - cell "—" [ref=e380]
                      - cell "—" [ref=e381]
                      - cell "0" [ref=e382]
                      - cell "0" [ref=e383]
                      - cell "—" [ref=e384]
                      - cell "R$ 0,00" [ref=e385]
                      - cell "—" [ref=e386]
                      - cell "—" [ref=e387]
                      - cell "—" [ref=e388]
                    - row [ref=e389]:
                      - rowheader "30/11 a 06/12" [ref=e390]
                      - cell "R$ 0,00" [ref=e391]
                      - cell "0" [ref=e392]
                      - cell "—" [ref=e393]
                      - cell "0" [ref=e394]
                      - cell "0" [ref=e395]
                      - cell "—" [ref=e396]
                      - cell "0" [ref=e397]
                      - cell "—" [ref=e398]
                      - cell "—" [ref=e399]
                      - cell "0" [ref=e400]
                      - cell "0" [ref=e401]
                      - cell "—" [ref=e402]
                      - cell "R$ 0,00" [ref=e403]
                      - cell "—" [ref=e404]
                      - cell "—" [ref=e405]
                      - cell "—" [ref=e406]
                    - row [ref=e407]:
                      - rowheader "07/12 a 13/12" [ref=e408]
                      - cell "R$ 0,00" [ref=e409]
                      - cell "0" [ref=e410]
                      - cell "—" [ref=e411]
                      - cell "0" [ref=e412]
                      - cell "0" [ref=e413]
                      - cell "—" [ref=e414]
                      - cell "0" [ref=e415]
                      - cell "—" [ref=e416]
                      - cell "—" [ref=e417]
                      - cell "0" [ref=e418]
                      - cell "0" [ref=e419]
                      - cell "—" [ref=e420]
                      - cell "R$ 0,00" [ref=e421]
                      - cell "—" [ref=e422]
                      - cell "—" [ref=e423]
                      - cell "—" [ref=e424]
                    - row [ref=e425]:
                      - rowheader "14/12 a 19/12" [ref=e426]
                      - cell "R$ 700,00" [ref=e427]
                      - cell "17" [ref=e428]
                      - cell "R$ 41,18" [ref=e429]
                      - cell "13" [ref=e430]
                      - cell "4" [ref=e431]
                      - cell "R$ 175,00" [ref=e432]
                      - cell "1" [ref=e433]
                      - cell "1 (50%)" [ref=e434]
                      - cell "R$ 700,00" [ref=e435]
                      - cell "1" [ref=e436]
                      - cell "0" [ref=e437]
                      - cell "0%" [ref=e438]
                      - cell "R$ 18.500,00" [ref=e439]
                      - cell "R$ 18.500,00" [ref=e440]
                      - cell "R$ 700,00" [ref=e441]
                      - cell "26,4x" [ref=e442]
                    - row [ref=e443]:
                      - rowheader "Total" [ref=e444]
                      - cell "R$ 700,00" [ref=e445]
                      - cell "17" [ref=e446]
                      - cell "R$ 41,18" [ref=e447]
                      - cell "13" [ref=e448]
                      - cell "4" [ref=e449]
                      - cell "R$ 175,00" [ref=e450]
                      - cell "1" [ref=e451]
                      - cell "1 (50%)" [ref=e452]
                      - cell "R$ 700,00" [ref=e453]
                      - cell "1" [ref=e454]
                      - cell "0" [ref=e455]
                      - cell "0%" [ref=e456]
                      - cell "R$ 18.500,00" [ref=e457]
                      - cell "R$ 18.500,00" [ref=e458]
                      - cell "R$ 700,00" [ref=e459]
                      - cell "26,4x" [ref=e460]
            - generic [ref=e461]:
              - generic [ref=e462]:
                - generic [ref=e463]:
                  - heading "Investimento em anúncios" [level=2] [ref=e464]
                  - generic [ref=e465]: Lançamentos que tocam o período de 16/11/2026 a 19/12/2026.
                - generic [ref=e466]:
                  - button "Conectar conta da Meta" [ref=e467]
                  - button "Lançar investimento" [ref=e471]
              - region "Lançamentos de investimento" [ref=e475]:
                - table [ref=e476]:
                  - rowgroup [ref=e477]:
                    - row [ref=e478]:
                      - columnheader "Plataforma" [ref=e479]
                      - columnheader "Período" [ref=e480]
                      - columnheader "Origem" [ref=e481]
                      - columnheader "Valor" [ref=e482]
                      - columnheader "Ações" [ref=e483]
                  - rowgroup [ref=e485]:
                    - row [ref=e486]:
                      - cell "Google Ads · Pesquisa consórcio" [ref=e487]:
                        - text: Google Ads
                        - generic [ref=e488]: · Pesquisa consórcio
                      - cell "19/12/2026" [ref=e489]
                      - cell "Lançado por Gilson Alves" [ref=e490]
                      - cell "R$ 700,00" [ref=e491]
                      - cell [ref=e492]:
                        - generic [ref=e493]:
                          - button "Editar Google Ads de 19/12/2026" [ref=e494]
                          - button "Apagar Google Ads de 19/12/2026" [ref=e498]
            - group [ref=e502]:
              - generic "Como os KPIs são calculados" [ref=e503] [cursor=pointer]
```

# Test source

```ts
  251 | 
  252 |   await expect(page.getByText('4. Configurações')).toBeVisible();
  253 |   await page.getByLabel('Ritmo de envio').selectOption('120');
  254 |   await page.getByRole('button', { name: 'Continuar' }).click();
  255 | 
  256 |   await expect(page.getByText('5. Revisão')).toBeVisible();
  257 |   await expect(page.getByText('80%')).toBeVisible();
  258 |   await expectAccessible(page);
  259 |   await shot(page, '50-campanha-revisao');
  260 |   const before = (await fake(page)).sent.length;
  261 |   await page.getByRole('button', { name: 'Enviar agora' }).click();
  262 |   await expect(page.getByRole('heading', { name: /Oferta de outubro/ })).toBeVisible();
  263 |   await expect(page.getByRole('heading', { name: /Oferta de outubro/ })).toContainText('Concluída', { timeout: 60_000 });
  264 |   const sent = (await fake(page)).sent.slice(before);
  265 |   expect(sent.length).toBeGreaterThan(0);
  266 |   const bruno = sent.find((x) => x.body.number === '5531988887766');
  267 |   expect(bruno?.body.text).toBe('Oi Bruno! Temos novidades.\n\nPara não receber mais mensagens, responda SAIR.');
  268 |   await expect(page.getByRole('region', { name: 'Destinatários' }).or(page.getByText('Destinatários'))).toBeVisible();
  269 |   await expectAccessible(page);
  270 |   await shot(page, '51-campanha-relatorio');
  271 |   await page.getByRole('link', { name: 'Campanhas' }).first().click();
  272 |   await expect(page.getByRole('row').filter({ hasText: 'Oferta de outubro' })).toContainText('Concluída');
  273 | });
  274 | 
  275 | test('painel da operação: status agora, tendências, mapa de calor e atendentes', async ({ page }) => {
  276 |   await loginAdmin(page);
  277 |   await page.getByRole('button', { name: 'Operação de atendimento' }).click();
  278 |   await expect(page.getByRole('heading', { name: 'Status da operação agora' })).toBeVisible();
  279 |   await expect(page.getByText('Mensagens recebidas', { exact: true })).toBeVisible();
  280 |   await expect(page.getByText('Conversas sem responsável', { exact: true })).toBeVisible();
  281 |   await expect(page.getByRole('img', { name: 'Conversas por dia' })).toBeVisible();
  282 |   await expect(page.getByRole('region', { name: 'Mapa de calor por dia e hora' })).toBeVisible();
  283 |   await expect(page.getByRole('region', { name: 'Desempenho dos atendentes' })).toContainText('Gilson');
  284 |   await page.getByLabel('Canal', { exact: true }).selectOption('email');
  285 |   await expect(page.getByRole('heading', { name: 'Status da operação agora' })).toBeVisible();
  286 |   await page.getByLabel('Canal', { exact: true }).selectOption('');
  287 |   await expectAccessible(page);
  288 |   await shot(page, '52-painel-operacao');
  289 | });
  290 | 
  291 | test('indicadores comerciais: resultado da call e números de contato, calls e vendas', async ({ page }) => {
  292 |   await loginAdmin(page);
  293 |   const h = { 'x-crm-request': '1' };
  294 |   const c = await page.request.post('/api/v1/contacts', { data: { firstName: 'Otávio', lastName: 'Prado', allowDuplicate: true }, headers: h });
  295 |   const contactId = (await c.json()).id as string;
  296 |   const startsAt = new Date(Date.now() - 2 * 3600_000).toISOString();
  297 |   for (const title of ['Call de diagnóstico', 'Call de retorno']) {
  298 |     expect((await page.request.post('/api/v1/activities', { data: { type: 'call', title, startsAt, contactId }, headers: h })).status()).toBe(201);
  299 |   }
  300 |   // Ao concluir a call pelo contato, o CRM pergunta como foi.
  301 |   await page.goto(`/contatos/${contactId}`);
  302 |   await page.getByRole('button', { name: 'Concluir: Call de diagnóstico' }).click();
  303 |   const how = page.getByRole('group', { name: 'Como foi: Call de diagnóstico' });
  304 |   await expect(how).toBeVisible();
  305 |   await expectAccessible(page);
  306 |   await how.getByRole('button', { name: 'Realizada' }).click();
  307 |   await expect(page.getByRole('button', { name: 'Reabrir: Call de diagnóstico' })).toBeVisible();
  308 |   await page.getByRole('button', { name: 'Concluir: Call de retorno' }).click();
  309 |   await page.getByRole('group', { name: 'Como foi: Call de retorno' }).getByRole('button', { name: 'Não compareceu' }).click();
  310 |   await expect(page.getByText('Não compareceu', { exact: true })).toBeVisible();
  311 | 
  312 |   await page.goto('/inicio');
  313 |   await page.getByRole('button', { name: 'Indicadores comerciais' }).click();
  314 |   await expect(page.getByRole('heading', { name: 'Números do período' })).toBeVisible();
  315 |   for (const t of ['Leads contatados', 'Calls agendadas', 'Calls realizadas', 'Vendas na call', 'Vendas no follow-up', 'Vendas no total']) {
  316 |     await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
  317 |   }
  318 |   await expect(page.getByText(/Comparecimento \d+%/)).toBeVisible();
  319 |   await expect(page.getByRole('region', { name: 'Indicadores por vendedor' })).toContainText('Gilson');
  320 |   await page.getByLabel('Período', { exact: true }).selectOption('14');
  321 |   await expect(page.getByText('(14 dias)')).toBeVisible();
  322 |   await page.getByLabel('Período', { exact: true }).selectOption('custom');
  323 |   await expect(page.getByLabel('Data inicial', { exact: true })).toBeVisible();
  324 |   await page.getByLabel('Período', { exact: true }).selectOption('7');
  325 |   await expectAccessible(page);
  326 |   await shot(page, '53-indicadores-comerciais');
  327 | });
  328 | 
  329 | test('KPIs: investimento lançado e importado da Meta, planilha por período e fator de escala', async ({ page }) => {
  330 |   await loginAdmin(page);
  331 |   await page.getByRole('button', { name: 'KPIs', exact: true }).click();
  332 |   await expect(page.getByRole('heading', { name: 'Os números da escala' })).toBeVisible();
  333 |   for (const t of ['Custo por reunião realizada', 'Conversão na reunião', 'Ticket médio', 'Taxa de no-show', 'Investimento', 'ROAS']) {
  334 |     await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
  335 |   }
  336 | 
  337 |   // Lançar o gasto do Google à mão.
  338 |   await page.getByRole('button', { name: 'Lançar investimento' }).click();
  339 |   const d = page.getByRole('dialog', { name: 'Lançar investimento' });
  340 |   await d.getByLabel('Plataforma').selectOption('google');
  341 |   await d.getByLabel('Descrição (opcional)').fill('Pesquisa consórcio');
  342 |   await d.getByLabel('Valor gasto (R$)').fill('700,00');
  343 |   await expectAccessible(page);
  344 |   await d.getByRole('button', { name: 'Lançar' }).click();
  345 |   const spend = page.getByRole('region', { name: 'Lançamentos de investimento' });
  346 |   await expect(spend).toContainText('Google Ads');
  347 |   await expect(spend).toContainText('R$ 700,00');
  348 |   await expect(page.getByText('Google Ads R$ 700').first()).toBeVisible();
  349 | 
  350 |   // Importar da Meta Ads.
> 351 |   await page.getByRole('button', { name: 'Importar da Meta' }).click();
      |                                                                ^ Error: locator.click: Test timeout of 30000ms exceeded.
  352 |   const m = page.getByRole('dialog', { name: 'Importar gasto da Meta Ads' });
  353 |   await m.getByLabel('Conta de anúncios').fill('act_1234567');
  354 |   await m.getByLabel('Token de acesso (ads_read)').fill('token-e2e');
  355 |   await m.getByRole('button', { name: 'Ligar e importar' }).click();
  356 |   const accs = page.getByRole('list', { name: 'Contas da Meta Ads ligadas' });
  357 |   await expect(accs).toContainText('Anúncios Empresa Teste');
  358 |   await expect(accs).toContainText('Importando');
  359 | 
  360 |   // Planilha diária e fator de escala.
  361 |   await page.getByLabel('Agrupar a planilha').selectOption('1');
  362 |   const sheet = page.getByRole('region', { name: 'Planilha de KPIs por período' });
  363 |   await expect(sheet).toContainText('Total');
  364 |   await expect(sheet).toContainText('R$ 700,00');
  365 |   await page.getByLabel('Meta de faturamento (R$)').fill('100.000,00');
  366 |   await page.getByLabel('Ticket médio (R$)').fill('10.000,00');
  367 |   await page.getByLabel('Conversão na reunião (%)').fill('25');
  368 |   await page.getByLabel('Custo por reunião realizada (R$)').fill('50,00');
  369 |   await page.getByLabel('No-show (%)').fill('20');
  370 |   await expect(page.getByText('4. Investimento necessário')).toBeVisible();
  371 |   await expect(page.getByText('R$ 2.000,00', { exact: true })).toBeVisible();
  372 |   await expectAccessible(page);
  373 |   await shot(page, '54-kpis');
  374 | 
  375 |   // Um painel por funil: aviso até criar o primeiro; cada funil reconhece os seus pela etiqueta.
  376 |   await expect(page.getByText('todo contato novo', { exact: false }).first()).toBeVisible();
  377 |   const h = { 'x-crm-request': '1' };
  378 |   const tag = await (await page.request.post('/api/v1/tags', { data: { name: 'Lead anúncio' }, headers: h })).json() as { id: string };
  379 |   const prosp = await (await page.request.post('/api/v1/tags', { data: { name: 'Prospecção' }, headers: h })).json() as { id: string };
  380 |   for (const [firstName, lastName, t] of [['Lívia', 'Anúncio', tag.id], ['Fornecedor', 'Papelaria', tag.id], ['Paulo', 'Prospectado', prosp.id]]) {
  381 |     expect((await page.request.post('/api/v1/contacts', { data: { firstName, lastName, allowDuplicate: true, tagIds: [t] }, headers: h })).status()).toBe(201);
  382 |   }
  383 |   await page.getByRole('button', { name: '+ Novo funil' }).click();
  384 |   let fd = page.getByRole('dialog', { name: 'Novo funil' });
  385 |   await fd.getByLabel('Nome do funil').fill('Tráfego pago');
  386 |   await fd.getByLabel('Lead anúncio').check();
  387 |   await fd.getByLabel(/Recebe o investimento em anúncios/).check();
  388 |   await expectAccessible(page);
  389 |   await fd.getByRole('button', { name: 'Criar funil' }).click();
  390 |   await expect(page.getByText('todo contato novo', { exact: false })).toHaveCount(0);
  391 |   const funis = page.getByRole('tablist', { name: 'Painel do funil' });
  392 |   await expect(funis.getByRole('tab', { name: /Tráfego pago/ })).toHaveAttribute('aria-selected', 'true');
  393 |   await expect(page.getByRole('region', { name: 'Lançamentos de investimento' })).toContainText('Google Ads');
  394 | 
  395 |   await page.getByRole('button', { name: '+ Novo funil' }).click();
  396 |   fd = page.getByRole('dialog', { name: 'Novo funil' });
  397 |   await fd.getByLabel('Nome do funil').fill('Prospecção ativa');
  398 |   await fd.getByLabel('Prospecção', { exact: true }).check();
  399 |   await fd.getByLabel(/Prospecção lançada pelo vendedor/).check();
  400 |   await fd.getByRole('button', { name: 'Criar funil' }).click();
  401 |   await expect(funis.getByRole('tab', { name: 'Prospecção ativa' })).toHaveAttribute('aria-selected', 'true');
  402 |   await expect(page.getByText('Este funil não recebe o investimento', { exact: false })).toBeVisible();
  403 |   await expect(page.getByRole('heading', { name: 'Prospecção lançada' })).toBeVisible();
  404 | 
  405 |   // O vendedor lança a prospecção do dia no Início.
  406 |   await page.getByRole('button', { name: 'Visão comercial' }).click();
  407 |   const card = page.locator('form', { hasText: 'Prospecção ativa' });
  408 |   await card.getByLabel('Prospecções em Prospecção ativa').fill('30');
  409 |   await card.getByRole('button', { name: 'Salvar' }).click();
  410 |   await expect(card.getByRole('status')).toContainText('Salvo: 30 em hoje');
  411 |   await expectAccessible(page);
  412 |   await shot(page, '56-prospeccao-do-dia');
  413 | 
  414 |   await page.getByRole('button', { name: 'KPIs', exact: true }).click();
  415 |   await funis.getByRole('tab', { name: 'Prospecção ativa' }).click();
  416 |   await expect(page.getByText('30 lançadas pelos vendedores').first()).toBeVisible();
  417 |   await page.getByRole('group', { name: 'Conferir os números' }).getByRole('button', { name: 'Leads' }).click();
  418 |   let chk = page.getByRole('dialog', { name: 'Conferir: Leads' });
  419 |   await expect(chk.getByRole('list', { name: 'Registros de Leads' })).toContainText('Paulo Prospectado');
  420 |   await expect(chk.getByRole('list', { name: 'Registros de Leads' })).not.toContainText('Lívia');
  421 |   await chk.getByRole('button', { name: 'Fechar' }).click();
  422 | 
  423 |   // Tráfego pago: conferir e tirar da conta o que não é lead.
  424 |   await funis.getByRole('tab', { name: /Tráfego pago/ }).click();
  425 |   await page.getByRole('group', { name: 'Conferir os números' }).getByRole('button', { name: 'Leads' }).click();
  426 |   chk = page.getByRole('dialog', { name: 'Conferir: Leads' });
  427 |   const items = chk.getByRole('list', { name: 'Registros de Leads' });
  428 |   await expect(items).toContainText('Lívia Anúncio');
  429 |   await expect(items).toContainText('Fornecedor Papelaria');
  430 |   await expect(items).not.toContainText('Paulo');
  431 |   await expectAccessible(page);
  432 |   await chk.getByRole('button', { name: 'Não contar nos KPIs: Fornecedor Papelaria' }).click();
  433 |   await expect(chk.getByRole('button', { name: 'Voltar a contar: Fornecedor Papelaria' })).toBeVisible();
  434 |   await expect(chk).toContainText('1 fora dos KPIs');
  435 |   await shot(page, '55-kpis-conferir');
  436 | });
  437 | 
  438 | test('ações agendadas: agendar pelo contato e pela conversa, mudar e cancelar', async ({ page }) => {
  439 |   await loginAdmin(page);
  440 |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Contatos' }).click();
  441 |   await page.getByRole('navigation', { name: 'Subopções de contatos' }).getByRole('link', { name: 'Ações agendadas' }).click();
  442 |   await page.getByRole('button', { name: 'Agendar mensagem' }).click();
  443 |   const d = page.getByRole('dialog', { name: 'Agendar mensagem' });
  444 |   await d.getByLabel('Contato').fill('Bruno');
  445 |   await d.getByRole('option', { name: 'Bruno Prospect' }).click();
  446 |   await d.getByLabel('Mensagem').fill('Bruno, passando para lembrar da proposta.');
  447 |   await expectAccessible(page);
  448 |   await d.getByRole('button', { name: 'Agendar' }).click();
  449 |   await expect(page.getByText('Mensagem agendada.')).toBeVisible();
  450 |   const item = page.getByRole('listitem').filter({ hasText: 'Bruno, passando para lembrar' });
  451 |   await expect(item).toContainText('Agendada');
```