# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mensagens.spec.ts >> campanha de WhatsApp: cinco passos, público, envio no ritmo e relatório
- Location: e2e/mensagens.spec.ts:222:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('2. Audiência')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('2. Audiência') with timeout 5000ms
  - waiting for getByText('2. Audiência')

```

```yaml
- alert: CRM WTA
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
  - 'button "Avisos: 4 não lidos"'
  - text: WTA Gestão e Automações
  - button "Menu de Gilson Alves": GA
- main:
  - link "Campanhas":
    - /url: /campanhas
  - heading "Nova Campanha" [level=1]
  - text: Criar uma nova campanha de mensagens em massa
  - region "Passos da campanha":
    - list:
      - listitem:
        - 'button "Passo 1: Geral"': "1"
        - text: Geral
      - listitem:
        - 'button "Passo 2: Audiência" [disabled]': "2"
        - text: Audiência
      - listitem:
        - 'button "Passo 3: Conteúdo" [disabled]': "3"
        - text: Conteúdo
      - listitem:
        - 'button "Passo 4: Configurações" [disabled]': "4"
        - text: Configurações
      - listitem:
        - 'button "Passo 5: Revisão" [disabled]': "5"
        - text: Revisão
    - paragraph: Visualizando passo
    - paragraph: 1. Geral
    - paragraph: 0%
    - paragraph: Completo
  - region "Geral":
    - alert: Erro interno. Tente de novo em instantes.
    - text: Nome *
    - textbox "Nome *":
      - /placeholder: "Ex.: Campanha Black Friday 2026"
      - text: Oferta de outubro
    - text: Descrição
    - textbox "Descrição":
      - /placeholder: Descreva brevemente o objetivo desta campanha…
      - text: Clientes que já conversaram pelo WhatsApp
    - paragraph: Opcional
    - text: Tipo de Campanha *
    - combobox "Tipo de Campanha *":
      - option "Selecione o tipo"
      - option "WhatsApp" [selected]
      - option "E-mail"
      - option "Ligação (torpedo de voz)"
  - button "Voltar" [disabled]
  - button "Continuar"
