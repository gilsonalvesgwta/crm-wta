# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: formularios.spec.ts >> formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial
- Location: e2e/formularios.spec.ts:15:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('cell', { name: 'P2-A' })
Expected: visible
Error: strict mode violation: getByRole('cell', { name: 'P2-A' }) resolved to 2 elements:
    1) <td class="max-w-[280px] truncate py-2 pr-3 font-medium">P2-A</td> aka getByRole('cell', { name: 'P2-A', exact: true })
    2) <td class="py-2 text-right">…</td> aka getByRole('cell', { name: 'Ver os leads do anúncio P2-A' })

Call log:
  - Expect "toBeVisible" getByRole('cell', { name: 'P2-A' }) with timeout 5000ms
  - waiting for getByRole('cell', { name: 'P2-A' })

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
        - link "Campanhas" [ref=e47] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=e51] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=e56] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=e60] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=e63]:
        - link "Plataforma" [ref=e64] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=e69] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=e73] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=e77]: versão dev
    - generic [ref=e78]:
      - banner [ref=e79]:
        - 'button "Avisos: 4 não lidos" [ref=e81]':
          - generic [aria-hidden] [ref=e85]: "4"
        - generic [ref=e86]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=e88]: GA
      - main [ref=e89]:
        - generic [ref=e90]:
          - generic [ref=e91]:
            - link "Formulários" [ref=e92] [cursor=pointer]:
              - /url: /formularios
            - generic [ref=e95]:
              - generic [ref=e96]:
                - heading "Consultoria de Consórcio — Servocar No ar" [level=1] [ref=e97]:
                  - generic [ref=e98]:
                    - text: Consultoria de Consórcio — Servocar
                    - generic [ref=e99]: No ar
                - generic [ref=e100]: Publicado em 10/12/2026, 14:03
              - generic [ref=e101]:
                - button "Pausar" [ref=e102]
                - group [ref=e106]:
                  - generic "Mais" [ref=e107] [cursor=pointer]
          - status [ref=e112]: "Publicado: as alterações já valem no link."
          - tablist "Seções do formulário" [ref=e113]:
            - tab "Editar formulário" [ref=e114]
            - tab "Destino no CRM" [ref=e115]
            - tab "Integrações" [ref=e116]
            - tab "Compartilhar" [ref=e117]
            - tab "Respostas" [ref=e118]
            - tab "Análise" [active] [selected] [ref=e119]
          - generic [ref=e120]:
            - generic [ref=e121]:
              - generic [ref=e123]:
                - heading "Análise" [level=2] [ref=e124]
                - generic [ref=e125]: Funil, desistência por pergunta e qual anúncio traz lead qualificado.
              - generic [ref=e127]:
                - group "Período rápido" [ref=e128]:
                  - button "7 dias" [ref=e129]
                  - button "30 dias" [ref=e130]
                  - button "90 dias" [ref=e131]
                - generic [ref=e132]:
                  - text: De
                  - textbox "De" [ref=e133]: 2026-11-11
                - generic [ref=e134]:
                  - text: Até
                  - textbox "Até" [ref=e135]: 2026-12-10
            - generic [ref=e136]:
              - generic [ref=e137]:
                - generic [ref=e138]: Visitas
                - generic [ref=e139]: "1"
              - generic [ref=e140]:
                - generic [ref=e141]: Iniciaram
                - generic [ref=e142]: "1"
                - generic [ref=e143]: 100% das visitas
              - generic [ref=e144]:
                - generic [ref=e145]: Leads
                - generic [ref=e146]: "1"
                - generic [ref=e147]: 100% de quem iniciou
              - generic [ref=e148]:
                - generic [ref=e149]: Qualificados
                - generic [ref=e150]: "0"
                - generic [ref=e151]: 0% dos leads
              - generic [ref=e152]:
                - generic [ref=e153]: Concluíram
                - generic [ref=e154]: "0"
                - generic [ref=e155]: 0% de quem iniciou
              - generic [ref=e156]:
                - generic [ref=e157]: Agendaram
                - generic [ref=e158]: "0"
                - generic [ref=e159]: — dos qualificados
            - generic [ref=e160]:
              - heading "Por dia" [level=2] [ref=e163]
              - figure [ref=e165]:
                - 'img "Por dia: 1 visitas, 1 leads e 0 qualificados no período" [ref=e166]':
                  - 'generic "2026-11-11: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-12: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-13: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-14: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-15: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-16: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-17: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-18: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-19: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-20: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-21: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-22: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-23: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-24: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-25: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-26: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-27: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-28: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-29: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-11-30: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-01: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-02: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-03: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-04: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-05: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-06: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-07: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-08: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-09: 0 visitas, 0 leads, 0 qualificados"'
                  - 'generic "2026-12-10: 1 visitas, 1 leads, 0 qualificados" [ref=e167]'
                  - generic [ref=e169]: 11/11
                  - generic [ref=e170]: 14/11
                  - generic [ref=e171]: 17/11
                  - generic [ref=e172]: 20/11
                  - generic [ref=e173]: 23/11
                  - generic [ref=e174]: 26/11
                  - generic [ref=e175]: 29/11
                  - generic [ref=e176]: 02/12
                  - generic [ref=e177]: 05/12
                  - generic [ref=e178]: 08/12
                  - generic [ref=e179]: máx. 1
                - generic [ref=e180]:
                  - generic [ref=e181]: Visitas
                  - generic [ref=e183]: Leads
                  - generic [ref=e185]: Qualificados
            - generic [ref=e187]:
              - generic [ref=e189]:
                - heading "De onde vêm os melhores leads" [level=2] [ref=e190]
                - generic [ref=e191]: Compare promessas e anúncios pela taxa de qualificação, não só pelo volume.
              - generic [ref=e192]:
                - tablist "Agrupar por" [ref=e193]:
                  - tab "Anúncio" [selected] [ref=e194]
                  - tab "Campanha" [ref=e195]
                  - tab "Conjunto" [ref=e196]
                  - tab "Origem" [ref=e197]
                  - tab "Aparelho" [ref=e198]
                  - tab "Estado" [ref=e199]
                - table [ref=e201]:
                  - rowgroup [ref=e202]:
                    - row [ref=e203]:
                      - columnheader "Anúncio" [ref=e204]
                      - columnheader "Iniciaram" [ref=e205]
                      - columnheader "Leads" [ref=e206]
                      - columnheader "Qualificados" [ref=e207]
                      - columnheader "% qualif." [ref=e208]
                      - columnheader "Agendaram" [ref=e209]
                      - columnheader "Concluíram" [ref=e210]
                      - columnheader "Ações" [ref=e211]
                  - rowgroup [ref=e213]:
                    - row [ref=e214]:
                      - cell "P2-A" [ref=e215]
                      - cell "1" [ref=e216]
                      - cell "1" [ref=e217]
                      - cell "0" [ref=e218]
                      - cell "0%" [ref=e219]
                      - cell "0" [ref=e220]
                      - cell "0" [ref=e221]
                      - cell [ref=e222]:
                        - button "Ver os leads do anúncio P2-A" [ref=e223]: Ver leads
            - generic [ref=e224]:
              - generic [ref=e226]:
                - heading "Funil por pergunta" [level=2] [ref=e227]
                - generic [ref=e228]: Quantas pessoas chegaram em cada pergunta. Quedas grandes indicam perguntas para revisar.
              - list [ref=e230]:
                - listitem [ref=e231]:
                  - generic "Para começar, como podemos falar com você?" [ref=e232]:
                    - generic [ref=e233]: "1."
                    - text: Para começar, como podemos falar com você?
                  - generic [ref=e236]: 1 · 100%
                - listitem [ref=e237]:
                  - generic "Qual é o seu principal objetivo hoje?" [ref=e238]:
                    - generic [ref=e239]: "2."
                    - text: Qual é o seu principal objetivo hoje?
                  - generic [ref=e242]: 1 · 100%
                - listitem [ref=e243]:
                  - generic "Em quanto tempo pretende começar?" [ref=e244]:
                    - generic [ref=e245]: "3."
                    - text: Em quanto tempo pretende começar?
                  - generic [ref=e248]: 1 · 100%
                - listitem [ref=e249]:
                  - generic "Qual valor de patrimônio você quer construir?" [ref=e250]:
                    - generic [ref=e251]: "4."
                    - text: Qual valor de patrimônio você quer construir?
                  - generic [ref=e253]:
                    - text: 0 · 0%
                    - generic [ref=e254]: −100% aqui
                - listitem [ref=e255]:
                  - generic "Qual parcela mensal caberia no seu planejamento?" [ref=e256]:
                    - generic [ref=e257]: "5."
                    - text: Qual parcela mensal caberia no seu planejamento?
                  - generic [ref=e259]: 0 · 0%
                - listitem [ref=e260]:
                  - generic "Você tem algum valor guardado que poderia usar para acelerar seu plano?" [ref=e261]:
                    - generic [ref=e262]: "6."
                    - text: Você tem algum valor guardado que poderia usar para acelerar seu plano?
                  - generic [ref=e264]: 0 · 0%
                - listitem [ref=e265]:
                  - generic "Você já teve consórcio?" [ref=e266]:
                    - generic [ref=e267]: "7."
                    - text: Você já teve consórcio?
                  - generic [ref=e269]: 0 · 0%
                - listitem [ref=e270]:
                  - generic "Em qual estado você mora?" [ref=e271]:
                    - generic [ref=e272]: "8."
                    - text: Em qual estado você mora?
                  - generic [ref=e274]: 0 · 0%
                - listitem [ref=e275]:
                  - generic "Quem decide junto com você?" [ref=e276]:
                    - generic [ref=e277]: "9."
                    - text: Quem decide junto com você?
                  - generic [ref=e279]: 0 · 0%
            - region [ref=e280]:
              - heading "Como as pessoas responderam" [level=2] [ref=e281]
              - generic [ref=e283]:
                - heading "Qual é o seu principal objetivo hoje?" [level=2] [ref=e286]
                - list [ref=e288]:
                  - listitem [ref=e289]:
                    - generic "Comprar meu imóvel e sair do aluguel" [ref=e290]
                    - generic [ref=e293]: 1 · 100%
                  - listitem [ref=e294]:
                    - generic "Ter renda de aluguel / me aposentar com imóveis" [ref=e295]
                    - generic [ref=e297]: 0 · 0%
                  - listitem [ref=e298]:
                    - generic "Multiplicar o patrimônio que eu já possuo" [ref=e299]
                    - generic [ref=e301]: 0 · 0%
                  - listitem [ref=e302]:
                    - generic "Ter uma estratégia para investir um capital que está parado" [ref=e303]
                    - generic [ref=e305]: 0 · 0%
                  - listitem [ref=e306]:
                    - generic "Levantar capital com os imóveis que já possuo" [ref=e307]
                    - generic [ref=e309]: 0 · 0%
