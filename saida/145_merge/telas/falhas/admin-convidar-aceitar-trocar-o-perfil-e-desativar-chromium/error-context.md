# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin.spec.ts >> convidar, aceitar, trocar o perfil e desativar
- Location: e2e/admin.spec.ts:14:1

# Error details

```
Error: locator.fill: Error: strict mode violation: getByLabel('E-mail') resolved to 2 elements:
    1) <select class="h-11 w-full rounded-[6px] border border-line-strong bg-surface px-3 text-sm font-medium">…</select> aka getByLabel('SeçãoEmpresa e')
    2) <input value="" id="_r_4_" type="email" class="h-11 rounded-[6px] border bg-surface px-3 text-sm text-ink placeholder:text-muted border-line-strong"/> aka getByRole('textbox', { name: 'E-mail' })

Call log:
  - waiting for getByLabel('E-mail')

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - alert [ref=e2]: CRM WTA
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
        - button "Avisos" [ref=e95]
        - generic [ref=e99]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=e101]: GA
      - main [ref=e102]:
        - generic [ref=e103]:
          - heading "Configurações" [level=1] [ref=e104]
          - generic [ref=e105]:
            - navigation "Seções de configurações" [ref=e106]:
              - generic [ref=e107]:
                - generic [ref=e108]:
                  - paragraph [ref=e109]: Sua empresa
                  - link "Empresa e plano" [ref=e110] [cursor=pointer]:
                    - /url: /configuracoes/empresa
                  - link "Identidade visual" [ref=e111] [cursor=pointer]:
                    - /url: /configuracoes/identidade-visual
                  - link "Domínio próprio" [ref=e112] [cursor=pointer]:
                    - /url: /configuracoes/dominio
                - generic [ref=e113]:
                  - paragraph [ref=e114]: Equipe e acessos
                  - link "Usuários" [active] [ref=e115] [cursor=pointer]:
                    - /url: /configuracoes/usuarios
                  - link "Equipes" [ref=e116] [cursor=pointer]:
                    - /url: /configuracoes/equipes
                  - link "Perfis e permissões" [ref=e117] [cursor=pointer]:
                    - /url: /configuracoes/perfis
                  - link "Distribuição de leads" [ref=e118] [cursor=pointer]:
                    - /url: /configuracoes/distribuicao
                - generic [ref=e119]:
                  - paragraph [ref=e120]: Vendas
                  - link "Funis" [ref=e121] [cursor=pointer]:
                    - /url: /configuracoes/funis
                  - link "Campos" [ref=e122] [cursor=pointer]:
                    - /url: /configuracoes/campos
                  - link "Motivos de ganho e perda" [ref=e123] [cursor=pointer]:
                    - /url: /configuracoes/motivos
                  - link "Produtos" [ref=e124] [cursor=pointer]:
                    - /url: /configuracoes/produtos
                  - link "Etiquetas" [ref=e125] [cursor=pointer]:
                    - /url: /configuracoes/etiquetas
                - generic [ref=e126]:
                  - paragraph [ref=e127]: Canais e integrações
                  - 'link "Canais: WhatsApp, Meta, e-mail e voz" [ref=e128] [cursor=pointer]':
                    - /url: /configuracoes/canais
                  - link "Formulários do site" [ref=e129] [cursor=pointer]:
                    - /url: /configuracoes/formularios
                  - 'link "Integrações: Greenn, Google, API e n8n" [ref=e130] [cursor=pointer]':
                    - /url: /configuracoes/integracoes
                - generic [ref=e131]:
                  - paragraph [ref=e132]: Segurança
                  - link "Auditoria" [ref=e133] [cursor=pointer]:
                    - /url: /configuracoes/auditoria
                  - link "Cópias de segurança" [ref=e134] [cursor=pointer]:
                    - /url: /configuracoes/backup
            - generic [ref=e136]:
              - generic [ref=e137]:
                - generic [ref=e139]:
                  - heading "Convidar pessoa" [level=2] [ref=e140]
                  - generic [ref=e141]: A pessoa recebe um e-mail para criar a conta e entrar nesta empresa.
                - generic [ref=e144]:
                  - generic [ref=e145]:
                    - generic [ref=e146]: E-mail
                    - textbox "E-mail" [ref=e148]
                  - generic [ref=e149]:
                    - generic [ref=e150]: Perfil
                    - combobox "Perfil" [ref=e151]:
                      - option "Administrador"
                      - option "Comercial" [selected]
                      - option "Financeiro"
                      - option "Gestor"
                      - option "Líder de equipe"
                      - option "Marketing"
                      - option "Suporte"
                      - option "Visualizador"
                  - button "Convidar" [disabled] [ref=e152]
              - generic [ref=e153]:
                - generic [ref=e154]:
                  - generic [ref=e155]:
                    - heading "Usuários" [level=2] [ref=e156]
                    - generic [ref=e157]: 2 com acesso ativo
                  - searchbox "Buscar usuários" [ref=e158]
                - table [ref=e161]:
                  - rowgroup [ref=e162]:
                    - row [ref=e163]:
                      - columnheader "Pessoa" [ref=e164]
                      - columnheader "Perfil" [ref=e165]
                      - columnheader "Verificação" [ref=e166]
                      - columnheader "Último acesso" [ref=e167]
                      - columnheader "Ações" [ref=e168]
                  - rowgroup [ref=e170]:
                    - row [ref=e171]:
                      - cell [ref=e172]:
                        - paragraph [ref=e173]: Gilson Alves (você)
                        - paragraph [ref=e174]: dono@wta.test
                        - button "+ WhatsApp para avisos" [ref=e175]
                      - cell "Administrador" [ref=e176]
                      - cell "Ativa" [ref=e177]
                      - cell "23/12/2026, 08:10" [ref=e179]
                      - cell [ref=e180]:
                        - button "Alterar perfil" [ref=e182]
                    - row [ref=e183]:
                      - cell [ref=e184]:
                        - paragraph [ref=e185]: Rita Campos
                        - paragraph [ref=e186]: rita@wta.test
                        - button "+ WhatsApp para avisos" [ref=e187]
                      - cell "Comercial" [ref=e188]
                      - cell "Desligada" [ref=e189]
                      - cell "23/12/2026, 08:09" [ref=e191]
                      - cell [ref=e192]:
                        - generic [ref=e193]:
                          - button "Alterar perfil" [ref=e194]
                          - button "Desativar" [ref=e195]
```

