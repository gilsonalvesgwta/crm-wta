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
  - waiting for getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Bruno Prospect/ }).first()

```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - alert [ref=f2e2]
  - generic [ref=f2e3]:
    - navigation "Menu principal" [ref=f2e4]:
      - img "WTA" [ref=f2e6]
      - generic [ref=f2e7]:
        - paragraph [ref=f2e8]: Trabalho
        - link "Início" [ref=f2e9] [cursor=pointer]:
          - /url: /inicio
        - link "Conversas" [ref=f2e13] [cursor=pointer]:
          - /url: /conversas
        - link "Negócios" [ref=f2e17] [cursor=pointer]:
          - /url: /negocios
        - link "Pós-venda" [ref=f2e23] [cursor=pointer]:
          - /url: /pos-venda
        - link "Leads" [ref=f2e26] [cursor=pointer]:
          - /url: /leads
        - link "Contatos" [ref=f2e30] [cursor=pointer]:
          - /url: /contatos
        - link "Organizações" [ref=f2e36] [cursor=pointer]:
          - /url: /organizacoes
        - link "Automações" [ref=f2e40] [cursor=pointer]:
          - /url: /automacoes
        - link "Formulários" [ref=f2e43] [cursor=pointer]:
          - /url: /formularios
        - link "Webinários" [ref=f2e47] [cursor=pointer]:
          - /url: /webinarios
        - link "Campanhas" [ref=f2e51] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=f2e55] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=f2e60] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=f2e64] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=f2e67]:
        - link "Plataforma" [ref=f2e68] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=f2e73] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=f2e77] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=f2e81]: versão dev
    - generic [ref=f2e82]:
      - banner [ref=f2e83]:
        - 'button "Avisos: 4 não lidos" [ref=f2e85]':
          - generic [aria-hidden] [ref=f2e89]: "4"
        - generic [ref=f2e90]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=f2e92]: GA
      - main [ref=f2e93]:
        - generic [ref=f2e94]:
          - generic [ref=f2e96]:
            - generic [ref=f2e97]:
              - heading "Conversas" [level=1] [ref=f2e98]
              - generic [ref=f2e99]: WhatsApp e e-mail dos contatos que você atende.
            - generic [ref=f2e101]:
              - link "Respostas prontas" [ref=f2e102] [cursor=pointer]:
                - /url: /conversas/respostas
              - button "Nova conversa" [ref=f2e105]
          - generic [ref=f2e107]:
            - region "Lista de conversas" [ref=f2e108]:
              - generic [ref=f2e109]:
                - searchbox "Buscar conversa pelo nome" [ref=f2e111]
                - group "Canal" [ref=f2e112]:
                  - button "Todos" [ref=f2e113]
                  - button "WhatsApp" [pressed] [ref=f2e114]
                  - button "E-mail" [ref=f2e117]
                  - button "Instagram" [ref=f2e121]
                  - button "Filtros" [ref=f2e125]
                - generic [ref=f2e128]:
                  - generic [ref=f2e129]: Número / conexão
                  - combobox "Número / conexão" [ref=f2e130]:
                    - option "Todos os números e conexões" [selected]
                    - option "Oficial · (11) 3333-4444"
                    - option "Comercial · (11) 98888-7777"
              - group "Filtrar por estado" [ref=f2e131]:
                - button "Abertas 2" [ref=f2e132]:
                  - text: Abertas
                  - generic [ref=f2e133]: "2"
                - button "Aguardando 0" [ref=f2e134]:
                  - text: Aguardando
                  - generic [ref=f2e135]: "0"
                - button "Encerradas 0" [ref=f2e136]:
                  - text: Encerradas
                  - generic [ref=f2e137]: "0"
                - button "Todas 2" [pressed] [ref=f2e138]:
                  - text: Todas
                  - generic [ref=f2e139]: "2"
              - generic [ref=f2e140]:
                - button "Ocultas" [ref=f2e141]
                - button "Selecionar" [ref=f2e147]
              - list [ref=f2e151]:
                - listitem [ref=f2e152]:
                  - 'button "WhatsApp Carla Oficial agora Você: Bom dia, Carla! Pode falar. Gilson Alves · Oficial Aberta" [ref=f2e153]':
                    - generic [aria-hidden] [ref=f2e154]: CO
                    - generic [ref=f2e155]:
                      - generic [ref=f2e156]:
                        - generic [ref=f2e157]:
                          - img "WhatsApp" [ref=f2e158]
                          - generic [ref=f2e160]: Carla Oficial
                        - generic [ref=f2e161]: agora
                      - generic [ref=f2e162]: "Você: Bom dia, Carla! Pode falar."
                      - generic [ref=f2e164]:
                        - generic [ref=f2e165]: Gilson Alves · Oficial
                        - generic [ref=f2e166]: Aberta
                - listitem [ref=f2e167]:
                  - button "WhatsApp Maria Cliente há 1 minuto Áudio Gilson Alves · Comercial Aberta" [ref=f2e168]:
                    - generic [aria-hidden] [ref=f2e169]: MC
                    - generic [ref=f2e170]:
                      - generic [ref=f2e171]:
                        - generic [ref=f2e172]:
                          - img "WhatsApp" [ref=f2e173]
                          - generic [ref=f2e175]: Maria Cliente
                        - generic [ref=f2e176]: há 1 minuto
                      - generic [ref=f2e177]: Áudio
                      - generic [ref=f2e179]:
                        - generic [ref=f2e180]: Gilson Alves · Comercial
                        - generic [ref=f2e181]: Aberta
            - region "Conversa" [ref=f2e182]:
              - paragraph [ref=f2e183]: Escolha uma conversa na lista ou comece uma nova.
```

# Test source

```ts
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
  98  |   await page.getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Carla Oficial/ }).click();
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
> 109 |   await page.getByRole('region', { name: 'Lista de conversas' }).getByRole('button', { name: /Bruno Prospect/ }).first().click();
      |                                                                                                                          ^ Error: locator.click: Test timeout of 30000ms exceeded.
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
  199 |   await expect(sim.getByText('Resposta no comentário')).toBeVisible();
  200 |   await sim.getByRole('button', { name: 'Quero' }).click();
  201 |   await expect(sim.getByText('Aqui está o link, Maria: https://exemplo.com')).toBeVisible();
  202 |   await expect(sim.getByText('Fim do fluxo.')).toBeVisible();
  203 |   await expectAccessible(page);
  204 |   await shot(page, '72-instagram-visualizar');
  205 |   await sim.getByRole('button', { name: 'Fechar', exact: true }).first().click();
  206 | 
  207 |   await page.getByRole('button', { name: 'Publicar' }).click();
  208 |   await expect(page.getByText('Fluxo publicado: já está funcionando no Instagram.')).toBeVisible();
  209 | 
```