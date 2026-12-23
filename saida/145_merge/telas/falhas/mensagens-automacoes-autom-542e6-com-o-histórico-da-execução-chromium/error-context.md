# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mensagens-automacoes.spec.ts >> automação: contato novo vira tarefa, com o histórico da execução
- Location: e2e/mensagens-automacoes.spec.ts:11:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

  Array [
+   "Agenda",
    "Organizações",
    "Automações",
-   "Agenda",
  ]
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - alert [ref=e2]
  - generic [ref=e3]:
    - navigation "Menu principal" [ref=e4]:
      - img "WTA" [ref=e6]
      - generic [ref=e7]:
        - link "Início" [ref=e9] [cursor=pointer]:
          - /url: /inicio
        - generic [ref=e13]:
          - paragraph [ref=e14]: Atendimento
          - link "Conversas" [ref=e15] [cursor=pointer]:
            - /url: /conversas
          - link "Agenda" [ref=e19] [cursor=pointer]:
            - /url: /agenda
        - generic [ref=e22]:
          - paragraph [ref=e23]: Vendas
          - link "Leads" [ref=e24] [cursor=pointer]:
            - /url: /leads
          - link "Negócios" [ref=e28] [cursor=pointer]:
            - /url: /negocios
          - link "Pós-venda" [ref=e34] [cursor=pointer]:
            - /url: /pos-venda
        - generic [ref=e37]:
          - paragraph [ref=e38]: Clientes
          - link "Contatos" [ref=e39] [cursor=pointer]:
            - /url: /contatos
          - link "Organizações" [ref=e45] [cursor=pointer]:
            - /url: /organizacoes
        - generic [ref=e49]:
          - paragraph [ref=e50]: Marketing
          - link "Campanhas" [ref=e51] [cursor=pointer]:
            - /url: /campanhas
          - link "Formulários" [ref=e55] [cursor=pointer]:
            - /url: /formularios
          - link "Webinários" [ref=e59] [cursor=pointer]:
            - /url: /webinarios
        - generic [ref=e63]:
          - paragraph [ref=e64]: Automação
          - link "Automações" [ref=e65] [cursor=pointer]:
            - /url: /automacoes
          - link "Fluxos de WhatsApp" [ref=e68] [cursor=pointer]:
            - /url: /whatsapp
          - link "Instagram" [ref=e72] [cursor=pointer]:
            - /url: /instagram
      - generic [ref=e77]:
        - link "Plataforma" [ref=e78] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=e83] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=e87] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=e91]: versão dev
    - generic [ref=e92]:
      - banner [ref=e93]:
        - 'button "Avisos: 4 não lidos" [ref=e95]':
          - generic [aria-hidden] [ref=e99]: "4"
        - generic [ref=e100]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=e102]: GA
      - main [ref=e103]:
        - generic [ref=e104]:
          - generic [ref=e105]:
            - generic [ref=e106]:
              - heading "Olá, Gilson" [level=1] [ref=e107]
              - paragraph [ref=e108]: WTA Gestão e Automações · quarta-feira, 23 de dezembro
            - generic [ref=e109]:
              - combobox "Período" [ref=e110]:
                - option "Este mês" [selected]
                - option "Últimos 30 dias"
                - option "Este trimestre"
                - option "Este ano"
              - combobox "Pessoa" [ref=e111]:
                - option "Todas as pessoas" [selected]
                - option "Só eu"
                - option "Rita Campos"
          - group "Visão do painel" [ref=e112]:
            - button "Comercial" [pressed] [ref=e113]
            - button "Indicadores" [ref=e114]
            - button "Atendimento" [ref=e115]
            - button "KPIs" [ref=e116]
            - button "Campanhas e anúncios" [ref=e117]
            - button "Painel do cliente" [ref=e118]
          - region "Indicadores" [ref=e119]:
            - link [ref=e120] [cursor=pointer]:
              - /url: /negocios
              - paragraph [ref=e121]: Em negociação
              - paragraph [ref=e122]: R$ 752,6 mil
              - paragraph [ref=e123]: 4 negócios · ponderado R$ 75,3 mil
            - generic [ref=e124]:
              - paragraph [ref=e125]: Ganho neste mês
              - paragraph [ref=e126]: R$ 18,5 mil
              - paragraph [ref=e127]: 1 negócios · ticket R$ 18,5 mil
            - generic [ref=e128]:
              - paragraph [ref=e129]: Taxa de ganho
              - paragraph [ref=e130]: 100%
              - paragraph [ref=e131]: 1 ganhos e 0 perdidos neste mês
            - link [ref=e132] [cursor=pointer]:
              - /url: /leads
              - paragraph [ref=e133]: Leads neste mês
              - paragraph [ref=e134]: "1"
              - paragraph [ref=e135]: 1 qualificados · conversão 100%
          - generic [ref=e136]:
            - generic [ref=e137]:
              - generic [ref=e138]:
                - generic [ref=e140]:
                  - heading "Funil em aberto" [level=2] [ref=e141]
                  - generic [ref=e142]: Valor e quantidade por etapa, hoje.
                - list [ref=e144]:
                  - listitem [ref=e145]:
                    - generic [ref=e146]: Qualificação
                    - generic [ref=e149]:
                      - text: R$ 752,6 mil
                      - generic [ref=e150]: · 4
                  - listitem [ref=e151]:
                    - generic [ref=e152]: Contato feito
                    - generic [ref=e154]:
                      - text: R$ 0
                      - generic [ref=e155]: · 0
                  - listitem [ref=e156]:
                    - generic [ref=e157]: Proposta
                    - generic [ref=e159]:
                      - text: R$ 0
                      - generic [ref=e160]: · 0
                  - listitem [ref=e161]:
                    - generic [ref=e162]: Negociação
                    - generic [ref=e164]:
                      - text: R$ 0
                      - generic [ref=e165]: · 0
              - generic [ref=e166]:
                - generic [ref=e167]:
                  - generic [ref=e169]:
                    - heading "Leads por origem" [level=2] [ref=e170]
                    - generic [ref=e171]: Neste mês
                  - table [ref=e173]:
                    - rowgroup [ref=e174]:
                      - row [ref=e175]:
                        - columnheader "Origem" [ref=e176]
                        - columnheader "Leads" [ref=e177]
                        - columnheader "Qualificados" [ref=e178]
                    - rowgroup [ref=e179]:
                      - row [ref=e180]:
                        - cell "site" [ref=e181]
                        - cell "1" [ref=e182]
                        - cell "1" [ref=e183]
                - generic [ref=e184]:
                  - generic [ref=e186]:
                    - heading "Motivos de perda" [level=2] [ref=e187]
                    - generic [ref=e188]: Neste mês
                  - paragraph [ref=e190]: Nenhuma perda no período.
            - generic [ref=e191]:
              - generic [ref=e192]:
                - generic [ref=e193]:
                  - heading "Sua agenda hoje" [level=2] [ref=e195]
                  - link "Abrir agenda" [ref=e196] [cursor=pointer]:
                    - /url: /agenda?visao=dia
                - generic [ref=e197]:
                  - generic [ref=e198]:
                    - link "1 atrasadas" [ref=e199] [cursor=pointer]:
                      - /url: /agenda?visao=tarefas&prazo=overdue
                    - generic [ref=e200]: 0 hoje
                  - paragraph [ref=e201]: Nada agendado para hoje.
              - generic [ref=e202]:
                - heading "Segurança da conta" [level=2] [ref=e205]
                - generic [ref=e211]:
                  - paragraph [ref=e212]: Verificação em duas etapas ativa
                  - link "Abrir conta e segurança" [ref=e213] [cursor=pointer]:
                    - /url: /conta
              - generic [ref=e214]:
                - heading "Base de contatos" [level=2] [ref=e217]
                - generic [ref=e218]:
                  - paragraph [ref=e219]: "11"
                  - paragraph [ref=e220]: 11 novos neste mês
