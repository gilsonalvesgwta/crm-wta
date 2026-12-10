# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: acesso.spec.ts >> verificação em duas etapas: ativar, sair e entrar com o código
- Location: e2e/acesso.spec.ts:99:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Guarde estes códigos de recuperação em lugar seguro.')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Guarde estes códigos de recuperação em lugar seguro.') with timeout 5000ms
  - waiting for getByText('Guarde estes códigos de recuperação em lugar seguro.')

```

```yaml
- alert
- navigation "Menu principal":
  - img "WTA"
  - paragraph: Trabalho
  - link "Início":
    - /url: /inicio
  - link "Conversas":
    - /url: /conversas
  - link "Negócios":
    - /url: /negocios
  - link "Pós-venda":
    - /url: /pos-venda
  - link "Leads":
    - /url: /leads
  - link "Contatos":
    - /url: /contatos
  - link "Organizações":
    - /url: /organizacoes
  - link "Automações":
    - /url: /automacoes
  - link "Formulários":
    - /url: /formularios
  - link "Campanhas":
    - /url: /campanhas
  - link "Instagram":
    - /url: /instagram
  - link "WhatsApp":
    - /url: /whatsapp
  - link "Agenda":
    - /url: /agenda
  - link "Plataforma":
    - /url: /plataforma
  - link "Configurações":
    - /url: /configuracoes
  - link "Minha conta":
    - /url: /conta
  - paragraph: versão dev
- banner:
  - button "Avisos"
  - text: WTA Gestão e Automações
  - button "Menu de Gilson Alves": GA
- main:
  - heading "Conta e segurança" [level=1]
  - paragraph: Gilson Alves · dono@wta.test
  - heading "Google Agenda" [level=2]
  - text: Os seus compromissos do CRM (reuniões, ligações e visitas) vão para a agenda do Google escolhida, e os eventos dessa agenda entram na sua Agenda do CRM, ocupando o horário (a Agenda do CRM nos formulários não oferece horário ocupado). Eventos do Google não contam nos KPIs.
  - status:
    - text: A integração com o Google ainda não foi ligada no servidor. Quem administra a instalação cria a credencial no Google Cloud (endereço de retorno
    - code: http://localhost:3000/api/v1/google/callback
    - text: ) e coloca GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET na stack.
  - heading "Verificação em duas etapas" [level=2]
  - text: Além da senha, o login pede um código do aplicativo autenticador do celular. Desligada
  - alert: Código incorreto. Confira o aplicativo e tente de novo.
  - list:
    - listitem: Abra o aplicativo autenticador (Google Authenticator, Microsoft Authenticator, 1Password ou outro).
    - listitem: Leia o QR code ou digite a chave.
    - listitem: Informe o código de 6 dígitos que aparecer.
  - img "QR code para o aplicativo autenticador":
    - img
  - paragraph: Chave para digitar
  - code: IV74 FWBJ 367O RTF2 X7YE XT56 2EZ7 QGBZ
  - text: Código de 6 dígitos
  - textbox "Código de 6 dígitos": "846514"
  - button "Ativar"
  - heading "Senha" [level=2]
  - text: Trocar a senha encerra as suas outras sessões abertas. Senha atual
  - textbox "Senha atual"
  - text: Nova senha
  - textbox "Nova senha"
  - paragraph: Pelo menos 10 caracteres. Uma frase longa é mais segura e fácil de lembrar.
  - text: Confirme a nova senha
  - textbox "Confirme a nova senha"
  - button "Trocar senha"
  - heading "Sessões abertas" [level=2]
  - text: Encerre as que você não reconhece.
  - list:
    - listitem:
      - paragraph: Chrome no Windows Esta sessão
      - paragraph: 127.0.0.1 · último acesso 10/12/2026, 19:37
    - listitem:
      - paragraph: Chrome no Windows
      - paragraph: 127.0.0.1 · último acesso 10/12/2026, 19:37
      - button "Encerrar"
    - listitem:
      - paragraph: Chrome no Windows
      - paragraph: 127.0.0.1 · último acesso 10/12/2026, 19:37
      - button "Encerrar"
