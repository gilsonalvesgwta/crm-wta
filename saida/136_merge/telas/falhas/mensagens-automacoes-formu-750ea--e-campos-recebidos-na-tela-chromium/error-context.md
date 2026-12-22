# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mensagens-automacoes.spec.ts >> formulário externo: endereço exclusivo, envio sem chave e campos recebidos na tela
- Location: e2e/mensagens-automacoes.spec.ts:99:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('listitem').filter({ hasText: 'Página de captura' })
Expected substring: "Recebendo"
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('listitem').filter({ hasText: 'Página de captura' }) with timeout 5000ms
  - waiting for getByRole('listitem').filter({ hasText: 'Página de captura' })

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
  - link "Formulários":
    - /url: /formularios
  - link "Webinários":
    - /url: /webinarios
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
  - heading "Configurações" [level=1]
  - navigation "Seções de configurações":
    - list:
      - listitem:
        - link "Empresa":
          - /url: /configuracoes/empresa
      - listitem:
        - link "Identidade visual":
          - /url: /configuracoes/identidade-visual
      - listitem:
        - link "Domínio próprio":
          - /url: /configuracoes/dominio
      - listitem:
        - link "Canais":
          - /url: /configuracoes/canais
      - listitem:
        - link "Formulários":
          - /url: /configuracoes/formularios
      - listitem:
        - link "API e n8n":
          - /url: /configuracoes/integracoes
      - listitem:
        - link "Usuários":
          - /url: /configuracoes/usuarios
      - listitem:
        - link "Equipes":
          - /url: /configuracoes/equipes
      - listitem:
        - link "Perfis e permissões":
          - /url: /configuracoes/perfis
      - listitem:
        - link "Funis":
          - /url: /configuracoes/funis
      - listitem:
        - link "Campos":
          - /url: /configuracoes/campos
      - listitem:
        - link "Ganho e perda":
          - /url: /configuracoes/motivos
      - listitem:
        - link "Produtos":
          - /url: /configuracoes/produtos
      - listitem:
        - link "Etiquetas":
          - /url: /configuracoes/etiquetas
      - listitem:
        - link "Distribuição de leads":
          - /url: /configuracoes/distribuicao
      - listitem:
        - link "Auditoria":
          - /url: /configuracoes/auditoria
      - listitem:
        - link "Cópias de segurança":
          - /url: /configuracoes/backup
  - heading "Formulários do CRM" [level=2]
  - text: Formulários de qualificação feitos aqui no CRM (réplica do WTA Forms), com link próprio, pontuação e qualificação.
  - link "Abrir Formulários":
    - /url: /formularios
  - paragraph:
    - text: Crie, importe do WTA Forms, publique e acompanhe as respostas no menu
    - strong: Formulários
    - text: .
  - heading "Formulários externos" [level=2]
  - text: "Receba os leads da sua página de captura, Elementor, Typeform, Tally ou qualquer formulário direto no CRM: crie o formulário aqui e cole o endereço no webhook da ferramenta."
  - button "Novo formulário"
  - paragraph: Nenhum formulário
  - text: Cada formulário tem um endereço exclusivo. Quem preencher vira contato (e negócio no funil e etapa que você escolher), com as respostas na nota.
  - button "Criar o primeiro"
  - dialog "Novo formulário":
    - heading "Novo formulário" [level=2]
    - text: Cada formulário ganha um endereço exclusivo. As respostas entram direto no CRM, sem chave e sem n8n.
    - button "Fechar"
    - alert: Erro interno. Tente de novo em instantes.
    - text: Nome do formulário
    - textbox "Nome do formulário":
      - /placeholder: "Ex.: Página de captura – Facebook"
      - text: Página de captura
    - text: Funil do negócio
    - combobox "Funil do negócio":
      - option "Não criar negócio (só o contato)" [selected]
      - option "Vendas"
    - text: Responsável
    - combobox "Responsável":
      - option "Gilson Alves (você)" [selected]
      - option "Rita Campos"
    - text: Etiquetas do lead
    - button "Etiqueta"
    - group "Para onde vai cada resposta":
      - text: Para onde vai cada resposta
      - paragraph: "Faça um envio de teste pelo formulário do site. As perguntas (ex.: Série de interesse, Melhor dia para visita) aparecem aqui para você escolher o campo de cada uma. Nome, e-mail e WhatsApp o CRM já reconhece sozinho."
    - text: Página de obrigado (opcional)
    - textbox "Página de obrigado (opcional)":
      - /placeholder: https://seusite.com.br/obrigado
    - paragraph: "Só para formulário HTML feito à mão: depois do envio, a pessoa vai para esta página."
    - checkbox "Recebendo respostas" [checked]
    - text: Recebendo respostas
    - button "Cancelar"
    - button "Salvar"
```

# Test source

```ts
  9   | }
  10  | 
  11  | test('automação: contato novo vira tarefa, com o histórico da execução', async ({ page }) => {
  12  |   test.setTimeout(120_000);
  13  |   await loginAdmin(page);
  14  |   // Automações ficam no menu principal, entre Organizações e Agenda.
  15  |   const nav = page.getByRole('navigation', { name: 'Menu principal' });
  16  |   const labels = await nav.getByRole('link').allInnerTexts();
  17  |   expect(labels.map((l) => l.trim()).filter((l) => ['Organizações', 'Automações', 'Agenda'].includes(l))).toEqual(['Organizações', 'Automações', 'Agenda']);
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
> 109 |   await expect(item).toContainText('Recebendo');
      |                      ^ Error: expect(locator).toContainText(expected) failed
  110 |   const url = (await item.locator('code').innerText()).trim();
  111 |   expect(url).toMatch(/\/api\/v1\/public\/formularios\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{32}$/);
  112 | 
  113 |   // Envio como a ferramenta do formulário faria: sem login e sem chave.
  114 |   const r = await page.request.post(new URL(url).pathname, { form: { nome: 'Lúcia Prado', whatsapp: '11 98888-7777', 'Qual seu objetivo?': 'Imóvel' } });
  115 |   expect(r.status()).toBe(200);
  116 |   await page.reload();
  117 |   await expect(item).toContainText('1 recebido(s)');
  118 |   await item.getByRole('button', { name: 'Como usar e campos recebidos' }).click();
  119 |   const fields = item.getByRole('region', { name: 'Campos do último envio' });
  120 |   await expect(fields.getByRole('row').filter({ hasText: 'Qual seu objetivo?' })).toContainText('Resposta (na nota)');
  121 |   await expect(fields.getByRole('row').filter({ hasText: 'whatsapp' })).toContainText('Telefone');
  122 |   await expectAccessible(page);
  123 |   await shot(page, '60-formularios');
  124 |   const c = await page.request.get('/api/v1/contacts?q=L%C3%BAcia');
  125 |   expect(JSON.stringify(await c.json())).toContain('Prado');
  126 | });
  127 | 
```