```

# Test source

```ts
  1   | import { test, expect, type Page } from '@playwright/test';
  2   | import { expectAccessible, loginAdmin, shot } from './util';
  3   | 
  4   | test.describe.configure({ mode: 'serial' });
  5   | 
  6   | async function openSettings(page: Page, tab: string) {
  7   |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Configurações' }).click();
  8   |   await page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab }).click();
  9   | }
  10  | 
  11  | test('automação: contato novo vira tarefa, com o histórico da execução', async ({ page }) => {
  12  |   test.setTimeout(120_000);
  13  |   await loginAdmin(page);
  14  |   // Automações ficam no menu principal, entre Organizações e Agenda.
  15  |   const nav = page.getByRole('navigation', { name: 'Menu principal' });
  16  |   const labels = await nav.getByRole('link').allInnerTexts();
> 17  |   expect(labels.map((l) => l.trim()).filter((l) => ['Organizações', 'Automações', 'Agenda'].includes(l))).toEqual(['Organizações', 'Automações', 'Agenda']);
      |                                                                                                           ^ Error: expect(received).toEqual(expected) // deep equality
  18  |   await nav.getByRole('link', { name: 'Automações' }).click();
  19  |   await expect(page.getByText('Nenhuma automação ainda.')).toBeVisible();
  20  |   await page.getByRole('button', { name: 'Nova automação' }).click();
  21  |   const d = page.getByRole('dialog', { name: 'Nova automação' });
  22  |   await d.getByLabel('Nome', { exact: true }).fill('Ligar para quem chega');
  23  |   await d.getByLabel('Acontecimento').selectOption({ label: 'Contato novo' });
  24  |   await d.getByLabel('Título da tarefa').fill('Ligar para {{nome}}');
  25  |   await d.getByLabel('Tipo').selectOption({ label: 'Ligação' });
  26  |   await d.getByRole('button', { name: 'Mais uma ação' }).click();
  27  |   await expect(d.getByLabel('Ação 2', { exact: true })).toHaveValue('wait');
  28  |   await d.getByRole('button', { name: 'Tirar a ação 2' }).click();
  29  |   await expectAccessible(page);
  30  |   await shot(page, '50-automacao-editor');
  31  |   await d.getByRole('button', { name: 'Criar automação' }).click();
  32  |   await expect(page.getByText('Automação criada.')).toBeVisible();
  33  |   await expect(page.getByRole('listitem').filter({ hasText: 'Ligar para quem chega' })).toContainText('Ligada');
  34  | 
  35  |   const c = await page.request.post('/api/v1/contacts', { data: { firstName: 'Rafaela', lastName: 'Lima', allowDuplicate: true }, headers: { 'x-crm-request': '1' } });
  36  |   expect(c.status()).toBe(201);
  37  |   const runs = page.getByRole('listitem').filter({ hasText: 'Rafaela Lima' });
  38  |   await expect(async () => {
  39  |     await page.getByRole('button', { name: 'Atualizar' }).click();
  40  |     await expect(runs.first()).toContainText('Concluída', { timeout: 1000 });
  41  |   }).toPass({ timeout: 40_000 });
  42  |   await expect(runs.first()).toContainText('tarefa "Ligar para Rafaela Lima" criada');
  43  |   await expectAccessible(page);
  44  |   await shot(page, '51-automacoes');
  45  | 
  46  |   // Desligar.
  47  |   await page.getByRole('listitem').filter({ hasText: 'Ligar para quem chega' }).first().getByRole('checkbox').click({ timeout: 5000 });
  48  |   await expect(page.getByRole('listitem').filter({ hasText: 'Ligar para quem chega' }).first()).toContainText('Desligada');
  49  |   // Avisar a equipe: escolher pessoas, e-mail extra e anexo.
  50  |   await page.getByRole('button', { name: 'Nova automação' }).click();
  51  |   const n = page.getByRole('dialog', { name: 'Nova automação' });
  52  |   await n.getByLabel('Nome', { exact: true }).fill('Avisar venda');
  53  |   await n.getByLabel('Acontecimento').selectOption({ label: 'Negócio ganho' });
  54  |   await n.getByLabel('Ação 1', { exact: true }).selectOption({ label: 'Avisar a equipe (WhatsApp ou e-mail)' });
  55  |   await n.getByRole('checkbox').first().check();
  56  |   await n.getByLabel('Outros e-mails (opcional)').fill('financeiro@exemplo.com');
  57  |   await n.getByLabel('Anexo do aviso').setInputFiles({ name: 'contrato.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  58  |   await expect(n.getByText('contrato.pdf')).toBeVisible();
  59  |   await expectAccessible(page);
  60  |   await shot(page, '52-avisar-equipe');
  61  |   await n.getByRole('button', { name: 'Criar automação' }).click();
  62  |   // Sem número nem caixa conectados neste teste: a regra pede por onde avisar.
  63  |   await expect(n.getByText(/por onde avisar|Escolha um número|caixa de e-mail/).first()).toBeVisible();
  64  |   await n.getByRole('button', { name: 'Cancelar' }).click();
  65  | });
  66  | 
  67  | test('n8n: chave de API mostrada uma vez, cadastro de contato e negócio pela entrada, revogar', async ({ page, browser }) => {
  68  |   await loginAdmin(page);
  69  |   await openSettings(page, 'API e n8n');
  70  |   await page.getByLabel('Nome da chave').fill('n8n de teste');
  71  |   await page.getByRole('button', { name: 'Criar chave' }).click();
  72  |   await expect(page.getByText('Copie agora: ela não aparece de novo.')).toBeVisible();
  73  |   const key = (await page.locator('code').filter({ hasText: /^crm_/ }).textContent())!.trim();
  74  |   expect(key).toMatch(/^crm_[a-z0-9]{12}_/);
  75  |   await expect(page.getByText(/api\/v1\/inbound/)).toBeVisible();
  76  |   await expectAccessible(page);
  77  |   await shot(page, '52-api-n8n');
  78  | 
  79  |   // O n8n chama sem sessão, só com a chave.
  80  |   const ctx = await browser.newContext();
  81  |   const r = await ctx.request.post('/api/v1/inbound', {
  82  |     headers: { authorization: `Bearer ${key}` },
  83  |     data: { contact: { name: 'Lucas Pereira', email: 'lucas@cliente.test' }, deal: { title: 'Pedido via n8n', value: 900 } },
  84  |   });
  85  |   expect(r.status()).toBe(200);
  86  |   const body = await r.json() as { contactId: string; dealId: string };
  87  |   await page.goto(`/negocios/${body.dealId}`);
  88  |   await expect(page.getByRole('heading', { name: /Pedido via n8n/ })).toBeVisible();
  89  | 
  90  |   await openSettings(page, 'API e n8n');
  91  |   await page.getByRole('button', { name: 'Revogar n8n de teste' }).click();
  92  |   await page.getByRole('dialog').getByRole('button', { name: 'Revogar' }).click();
  93  |   await expect(page.getByRole('listitem').filter({ hasText: 'n8n de teste' })).toContainText('Revogada');
  94  |   const denied = await ctx.request.post('/api/v1/inbound', { headers: { authorization: `Bearer ${key}` }, data: { contact: { name: 'X' } } });
  95  |   expect(denied.status()).toBe(401);
  96  |   await ctx.close();
  97  | });
  98  | 
  99  | test('formulário externo: endereço exclusivo, envio sem chave e campos recebidos na tela', async ({ page }) => {
  100 |   test.setTimeout(90_000);
  101 |   await loginAdmin(page);
  102 |   await openSettings(page, 'Formulários');
  103 |   await page.getByRole('button', { name: 'Novo formulário' }).first().click();
  104 |   const d = page.getByRole('dialog', { name: 'Novo formulário' });
  105 |   await d.getByLabel('Nome do formulário').fill('Página de captura');
  106 |   await expectAccessible(page);
  107 |   await d.getByRole('button', { name: 'Salvar' }).click();
  108 |   const item = page.getByRole('listitem').filter({ hasText: 'Página de captura' });
  109 |   await expect(item).toContainText('Recebendo');
  110 |   const url = (await item.locator('code').innerText()).trim();
  111 |   expect(url).toMatch(/\/api\/v1\/public\/formularios\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{32}$/);
  112 | 
  113 |   // Envio como a ferramenta do formulário faria: sem login e sem chave.
  114 |   const r = await page.request.post(new URL(url).pathname, { form: { nome: 'Lúcia Prado', whatsapp: '11 98888-7777', 'Qual seu objetivo?': 'Imóvel' } });
  115 |   expect(r.status()).toBe(200);
  116 |   await page.reload();
  117 |   await expect(item).toContainText('1 recebido(s)');
```