```

# Test source

```ts
  139 |   const thread = page.getByRole('list', { name: 'Mensagens' });
  140 |   await expect(thread).toContainText('Catálogo de produtos');
  141 |   await expect(thread).toContainText('Oi! Vocês fazem entrega?');
  142 |   await expect(page.getByText('Mensagem enviada (E-mail)')).toBeVisible();
  143 |   await expectAccessible(page);
  144 |   await shot(page, '44-contato-mensagens');
  145 | });
  146 | 
  147 | test('conversas: nova conversa com quem nunca escreveu, resposta pronta pelo atalho, estado e filtros', async ({ page }) => {
  148 |   await loginAdmin(page);
  149 |   // Banco de respostas: uma de WhatsApp para a empresa toda.
  150 |   await page.goto('/conversas');
  151 |   await page.getByRole('link', { name: 'Respostas prontas' }).click();
  152 |   await page.getByRole('button', { name: 'Nova resposta' }).click();
  153 |   const d = page.getByRole('dialog', { name: 'Nova resposta pronta' });
  154 |   await d.getByLabel('Atalho').fill('boasvindas');
  155 |   await d.getByLabel('Título').fill('Boas-vindas');
  156 |   await d.getByLabel('Texto').fill('Olá, {{primeiro_nome}}! Aqui é {{atendente}}. Como posso ajudar?');
  157 |   await expectAccessible(page);
  158 |   await d.getByRole('button', { name: 'Salvar' }).click();
  159 |   await expect(page.getByText('Resposta criada.')).toBeVisible();
  160 |   await expect(page.getByRole('listitem').filter({ hasText: '/boasvindas' })).toContainText('Da empresa');
  161 |   await shot(page, '45-respostas-prontas');
  162 | 
  163 |   // Nova conversa com um contato que ainda não existe.
  164 |   await page.getByRole('link', { name: 'Conversas' }).first().click();
  165 |   await page.getByRole('button', { name: 'Nova conversa' }).click();
  166 |   const n = page.getByRole('dialog', { name: 'Nova conversa' });
  167 |   await n.getByRole('button', { name: 'Contato novo' }).click();
  168 |   await n.getByLabel('Nome').fill('Bruno Prospect');
  169 |   await n.getByLabel('WhatsApp (com DDD)').fill('(31) 98888-7766');
  170 |   await expectAccessible(page);
  171 |   await n.getByRole('button', { name: 'Abrir conversa' }).click();
  172 |   await expect(page.getByText('Nenhuma mensagem ainda. Escreva abaixo para começar a conversa por WhatsApp.')).toBeVisible();
  173 | 
  174 |   // "/" abre as respostas prontas; Enter escolhe e preenche com as variáveis.
  175 |   const box = page.getByLabel('Mensagem', { exact: true });
  176 |   await box.fill('/boas');
  177 |   await expect(page.getByRole('list', { name: 'Respostas prontas' })).toContainText('/boasvindas');
  178 |   await box.press('Enter');
  179 |   await expect(box).toHaveValue(/^Olá, Bruno! Aqui é .+\. Como posso ajudar\?$/);
  180 |   await expectAccessible(page);
  181 |   await shot(page, '46-conversa-nova-resposta-pronta');
  182 |   await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  183 |   const thread = page.getByRole('list', { name: 'Mensagens' });
  184 |   await expect(thread).toContainText('Olá, Bruno!');
  185 |   const sent = (await fake(page)).sent.at(-1)!;
  186 |   expect(sent.body.number).toBe('5531988887766');
  187 | 
  188 |   // Estado: aguardando o cliente; a lista separa por estado e canal.
  189 |   await page.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('waiting');
  190 |   await expect(page.getByRole('main').getByText('Aguardando cliente').first()).toBeVisible();
  191 |   const list = page.getByRole('region', { name: 'Lista de conversas' });
  192 |   await page.getByRole('button', { name: /^Aguardando/ }).click();
  193 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toBeVisible();
  194 |   await page.getByRole('group', { name: 'Canal' }).getByRole('button', { name: 'E-mail' }).click();
  195 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toHaveCount(0);
  196 |   await page.getByRole('group', { name: 'Canal' }).getByRole('button', { name: 'Todos' }).click();
  197 |   await page.getByRole('button', { name: 'Filtros' }).click();
  198 |   await page.getByLabel('Responsável', { exact: true }).first().selectOption('me');
  199 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toBeVisible();
  200 |   await page.getByLabel('Negócio').selectOption('open');
  201 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toHaveCount(0);
  202 |   await expectAccessible(page);
  203 |   await shot(page, '47-conversas-filtros');
  204 | 
  205 |   // Ocultar a conversa (spam, contato pessoal): some da lista e fica em "Ocultas"; dá para mostrar de novo.
  206 |   await page.getByRole('button', { name: 'Limpar filtros' }).click();
  207 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toBeVisible();
  208 |   await page.getByRole('button', { name: 'Ocultar', exact: true }).click();
  209 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toHaveCount(0);
  210 |   await page.getByRole('button', { name: /^Ocultas/ }).click();
  211 |   await list.getByRole('button', { name: /Bruno Prospect/ }).click();
  212 |   await expect(page.getByText('Conversa oculta: não aparece na lista principal.')).toBeVisible();
  213 |   await expect(page.getByLabel('Número / conexão')).toBeVisible();
  214 |   await expectAccessible(page);
  215 |   await shot(page, '47b-conversas-ocultas');
  216 |   await page.getByRole('button', { name: 'Mostrar de novo' }).click();
  217 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toHaveCount(0);
  218 |   await page.getByRole('button', { name: /^Ocultas/ }).click();
  219 |   await expect(list.getByRole('button', { name: /Bruno Prospect/ })).toBeVisible();
  220 | });
  221 | 
  222 | test('campanha de WhatsApp: cinco passos, público, envio no ritmo e relatório', async ({ page }) => {
  223 |   test.setTimeout(120_000);
  224 |   await loginAdmin(page);
  225 |   await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Campanhas' }).click();
  226 |   await page.getByRole('link', { name: 'Nova campanha' }).click();
  227 |   await expect(page.getByText('1. Geral')).toBeVisible();
  228 |   await expect(page.getByText('0%')).toBeVisible();
  229 |   // Sem nome e tipo não segue.
  230 |   await page.getByRole('button', { name: 'Continuar' }).click();
  231 |   await expect(page.getByText('Informe o nome da campanha.')).toBeVisible();
  232 |   await page.getByLabel('Nome *').fill('Oferta de outubro');
  233 |   await page.getByLabel('Descrição').fill('Clientes que já conversaram pelo WhatsApp');
  234 |   await page.getByLabel('Tipo de Campanha *').selectOption('whatsapp');
  235 |   await expectAccessible(page);
  236 |   await shot(page, '48-campanha-geral');
  237 |   await page.getByRole('button', { name: 'Continuar' }).click();
  238 | 
> 239 |   await expect(page.getByText('2. Audiência')).toBeVisible();
      |                                                ^ Error: expect(locator).toBeVisible() failed
  240 |   await expect(page.getByText(/contato\(s\) vão receber/)).toBeVisible();
  241 |   await expect(page.getByText('Por exemplo:')).toContainText('Bruno');
  242 |   await expectAccessible(page);
  243 |   await shot(page, '49-campanha-audiencia');
  244 |   await page.getByRole('button', { name: 'Continuar' }).click();
  245 | 
  246 |   await expect(page.getByText('3. Conteúdo')).toBeVisible();
  247 |   await page.getByLabel('Mensagem *').fill('Oi {{primeiro_nome}}! Temos novidades.');
  248 |   await expect(page.getByText('Oi Maria! Temos novidades.')).toBeVisible();
  249 |   await expectAccessible(page);
  250 |   await page.getByRole('button', { name: 'Continuar' }).click();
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
```