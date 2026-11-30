# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: meta.spec.ts >> WhatsApp oficial nas Conversas: recebe, responde e usa modelo fora das 24 h
- Location: e2e/meta.spec.ts:92:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Carla Oficial/ })

```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - alert [ref=f1e2]
  - generic [ref=f1e3]:
    - navigation "Menu principal" [ref=f1e4]:
      - img "WTA" [ref=f1e6]
      - generic [ref=f1e7]:
        - paragraph [ref=f1e8]: Trabalho
        - link "Início" [ref=f1e9] [cursor=pointer]:
          - /url: /inicio
        - link "Conversas 1 não lidas" [ref=f1e13] [cursor=pointer]:
          - /url: /conversas
          - text: Conversas
          - generic [ref=f1e17]:
            - text: "1"
            - generic [ref=f1e18]: não lidas
        - link "Negócios" [ref=f1e19] [cursor=pointer]:
          - /url: /negocios
        - link "Pós-venda" [ref=f1e25] [cursor=pointer]:
          - /url: /pos-venda
        - link "Leads" [ref=f1e28] [cursor=pointer]:
          - /url: /leads
        - link "Contatos" [ref=f1e32] [cursor=pointer]:
          - /url: /contatos
        - link "Organizações" [ref=f1e38] [cursor=pointer]:
          - /url: /organizacoes
        - link "Automações" [ref=f1e42] [cursor=pointer]:
          - /url: /automacoes
        - link "Campanhas" [ref=f1e45] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=f1e49] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=f1e54] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=f1e58] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=f1e61]:
        - link "Plataforma" [ref=f1e62] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=f1e67] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=f1e71] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=f1e75]: versão dev
    - generic [ref=f1e76]:
      - banner [ref=f1e77]:
        - 'button "Avisos: 4 não lidos" [ref=f1e79]':
          - generic [aria-hidden] [ref=f1e83]: "4"
        - generic [ref=f1e84]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=f1e86]: GA
      - main [ref=f1e87]:
        - generic [ref=f1e88]:
          - generic [ref=f1e90]:
            - generic [ref=f1e91]:
              - heading "Conversas" [level=1] [ref=f1e92]
              - generic [ref=f1e93]: WhatsApp e e-mail dos contatos que você atende.
            - generic [ref=f1e95]:
              - link "Respostas prontas" [ref=f1e96] [cursor=pointer]:
                - /url: /conversas/respostas
              - button "Nova conversa" [ref=f1e99]
          - generic [ref=f1e101]:
            - region "Lista de conversas" [ref=f1e102]:
              - generic [ref=f1e103]:
                - searchbox "Buscar conversa pelo nome" [ref=f1e105]
                - group "Canal" [ref=f1e106]:
                  - button "Todos" [ref=f1e107]
                  - button "WhatsApp" [pressed] [ref=f1e108]
                  - button "E-mail" [ref=f1e111]
                  - button "Instagram" [ref=f1e115]
                  - button "Filtros" [ref=f1e119]
                - generic [ref=f1e122]:
                  - generic [ref=f1e123]: Número / conexão
                  - combobox "Número / conexão" [ref=f1e124]:
                    - option "Todos os números e conexões" [selected]
                    - option "Oficial · (11) 3333-4444"
                    - option "Comercial · (11) 98888-7777"
              - group "Filtrar por estado" [ref=f1e125]:
                - button "Abertas 10" [ref=f1e126]:
                  - text: Abertas
                  - generic [ref=f1e127]: "10"
                - button "Aguardando 1" [ref=f1e128]:
                  - text: Aguardando
                  - generic [ref=f1e129]: "1"
                - button "Encerradas 0" [ref=f1e130]:
                  - text: Encerradas
                  - generic [ref=f1e131]: "0"
                - button "Todas 11" [pressed] [ref=f1e132]:
                  - text: Todas
                  - generic [ref=f1e133]: "11"
              - generic [ref=f1e134]:
                - button "Ocultas" [ref=f1e135]
                - button "Selecionar" [ref=f1e141]
              - list [ref=f1e145]:
                - listitem [ref=f1e146]:
                  - button "WhatsApp +5541988887777 agora Bom dia! Tenho uma dúvida. 1 não lidas Sem responsável · Oficial Aberta" [ref=f1e147]:
                    - generic [aria-hidden] [ref=f1e148]: +
                    - generic [ref=f1e149]:
                      - generic [ref=f1e150]:
                        - generic [ref=f1e151]:
                          - img "WhatsApp" [ref=f1e152]
                          - generic [ref=f1e154]: "+5541988887777"
                        - generic [ref=f1e155]: agora
                      - generic [ref=f1e156]:
                        - generic [ref=f1e157]: Bom dia! Tenho uma dúvida.
                        - generic [ref=f1e158]:
                          - text: "1"
                          - generic [ref=f1e159]: não lidas
                      - generic [ref=f1e160]:
                        - generic [ref=f1e161]: Sem responsável · Oficial
                        - generic [ref=f1e162]: Aberta
                - listitem [ref=f1e163]:
                  - 'button "WhatsApp Bruno Prospect agora Você: Oi Bruno! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aguardando cliente" [ref=f1e164]':
                    - generic [aria-hidden] [ref=f1e165]: BP
                    - generic [ref=f1e166]:
                      - generic [ref=f1e167]:
                        - generic [ref=f1e168]:
                          - img "WhatsApp" [ref=f1e169]
                          - generic [ref=f1e171]: Bruno Prospect
                        - generic [ref=f1e172]: agora
                      - generic [ref=f1e173]: "Você: Oi Bruno! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e175]:
                        - generic [ref=f1e176]: Gilson Alves · Comercial
                        - generic [ref=f1e177]: Aguardando cliente
                - listitem [ref=f1e178]:
                  - 'button "WhatsApp João Pereira agora Você: Oi João! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e179]':
                    - generic [aria-hidden] [ref=f1e180]: JP
                    - generic [ref=f1e181]:
                      - generic [ref=f1e182]:
                        - generic [ref=f1e183]:
                          - img "WhatsApp" [ref=f1e184]
                          - generic [ref=f1e186]: João Pereira
                        - generic [ref=f1e187]: agora
                      - generic [ref=f1e188]: "Você: Oi João! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e190]:
                        - generic [ref=f1e191]: Gilson Alves · Comercial
                        - generic [ref=f1e192]: Aberta
                - listitem [ref=f1e193]:
                  - 'button "WhatsApp Mari Rocha agora Você: Oi Mari! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e194]':
                    - generic [aria-hidden] [ref=f1e195]: MR
                    - generic [ref=f1e196]:
                      - generic [ref=f1e197]:
                        - generic [ref=f1e198]:
                          - img "WhatsApp" [ref=f1e199]
                          - generic [ref=f1e201]: Mari Rocha
                        - generic [ref=f1e202]: agora
                      - generic [ref=f1e203]: "Você: Oi Mari! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e205]:
                        - generic [ref=f1e206]: Gilson Alves · Comercial
                        - generic [ref=f1e207]: Aberta
                - listitem [ref=f1e208]:
                  - 'button "WhatsApp Ana Souza agora Você: Oi Ana! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e209]':
                    - generic [aria-hidden] [ref=f1e210]: AS
                    - generic [ref=f1e211]:
                      - generic [ref=f1e212]:
                        - generic [ref=f1e213]:
                          - img "WhatsApp" [ref=f1e214]
                          - generic [ref=f1e216]: Ana Souza
                        - generic [ref=f1e217]: agora
                      - generic [ref=f1e218]: "Você: Oi Ana! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e220]:
                        - generic [ref=f1e221]: Gilson Alves · Comercial
                        - generic [ref=f1e222]: Aberta
                - listitem [ref=f1e223]:
                  - 'button "WhatsApp Maria Souza agora Você: Oi Maria! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e224]':
                    - generic [aria-hidden] [ref=f1e225]: MS
                    - generic [ref=f1e226]:
                      - generic [ref=f1e227]:
                        - generic [ref=f1e228]:
                          - img "WhatsApp" [ref=f1e229]
                          - generic [ref=f1e231]: Maria Souza
                        - generic [ref=f1e232]: agora
                      - generic [ref=f1e233]: "Você: Oi Maria! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e235]:
                        - generic [ref=f1e236]: Gilson Alves · Comercial
                        - generic [ref=f1e237]: Aberta
                - listitem [ref=f1e238]:
                  - 'button "WhatsApp Maria Cliente agora Você: Oi Maria! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e239]':
                    - generic [aria-hidden] [ref=f1e240]: MC
                    - generic [ref=f1e241]:
                      - generic [ref=f1e242]:
                        - generic [ref=f1e243]:
                          - img "WhatsApp" [ref=f1e244]
                          - generic [ref=f1e246]: Maria Cliente
                        - generic [ref=f1e247]: agora
                      - generic [ref=f1e248]: "Você: Oi Maria! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e250]:
                        - generic [ref=f1e251]: Gilson Alves · Comercial
                        - generic [ref=f1e252]: Aberta
                - listitem [ref=f1e253]:
                  - 'button "WhatsApp Drive Iury agora Você: Oi Drive! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e254]':
                    - generic [aria-hidden] [ref=f1e255]: DI
                    - generic [ref=f1e256]:
                      - generic [ref=f1e257]:
                        - generic [ref=f1e258]:
                          - img "WhatsApp" [ref=f1e259]
                          - generic [ref=f1e261]: Drive Iury
                        - generic [ref=f1e262]: agora
                      - generic [ref=f1e263]: "Você: Oi Drive! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e265]:
                        - generic [ref=f1e266]: Gilson Alves · Comercial
                        - generic [ref=f1e267]: Aberta
                - listitem [ref=f1e268]:
                  - 'button "WhatsApp Carla Dias agora Você: Oi Carla! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e269]':
                    - generic [aria-hidden] [ref=f1e270]: CD
                    - generic [ref=f1e271]:
                      - generic [ref=f1e272]:
                        - generic [ref=f1e273]:
                          - img "WhatsApp" [ref=f1e274]
                          - generic [ref=f1e276]: Carla Dias
                        - generic [ref=f1e277]: agora
                      - generic [ref=f1e278]: "Você: Oi Carla! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e280]:
                        - generic [ref=f1e281]: Gilson Alves · Comercial
                        - generic [ref=f1e282]: Aberta
                - listitem [ref=f1e283]:
                  - 'button "WhatsApp Drive Felipe agora Você: Oi Drive! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e284]':
                    - generic [aria-hidden] [ref=f1e285]: DF
                    - generic [ref=f1e286]:
                      - generic [ref=f1e287]:
                        - generic [ref=f1e288]:
                          - img "WhatsApp" [ref=f1e289]
                          - generic [ref=f1e291]: Drive Felipe
                        - generic [ref=f1e292]: agora
                      - generic [ref=f1e293]: "Você: Oi Drive! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e295]:
                        - generic [ref=f1e296]: Gilson Alves · Comercial
                        - generic [ref=f1e297]: Aberta
                - listitem [ref=f1e298]:
                  - 'button "WhatsApp Drive Natty agora Você: Oi Drive! Temos novidades. Para não receber mais mensagens, responda SAIR. Gilson Alves · Comercial Aberta" [ref=f1e299]':
                    - generic [aria-hidden] [ref=f1e300]: DN
                    - generic [ref=f1e301]:
                      - generic [ref=f1e302]:
                        - generic [ref=f1e303]:
                          - img "WhatsApp" [ref=f1e304]
                          - generic [ref=f1e306]: Drive Natty
                        - generic [ref=f1e307]: agora
                      - generic [ref=f1e308]: "Você: Oi Drive! Temos novidades. Para não receber mais mensagens, responda SAIR."
                      - generic [ref=f1e310]:
                        - generic [ref=f1e311]: Gilson Alves · Comercial
                        - generic [ref=f1e312]: Aberta
            - region "Conversa" [ref=f1e313]:
              - paragraph [ref=f1e314]: Escolha uma conversa na lista ou comece uma nova.
```