```

# Test source

```ts
  9   | 
  10  | test.describe.configure({ mode: 'serial' });
  11  | 
  12  | test('a tela de login é acessível, no computador e no celular', async ({ page }) => {
  13  |   await page.goto('/entrar');
  14  |   await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  15  |   await expectAccessible(page);
  16  |   await shot(page, '01-login');
  17  |   await page.setViewportSize({ width: 390, height: 844 });
  18  |   await page.reload();
  19  |   const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  20  |   expect(overflow).toBeLessThanOrEqual(0);
  21  |   await shot(page, '01-login-celular');
  22  | });
  23  | 
  24  | test('senha errada mostra a mensagem e não entra', async ({ page }) => {
  25  |   await login(page, ADMIN_EMAIL, 'senha errada de propósito');
  26  |   await expect(alertBox(page)).toHaveText('E-mail ou senha incorretos.');
  27  |   await expect(page).toHaveURL(/\/entrar/);
  28  | });
  29  | 
  30  | test('sem sessão, a área interna manda para o login e volta depois', async ({ page }) => {
  31  |   await page.goto('/conta');
  32  |   await expect(page).toHaveURL(/\/entrar\?motivo=sessao&voltar=%2Fconta/);
  33  |   await expect(page.getByText('Sua sessão terminou')).toBeVisible();
  34  |   await page.getByLabel('E-mail').fill(ADMIN_EMAIL);
  35  |   await page.getByLabel('Senha', { exact: true }).fill(ADMIN_PASSWORD);
  36  |   await page.getByRole('button', { name: 'Entrar' }).click();
  37  |   await expect(page.getByRole('heading', { name: 'Conta e segurança' })).toBeVisible();
  38  | });
  39  | 
  40  | test('o administrador entra e vê o aviso para ativar a verificação em duas etapas', async ({ page }) => {
  41  |   await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  42  |   await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  43  |   await expect(page.getByText('Ative a verificação em duas etapas para abrir as configurações.')).toBeVisible();
  44  |   await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
  45  |   await expectAccessible(page);
  46  |   await shot(page, '02-inicio');
  47  | });
  48  | 
  49  | test('convite: a pessoa cria a conta e entra', async ({ page }) => {
  50  |   const tenant = sql("select id from tenants where slug = 'wta'").trim();
  51  |   const role = sql(`select id from roles where tenant_id = '${tenant}' and key = 'sales'`).trim();
  52  |   sql(`insert into invitations (tenant_id, email, role_id, token_hash, expires_at)
  53  |        values ('${tenant}', '${RITA}', '${role}', decode('${sha256Hex(INVITE_TOKEN)}', 'hex'), now() + interval '7 days')`);
  54  | 
  55  |   await page.goto(`/convite?token=${INVITE_TOKEN}`);
  56  |   await expect(page.getByLabel('E-mail')).toHaveValue(RITA);
  57  |   await expectAccessible(page);
  58  |   await shot(page, '03-convite');
  59  |   await page.getByLabel('Seu nome').fill('Rita Campos');
  60  |   await page.getByLabel('Crie uma senha').fill('curta');
  61  |   await page.getByLabel('Confirme a senha').fill('curta');
  62  |   await page.getByRole('button', { name: 'Criar conta e entrar' }).click();
  63  |   await expect(page.getByText('A senha precisa ter pelo menos 10 caracteres.')).toBeVisible();
  64  | 
  65  |   await page.getByLabel('Crie uma senha').fill(RITA_PASSWORD);
  66  |   await page.getByLabel('Confirme a senha').fill(RITA_PASSWORD);
  67  |   await page.getByRole('button', { name: 'Criar conta e entrar' }).click();
  68  |   await expect(page.getByRole('heading', { name: 'Olá, Rita' })).toBeVisible();
  69  |   await expect(page.getByText('Ative a verificação em duas etapas para abrir as configurações.')).toHaveCount(0);
  70  | });
  71  | 
  72  | test('esqueci a senha: o link do e-mail cria uma senha nova', async ({ page }) => {
  73  |   await page.goto('/entrar');
  74  |   await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
  75  |   await expect(page.getByRole('heading', { name: 'Esqueci minha senha' })).toBeVisible();
  76  |   await page.getByLabel('E-mail').fill(RITA);
  77  |   await page.getByRole('button', { name: 'Enviar link' }).click();
  78  |   await expect(page.getByText(`Se ${RITA} estiver cadastrado`)).toBeVisible();
  79  | 
  80  |   const mail = lastMailTo(RITA);
  81  |   expect(mail.subject).toContain('nova senha');
  82  |   await page.goto(linkFrom(mail.text));
  83  |   await expectAccessible(page);
  84  |   await page.getByLabel('Nova senha', { exact: true }).fill('senha redefinida pelo link');
  85  |   await page.getByLabel('Confirme a nova senha').fill('senha redefinida pelo link');
  86  |   await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  87  |   await expect(page.getByText('Senha redefinida. Entre com a senha nova.')).toBeVisible();
  88  | 
  89  |   await login(page, RITA, 'senha redefinida pelo link');
  90  |   await expect(page.getByRole('heading', { name: 'Olá, Rita' })).toBeVisible();
  91  | 
  92  |   await page.goto(linkFrom(mail.text));
  93  |   await page.getByLabel('Nova senha', { exact: true }).fill('outra senha qualquer longa');
  94  |   await page.getByLabel('Confirme a nova senha').fill('outra senha qualquer longa');
  95  |   await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  96  |   await expect(page.getByText('Este link não vale mais. Peça um novo.')).toBeVisible();
  97  | });
  98  | 
  99  | test('verificação em duas etapas: ativar, sair e entrar com o código', async ({ page }) => {
  100 |   await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  101 |   await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  102 |   await page.goto('/conta');
  103 |   await page.getByRole('button', { name: 'Configurar' }).click();
  104 |   const secret = (await page.locator('code').innerText()).replace(/\s/g, '');
  105 |   saveAdminSecret(secret);
  106 |   await shot(page, '04-dois-fatores');
  107 |   await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
  108 |   await page.getByRole('button', { name: 'Ativar' }).click();
> 109 |   await expect(page.getByText('Guarde estes códigos de recuperação em lugar seguro.')).toBeVisible();
      |                                                                                        ^ Error: expect(locator).toBeVisible() failed
  110 |   const codes = await page.locator('ul.font-mono li').allInnerTexts();
  111 |   expect(codes).toHaveLength(10);
  112 |   await page.getByRole('button', { name: 'Já guardei' }).click();
  113 |   await expect(page.getByText('Ativa', { exact: true })).toBeVisible();
  114 |   await expect(page.getByText('Administradores precisam manter a verificação ativa.')).toBeVisible();
  115 | 
  116 |   await page.getByRole('button', { name: /^Menu de / }).click();
  117 |   await page.getByRole('menuitem', { name: 'Sair' }).click();
  118 |   await expect(page).toHaveURL(/\/entrar/);
  119 | 
  120 |   await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  121 |   await expect(page).toHaveURL(/\/entrar\/verificacao/);
  122 |   await expectAccessible(page);
  123 |   await page.getByLabel('Código de 6 dígitos').fill('000000');
  124 |   await page.getByRole('button', { name: 'Confirmar' }).click();
  125 |   await expect(alertBox(page)).toContainText('Código incorreto');
  126 |   await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
  127 |   await page.getByRole('button', { name: 'Confirmar' }).click();
  128 |   await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  129 |   await expect(page.getByText('Verificação em duas etapas ativa')).toBeVisible();
  130 | 
  131 |   await page.goto('/conta');
  132 |   await expect(page.getByText('Esta sessão')).toBeVisible();
  133 |   await expectAccessible(page);
  134 |   await shot(page, '05-conta');
  135 | });
  136 | 
```