# Test source

```ts
  1   | import { test, expect, type Page } from '@playwright/test';
  2   | import { alertBox, expectAccessible, lastMailTo, linkFrom, loginAdmin, shot } from './util';
  3   | 
  4   | test.describe.configure({ mode: 'serial' });
  5   | 
  6   | const LEO = 'leo@wta.test';
  7   | 
  8   | async function openSettings(page: Page, tab: string) {
  9   |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Configurações' }).click();
  10  |   await page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab }).click();
  11  |   await expect(page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
  12  | }
  13  | 
  14  | test('convidar, aceitar, trocar o perfil e desativar', async ({ page, browser }) => {
  15  |   await loginAdmin(page);
  16  |   await openSettings(page, 'Usuários');
  17  |   await expect(page.getByRole('heading', { name: 'Convidar pessoa' })).toBeVisible();
> 18  |   await page.getByLabel('E-mail').fill(LEO);
      |                                   ^ Error: locator.fill: Error: strict mode violation: getByLabel('E-mail') resolved to 2 elements:
  19  |   await page.getByLabel('Perfil').selectOption({ label: 'Suporte' });
  20  |   await page.getByRole('button', { name: 'Convidar' }).click();
  21  |   await expect(page.getByText(`Convite enviado para ${LEO}`)).toBeVisible();
  22  |   await expect(page.getByRole('heading', { name: 'Convites pendentes' })).toBeVisible();
  23  |   await expectAccessible(page);
  24  |   await shot(page, '10-usuarios');
  25  | 
  26  |   const ctx = await browser.newContext();
  27  |   const leo = await ctx.newPage();
  28  |   await leo.goto(linkFrom(lastMailTo(LEO).text));
  29  |   await leo.getByLabel('Seu nome').fill('Leonardo Prado');
  30  |   await leo.getByLabel('Crie uma senha').fill('senha comprida do leonardo');
  31  |   await leo.getByLabel('Confirme a senha').fill('senha comprida do leonardo');
  32  |   await leo.getByRole('button', { name: 'Criar conta e entrar' }).click();
  33  |   await expect(leo.getByRole('heading', { name: 'Olá, Leonardo' })).toBeVisible();
  34  |   await expect(leo.getByRole('link', { name: 'Configurações' })).toHaveCount(0);
  35  | 
  36  |   await page.reload();
  37  |   const row = page.getByRole('row', { name: /Leonardo Prado/ });
  38  |   await expect(row).toContainText('Suporte');
  39  |   await row.getByRole('button', { name: 'Alterar perfil' }).click();
  40  |   await row.getByLabel('Suporte').uncheck();
  41  |   await row.getByLabel('Comercial').check();
  42  |   await row.getByRole('button', { name: 'Salvar' }).click();
  43  |   await expect(row).toContainText('Comercial');
  44  | 
  45  |   await row.getByRole('button', { name: 'Desativar' }).click();
  46  |   await page.getByRole('dialog').getByRole('button', { name: 'Desativar' }).click();
  47  |   await expect(row).toContainText('Desativado');
  48  | 
  49  |   await leo.reload();
  50  |   await expect(leo).toHaveURL(/\/entrar/);
  51  |   await ctx.close();
  52  | });
  53  | 
  54  | test('equipes: criar e definir as pessoas', async ({ page }) => {
  55  |   await loginAdmin(page);
  56  |   await openSettings(page, 'Equipes');
  57  |   await expect(page.getByText('Nenhuma equipe ainda')).toBeVisible();
  58  |   await page.getByLabel('Nome da equipe').fill('Comercial');
  59  |   await page.getByRole('button', { name: 'Criar equipe' }).click();
  60  |   const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Comercial' }) });
  61  |   await card.getByRole('button', { name: 'Editar' }).click();
  62  |   await card.getByLabel('Gilson Alves').check();
  63  |   await card.getByLabel('Líder').check();
  64  |   await card.getByLabel('Rita Campos').check();
  65  |   await card.getByRole('button', { name: 'Salvar' }).click();
  66  |   await expect(card).toContainText('2 pessoas');
  67  |   await expect(card).toContainText('Líder');
  68  |   await expectAccessible(page);
  69  |   await shot(page, '11-equipes');
  70  | });
  71  | 
  72  | test('perfis: o administrador é protegido; um perfil novo nasce de um modelo', async ({ page }) => {
  73  |   await loginAdmin(page);
  74  |   await openSettings(page, 'Perfis e permissões');
  75  |   await page.getByRole('button', { name: /^Administrador/ }).click();
  76  |   await expect(page.getByText('não pode ser alterado')).toBeVisible();
  77  |   await page.getByRole('button', { name: 'Novo perfil' }).click();
  78  |   await page.getByLabel('Começar a partir de').selectOption({ label: 'Comercial' });
  79  |   await page.getByLabel('Nome do perfil').fill('Pré-vendas');
  80  |   await page.getByLabel('Exportar negócios', { exact: true }).selectOption({ label: 'Toda a empresa' });
  81  |   await page.getByRole('button', { name: 'Salvar perfil' }).click();
  82  |   await expect(page.getByRole('heading', { name: 'Pré-vendas' })).toBeVisible();
  83  |   await expect(page.getByLabel('Ver negócios', { exact: true })).toHaveValue('own');
  84  |   await expect(page.getByLabel('Exportar negócios', { exact: true })).toHaveValue('tenant');
  85  |   await expectAccessible(page);
  86  |   await shot(page, '12-perfis');
  87  | });
  88  | 
  89  | test('identidade visual: recusa cor sem contraste, aplica a nova e restaura', async ({ page }) => {
  90  |   await loginAdmin(page);
  91  |   await openSettings(page, 'Identidade visual');
  92  |   await expectAccessible(page);
  93  |   const hex = page.getByLabel('Cor da marca em hexadecimal');
  94  |   await hex.fill('#F7F7F7');
  95  |   await expect(page.getByText('Essa cor quase não aparece contra o fundo.')).toBeVisible();
  96  |   await page.getByLabel('Nome exibido do produto').fill('Aurora CRM');
  97  |   await hex.fill('#0F766E');
  98  |   await shot(page, '13-identidade-previa');
  99  |   await page.getByRole('button', { name: 'Salvar' }).click();
  100 |   await expect(page.getByText('Identidade visual salva.')).toBeVisible();
  101 |   const primary = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim());
  102 |   expect(await primary()).toBe('#0F766E');
  103 |   await expect(page.getByRole('navigation', { name: 'Menu principal' })).toContainText('Aurora CRM');
  104 | 
  105 |   // O tema vem no primeiro HTML, antes de qualquer script.
  106 |   const html = await (await page.request.get('/inicio')).text();
  107 |   expect(html).toContain('--primary:#0F766E');
  108 |   await page.goto('/inicio');
  109 |   expect(await primary()).toBe('#0F766E');
  110 |   await shot(page, '14-inicio-com-tema');
  111 | 
  112 |   await openSettings(page, 'Identidade visual');
  113 |   await page.getByRole('button', { name: 'Restaurar padrão' }).click();
  114 |   await page.getByRole('dialog').getByRole('button', { name: 'Restaurar' }).click();
  115 |   await expect(page.getByText('Tema padrão restaurado.')).toBeVisible();
  116 |   expect(await primary()).toBe('#FF6600');
  117 | });
  118 | 
```