# Test source

```ts
  1   | import { createHmac } from 'node:crypto';
  2   | import { test, expect, type Page } from '@playwright/test';
  3   | import { expectAccessible, loginAdmin, shot } from './util';
  4   | 
  5   | test.describe.configure({ mode: 'serial' });
  6   | 
  7   | const FAKE = process.env.FAKE_META_URL ?? 'http://127.0.0.1:8791';
  8   | const TOKEN = 'token-e2e';
  9   | const SECRET = 'segredo-do-app-e2e';
  10  | 
  11  | type Sent = { path: string; body: Record<string, unknown> };
  12  | async function sent(page: Page): Promise<Sent[]> {
  13  |   return ((await (await page.request.get(`${FAKE}/__fake/state`)).json()) as { sent: Sent[] }).sent;
  14  | }
  15  | 
  16  | async function openSettings(page: Page, tab: string) {
  17  |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Configurações' }).click();
  18  |   await page.getByRole('navigation', { name: 'Seções de configurações' }).getByRole('link', { name: tab }).click();
  19  | }
  20  | 
  21  | /** Aviso da Meta assinado, no endereço que a tela mostrou. */
  22  | async function hook(page: Page, url: string, body: unknown) {
  23  |   const raw = JSON.stringify(body);
  24  |   const r = await page.request.post(new URL(url).pathname, {
  25  |     data: raw, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}` },
  26  |   });
  27  |   expect(r.status()).toBe(200);
  28  | }
  29  | 
  30  | let cloudHook = '';
  31  | let igHook = '';
  32  | 
  33  | test('WhatsApp oficial: cadastrar, avisos da Meta, modelo aprovado', async ({ page }) => {
  34  |   await loginAdmin(page);
  35  |   await openSettings(page, 'Canais');
  36  |   // Passo a passo ao lado do canal, com as abas WhatsApp oficial e Instagram.
  37  |   await page.getByRole('button', { name: 'Passo a passo' }).first().click();
  38  |   const sheet = page.getByRole('complementary', { name: 'Passo a passo da conexão' });
  39  |   await expect(sheet.getByRole('heading', { name: 'Gerar o token permanente (usuário do sistema)' })).toBeVisible();
  40  |   await sheet.getByRole('checkbox', { name: 'Feito' }).first().check();
  41  |   await expectAccessible(page);
  42  |   await shot(page, '59-passo-a-passo-whatsapp');
  43  |   await sheet.getByRole('button', { name: 'Instagram' }).click();
  44  |   await expect(sheet.getByRole('heading', { name: 'Adicionar a conta do Instagram e gerar o token' })).toBeVisible();
  45  |   await sheet.getByRole('button', { name: 'Fechar o passo a passo' }).click();
  46  |   await page.getByRole('button', { name: 'Adicionar número oficial' }).click();
  47  |   const d = page.getByRole('dialog', { name: 'Adicionar número oficial do WhatsApp' });
  48  |   // O formulário abre com o passo a passo ao lado.
  49  |   await expect(d.getByRole('region', { name: 'Passo a passo' }).getByRole('heading', { name: 'Definir o PIN de 6 dígitos' })).toBeVisible();
  50  |   await shot(page, '60-formulario-com-passo-a-passo');
  51  |   await d.getByLabel('Nome da conta').fill('Oficial');
  52  |   await d.getByLabel('ID do número de telefone').fill('100000000777');
  53  |   await d.getByLabel('ID da conta do WhatsApp Business').fill('200000000777');
  54  |   await d.getByLabel('Token de acesso permanente').fill(TOKEN);
  55  |   await d.getByLabel('Chave secreta do app', { exact: true }).fill(SECRET);
  56  |   await d.getByLabel('PIN (6 dígitos)').fill('123456');
  57  |   await expectAccessible(page);
  58  |   await d.getByRole('button', { name: 'Salvar e conferir' }).click();
  59  |   await expect(page.getByText(/Conta salva e conferida na Meta, com o número registrado na API/)).toBeVisible();
  60  |   const row = page.getByRole('listitem').filter({ hasText: 'Oficial' }).filter({ hasText: 'Empresa Teste' });
  61  |   await expect(row).toContainText('Conectada');
  62  |   await row.getByText('Configurar os avisos na Meta').click();
  63  |   cloudHook = (await row.locator('code').first().textContent())!;
  64  |   expect(cloudHook).toMatch(/\/api\/v1\/webhooks\/meta\/[A-Za-z0-9_-]{43}$/);
  65  |   await expectAccessible(page);
  66  |   await shot(page, '54-whatsapp-oficial');
  67  | 
  68  |   await row.getByRole('link', { name: 'Modelos' }).click();
  69  |   await page.getByRole('button', { name: 'Novo modelo' }).click();
  70  |   const t = page.getByRole('dialog', { name: 'Novo modelo de mensagem' });
  71  |   await t.getByLabel('Nome', { exact: true }).fill('retorno_contato');
  72  |   await t.getByLabel('Categoria').selectOption('UTILITY');
  73  |   await t.getByLabel('Texto').fill('Olá ');
  74  |   await t.getByRole('button', { name: /Inserir variável/ }).click();
  75  |   await t.getByLabel('Texto').press('End');
  76  |   await t.getByLabel('Texto').pressSequentially(', podemos falar sobre o seu pedido?');
  77  |   await t.getByLabel('Exemplo de {{1}}').fill('Maria');
  78  |   await expect(t.getByText('Olá Maria, podemos falar sobre o seu pedido?')).toBeVisible();
  79  |   await expectAccessible(page);
  80  |   await shot(page, '55-modelo-novo');
  81  |   await t.getByRole('button', { name: 'Enviar para aprovação' }).click();
  82  |   await expect(page.getByText('Modelo enviado para a Meta aprovar.')).toBeVisible();
  83  |   const item = page.getByRole('listitem').filter({ hasText: 'retorno_contato' });
  84  |   await expect(item).toContainText('Em análise na Meta');
  85  |   await page.request.post(`${FAKE}/__fake/approve`);
  86  |   await page.getByRole('button', { name: 'Sincronizar com a Meta' }).click();
  87  |   await expect(item).toContainText('Aprovado');
  88  |   await expectAccessible(page);
  89  |   await shot(page, '56-modelos');
  90  | });
  91  | 
  92  | test('WhatsApp oficial nas Conversas: recebe, responde e usa modelo fora das 24 h', async ({ page }) => {
  93  |   await loginAdmin(page);
  94  |   await hook(page, cloudHook, { object: 'whatsapp_business_account', entry: [{ id: '200000000777', changes: [{ field: 'messages', value: {
  95  |     metadata: { phone_number_id: '100000000777' }, contacts: [{ profile: { name: 'Carla Oficial' }, wa_id: '5541988887777' }],
  96  |     messages: [{ from: '5541988887777', id: 'wamid.E2E1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Bom dia! Tenho uma dúvida.' } }] } }] }] });
  97  |   await page.goto('/conversas?st=all&ch=whatsapp');
> 98  |   await page.getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Carla Oficial/ }).click();
      |                                                                                                                 ^ Error: locator.click: Test timeout of 30000ms exceeded.
  99  |   await expect(page.getByRole('list', { name: 'Mensagens' })).toContainText('Tenho uma dúvida');
  100 |   await page.getByLabel('Enviar por').selectOption({ label: 'WhatsApp oficial · Oficial · (11) 3333-4444' });
  101 |   await page.getByLabel('Mensagem', { exact: true }).fill('Bom dia, Carla! Pode falar.');
  102 |   await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  103 |   await expect(page.getByRole('list', { name: 'Mensagens' })).toContainText('Bom dia, Carla! Pode falar.');
  104 |   const last = (await sent(page)).at(-1)!;
  105 |   expect([last.path, last.body.type, last.body.to]).toEqual(['100000000777/messages', 'text', '5541988887777']);
  106 | 
  107 |   // Bruno nunca escreveu para o número oficial: só com modelo.
  108 |   await page.goto('/conversas?st=all&ch=whatsapp');
  109 |   await page.getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Bruno Prospect/ }).first().click();
  110 |   await page.getByLabel('Enviar por').selectOption({ label: 'WhatsApp oficial · Oficial · (11) 3333-4444' });
  111 |   await page.getByLabel('Mensagem', { exact: true }).fill('Oi Bruno');
  112 |   await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  113 |   await expect(page.getByText(/comece com um modelo aprovado/)).toBeVisible();
  114 |   await page.getByLabel('Modelo', { exact: true }).selectOption({ label: 'retorno_contato (pt_BR)' });
  115 |   await expect(page.getByLabel('Valor de {{1}}')).toHaveValue('Bruno');
  116 |   await expectAccessible(page);
  117 |   await shot(page, '57-conversa-modelo');
  118 |   await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  119 |   await expect(page.getByRole('list', { name: 'Mensagens' })).toContainText('Olá Bruno, podemos falar sobre o seu pedido?');
  120 |   const tpl = (await sent(page)).at(-1)!.body as { type: string; template: { name: string } };
  121 |   expect([tpl.type, tpl.template.name]).toEqual(['template', 'retorno_contato']);
  122 | });
  123 | 
  124 | test('Instagram: cadastrar, receber a mensagem direta e responder', async ({ page }) => {
  125 |   await loginAdmin(page);
  126 |   await openSettings(page, 'Canais');
  127 |   await page.getByRole('button', { name: 'Adicionar Instagram' }).click();
  128 |   const d = page.getByRole('dialog', { name: 'Adicionar Instagram' });
  129 |   await d.getByLabel('Nome da conta').fill('Insta da loja');
  130 |   await d.getByLabel('ID da conta do Instagram').fill('17841400000777');
  131 |   await d.getByLabel('Segunda chave secreta (opcional)').fill('outra-chave-e2e');
  132 |   await d.getByLabel('Token de acesso', { exact: true }).fill(TOKEN);
  133 |   await d.getByLabel('Chave secreta do app', { exact: true }).fill(SECRET);
  134 |   await d.getByRole('button', { name: 'Salvar e conferir' }).click();
  135 |   await expect(page.getByText(/Conta salva e conferida na Meta/)).toBeVisible();
  136 |   const row = page.getByRole('listitem').filter({ hasText: 'Insta da loja' });
  137 |   await expect(row).toContainText('@empresa.teste');
  138 |   await row.getByText('Configurar os avisos na Meta').click();
  139 |   igHook = (await row.locator('code').first().textContent())!;
  140 | 
  141 |   await hook(page, igHook, { object: 'instagram', entry: [{ id: '17841400000777', time: Date.now(), messaging: [
  142 |     { sender: { id: '955500011122' }, recipient: { id: '17841400000777' }, timestamp: Date.now(), message: { mid: 'mid.E2E1', text: 'Vocês entregam em Curitiba?' } }] }] });
  143 |   await page.goto('/conversas?st=all');
  144 |   await page.getByRole('group', { name: 'Canal' }).getByRole('button', { name: 'Instagram' }).click();
  145 |   await page.getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Cliente Insta/ }).click();
  146 |   await expect(page.getByText('@cliente.insta').first()).toBeVisible();
  147 |   await page.getByLabel('Mensagem', { exact: true }).fill('Entregamos sim!');
  148 |   await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  149 |   await expect(page.getByRole('list', { name: 'Mensagens' })).toContainText('Entregamos sim!');
  150 |   const last = (await sent(page)).at(-1)!;
  151 |   expect([last.path, (last.body.recipient as { id: string }).id]).toEqual(['17841400000777/messages', '955500011122']);
  152 |   await expectAccessible(page);
  153 |   await shot(page, '58-instagram');
  154 | });
  155 | 
  156 | test('passo a passo em página própria, para abrir ao lado do site da Meta', async ({ page }) => {
  157 |   await loginAdmin(page);
  158 |   await page.goto('/configuracoes/canais/guia?canal=instagram');
  159 |   await expect(page.getByRole('heading', { name: 'Passo a passo: Instagram' })).toBeVisible();
  160 |   await expect(page.getByRole('heading', { name: 'Problemas comuns e como resolver' })).toBeVisible();
  161 |   await page.getByText('As mensagens não aparecem no CRM').click();
  162 |   await expect(page.getByText(/Permitir acesso às mensagens/).first()).toBeVisible();
  163 |   await page.getByRole('button', { name: 'WhatsApp oficial' }).click();
  164 |   await expect(page.getByRole('heading', { name: 'Passo a passo: WhatsApp oficial (API da Meta)' })).toBeVisible();
  165 |   await expectAccessible(page);
  166 |   await shot(page, '61-passo-a-passo-pagina');
  167 | });
  168 | 
  169 | test('Instagram: fluxo de comentário "eu quero" — criar, testar, publicar e rodar', async ({ page }) => {
  170 |   await loginAdmin(page);
  171 |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Instagram' }).click();
  172 |   await expect(page.getByRole('heading', { name: 'Instagram', level: 1 })).toBeVisible();
  173 |   await page.getByRole('button', { name: 'Novo fluxo' }).first().click();
  174 |   const d = page.getByRole('dialog', { name: 'Novo fluxo' });
  175 |   await expect(d.getByRole('radio', { name: /Comentário em post ou reels/ })).toHaveAttribute('aria-checked', 'true');
  176 |   await d.getByLabel('Nome do fluxo').fill('Reels — eu quero');
  177 |   await expectAccessible(page);
  178 |   await shot(page, '70-instagram-novo-fluxo');
  179 |   await d.getByRole('button', { name: 'Criar e abrir o editor' }).click();
  180 | 
  181 |   // Editor: o gatilho com a palavra-chave e um texto depois do botão "Quero".
  182 |   await expect(page.getByLabel('Nome do fluxo')).toHaveValue('Reels — eu quero');
  183 |   await page.getByRole('group', { name: 'Quando…' }).getByRole('button').first().click();
  184 |   await page.getByLabel('Nova palavra-chave').fill('eu quero');
  185 |   await page.getByLabel('Nova palavra-chave').press('Enter');
  186 |   await page.getByRole('group', { name: 'Responder no privado' }).getByRole('button').first().click();
  187 |   await page.getByRole('button', { name: /^Texto/ }).click();
  188 |   await page.getByLabel('Mensagem', { exact: true }).fill('Aqui está o link, {{nome}}: https://exemplo.com');
  189 |   await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();
  190 |   await expect(page.getByRole('button', { name: 'Tudo certo' })).toBeVisible();
  191 |   await expectAccessible(page);
  192 |   await shot(page, '71-instagram-editor');
  193 | 
  194 |   // Visualizar: nada vai para o Instagram.
  195 |   await page.getByRole('button', { name: 'Visualizar' }).click();
  196 |   const sim = page.getByRole('dialog', { name: 'Visualizar o fluxo' });
  197 |   await sim.getByLabel('Comentário da pessoa').fill('Eu quero!!');
  198 |   await sim.getByRole('button', { name: 'Simular' }).click();
```