```

# Test source

```ts
  4   | 
  5   | test.describe.configure({ mode: 'serial' });
  6   | 
  7   | /** As telas do formulário entram com animação (opacidade): espera terminar antes de medir o contraste. */
  8   | async function settled(p: Page) {
  9   |   await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  10  | }
  11  | 
  12  | // Configuração exportada do WTA Forms (o formulário "Consultoria de Consórcio" que está no ar).
  13  | const EXPORT = fileURLToPath(new URL('../../api/test/fixtures/wta-forms/consultoria-consorcio.json', import.meta.url));
  14  | 
  15  | test('formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial', async ({ page, browser }) => {
  16  |   test.setTimeout(120_000);
  17  |   await loginAdmin(page);
  18  |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Formulários' }).click();
  19  |   await expect(page.getByRole('heading', { name: 'Formulários', level: 1 })).toBeVisible();
  20  |   await page.getByLabel('Arquivo do WTA Forms (.json)').setInputFiles(EXPORT);
  21  |   await expect(page.getByRole('status').filter({ hasText: 'importado como rascunho' })).toBeVisible();
  22  |   await expectAccessible(page);
  23  | 
  24  |   await page.getByRole('link', { name: 'Consultoria de Consórcio — Servocar' }).click();
  25  |   await expect(page.getByText('Rascunho', { exact: true })).toBeVisible();
  26  | 
  27  |   // Editor: muda a pergunta, o rascunho é salvo sozinho e a pré-visualização mostra na hora.
  28  |   const preview = page.frameLocator('iframe[title="Pré-visualização do formulário"]');
  29  |   await expect(preview.getByRole('heading', { name: /Sua estratégia personalizada/ })).toBeVisible();
  30  |   await page.getByRole('navigation', { name: 'Perguntas do formulário' }).getByRole('button', { name: /Qual é o seu principal objetivo/ }).click();
  31  |   const title = page.getByLabel('Pergunta', { exact: true });
  32  |   await title.fill('Qual é o seu principal objetivo hoje?');
  33  |   await expect(page.getByText('Rascunho salvo')).toBeVisible();
  34  |   await expect(preview.getByRole('heading', { name: 'Qual é o seu principal objetivo hoje?' })).toBeVisible();
  35  |   await page.waitForTimeout(900); // animação da tela na pré-visualização
  36  |   await expectAccessible(page);
  37  |   await shot(page, '63-formulario-editor');
  38  |   await page.getByRole('tab', { name: 'Qualificação' }).click();
  39  |   await expect(page.getByRole('region', { name: 'Simulador' })).toBeVisible();
  40  |   await page.getByRole('tab', { name: 'Telas finais' }).click();
  41  |   await expect(page.getByRole('navigation', { name: 'Telas finais' })).toContainText('Agendamento (qualificado)');
  42  |   await page.getByRole('tab', { name: 'Design' }).click();
  43  |   await expect(page.getByRole('button', { name: /Noite dourada/ })).toHaveAttribute('aria-pressed', 'true');
  44  |   await page.getByRole('tab', { name: 'Rastreamento' }).click();
  45  |   await expect(page.getByLabel('ID do Pixel', { exact: true })).toBeVisible();
  46  | 
  47  |   await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  48  |   await expect(page.getByText('No ar', { exact: true })).toBeVisible();
  49  |   await page.getByRole('tab', { name: 'Compartilhar' }).click();
  50  |   const link = (await page.locator('code').first().innerText()).trim();
  51  |   expect(link).toMatch(/^https:\/\/f\.wtatech\.com\.br\/[a-z0-9-]+\/consultoria-consorcio$/);
  52  |   await expectAccessible(page);
  53  |   await shot(page, '61-formularios-crm');
  54  | 
  55  |   // Integrações: API de Conversões e webhooks (n8n, Make, Zapier) com histórico de envios.
  56  |   await page.getByRole('tab', { name: 'Integrações' }).click();
  57  |   await expect(page.getByLabel('Token da API de Conversões (opcional)')).toBeVisible();
  58  |   await page.getByRole('button', { name: 'Adicionar webhook' }).click();
  59  |   await page.getByRole('button', { name: 'n8n', exact: true }).click();
  60  |   await expect(page.getByRole('region', { name: 'Webhook n8n' })).toBeVisible();
  61  |   await expect(page.getByText('Nenhum envio ainda.')).toBeVisible();
  62  |   await expectAccessible(page);
  63  |   await shot(page, '64-formulario-integracoes');
  64  | 
  65  |   // Quem responde: a página pública (no ar fica em f.wtatech.com.br; aqui, pelo mesmo caminho na API).
  66  |   const visitor = await browser.newContext();
  67  |   const p = await visitor.newPage();
  68  |   await p.goto(`/api/p/page${new URL(link).pathname}?utm_source=facebook&utm_content=P2-A`);
  69  |   await expect(p.getByRole('heading', { name: /Sua estratégia personalizada/ })).toBeVisible();
  70  |   await settled(p);
  71  |   await expectAccessible(p);
  72  |   await p.getByRole('button', { name: /Montar minha estratégia patrimonial/ }).click();
  73  |   await expect(p.getByRole('heading', { name: 'Para começar, como podemos falar com você?' })).toBeVisible();
  74  |   await p.getByLabel('Nome completo').fill('Maria Teste');
  75  |   await p.getByLabel('WhatsApp com DDD').fill('+55 (48) 98888-7777');
  76  |   await expect(p.getByLabel('WhatsApp com DDD')).toHaveValue('(48) 98888-7777');
  77  |   await settled(p);
  78  |   await expectAccessible(p);
  79  |   await shot(p, '62-formulario-publico');
  80  |   await p.getByRole('button', { name: /Continuar/ }).click();
  81  |   await expect(p.getByRole('heading', { name: 'Qual é o seu principal objetivo hoje?' })).toBeVisible();
  82  |   await p.getByRole('radio', { name: /Comprar meu imóvel/ }).click();
  83  |   await expect(p.getByRole('heading', { name: 'Em quanto tempo pretende começar?' })).toBeVisible();
  84  |   await visitor.close();
  85  | 
  86  |   // A resposta parcial já está no CRM, com o anúncio de origem.
  87  |   await page.getByRole('tab', { name: 'Respostas' }).click();
  88  |   const row = page.getByRole('row').filter({ hasText: 'Maria Teste' });
  89  |   await expect(row).toContainText('Parou no meio');
  90  |   await expect(row).toContainText('(48) 98888-7777');
  91  |   await expect(row).toContainText('P2-A');
  92  | 
  93  |   // Detalhe da resposta e análise do formulário.
  94  |   await row.getByRole('button', { name: 'Maria Teste' }).click();
  95  |   const dlg = page.getByRole('dialog', { name: 'Maria Teste' });
  96  |   await expect(dlg.getByText('Comprar meu imóvel e sair do aluguel')).toBeVisible();
  97  |   await expect(dlg.getByRole('heading', { name: 'Linha do tempo' })).toBeVisible();
  98  |   await expectAccessible(page);
  99  |   await shot(page, '65-formulario-resposta');
  100 |   await dlg.getByRole('button', { name: 'Fechar' }).click();
  101 |   await expect(page.getByRole('link', { name: /Exportar planilha/ })).toHaveAttribute('href', /export\.csv\?filter=all/);
  102 |   await page.getByRole('tab', { name: 'Análise' }).click();
  103 |   await expect(page.getByRole('heading', { name: 'Funil por pergunta' })).toBeVisible();
> 104 |   await expect(page.getByRole('cell', { name: 'P2-A' })).toBeVisible();
      |                                                          ^ Error: expect(locator).toBeVisible() failed
  105 |   await expectAccessible(page);
  106 |   await shot(page, '66-formulario-analise');
  107 | });
  108 | 
```