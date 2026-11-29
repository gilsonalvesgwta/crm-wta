import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { expectAccessible, loginAdmin, shot } from './util';

test.describe.configure({ mode: 'serial' });

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name, exact: true }).click();

test('contatos: cadastrar, anotar, agendar, anexar e achar duplicado', async ({ page }) => {
  await loginAdmin(page);
  await nav(page, 'Contatos');
  await expect(page.getByRole('heading', { name: 'Contatos' })).toBeVisible();
  await expect(page.getByText('Nenhum contato ainda')).toBeVisible();

  await page.getByRole('button', { name: 'Novo contato' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo contato' });
  await dialog.getByLabel('Nome', { exact: true }).fill('Mariana');
  await dialog.getByLabel('Sobrenome').fill('Rocha');
  await dialog.getByLabel('Cargo').fill('Diretora comercial');
  await dialog.getByLabel('E-mail 1', { exact: true }).fill('mariana@clinicaaurora.com.br');
  await dialog.getByLabel('Telefone 1', { exact: true }).fill('(11) 98877-6655');
  await dialog.getByRole('button', { name: 'Etiqueta' }).click();
  await dialog.getByLabel('Buscar ou criar etiqueta').fill('Cliente VIP');
  await dialog.getByRole('button', { name: 'Criar “Cliente VIP”' }).click();
  await dialog.getByLabel('Origem').fill('indicação');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Criar contato' }).click();

  await expect(page.getByRole('heading', { name: /Mariana Rocha/ })).toBeVisible();
  await expect(page.getByText('mariana@clinicaaurora.com.br')).toBeVisible();
  await expect(page.getByText('(11) 98877-6655')).toBeVisible();
  await expect(page.getByText('indicação')).toBeVisible();

  await page.getByLabel('Nova nota').fill('Pediu proposta para 3 unid.');
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByText('Pediu proposta para 3 unid.')).toBeVisible();
  // Editar a nota já salva.
  await page.getByRole('button', { name: 'Editar nota' }).click();
  await page.getByLabel('Editar a nota').fill('Pediu proposta para 3 unidades.');
  await page.getByRole('listitem').filter({ has: page.getByLabel('Editar a nota') }).getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Pediu proposta para 3 unidades.')).toBeVisible();

  await page.getByRole('button', { name: 'Agendar' }).click();
  const act = page.getByRole('dialog', { name: 'Nova atividade' });
  await act.getByLabel('Tipo').selectOption('call');
  await act.getByLabel('Título').fill('Ligar para apresentar a proposta');
  // Amanhã no fuso do navegador (São Paulo), não no da máquina que roda o teste.
  const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + 86400000));
  await act.getByLabel('Início').fill(`${tomorrow}T10:00`);
  await act.getByLabel('Lembrete').selectOption('30');
  await act.getByRole('button', { name: 'Criar atividade' }).click();
  await expect(page.getByRole('button', { name: 'Ligar para apresentar a proposta', exact: true })).toBeVisible();

  await page.locator('input[type=file]').setInputFiles({ name: 'proposta.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') });
  await expect(page.getByText('proposta.pdf')).toBeVisible();
  const html = await page.locator('input[type=file]').setInputFiles({ name: 'pagina.html', mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') });
  void html;
  await expect(page.getByText(/não são aceitos|Envie PDF/)).toBeVisible();

  await expect(page.getByText('Adicionou uma nota')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '20-contato');

  // Cadastro com o mesmo e-mail: o sistema avisa e oferece abrir o existente.
  await nav(page, 'Contatos');
  await page.getByRole('button', { name: 'Novo contato' }).click();
  const d2 = page.getByRole('dialog', { name: 'Novo contato' });
  await d2.getByLabel('Nome', { exact: true }).fill('Mari');
  await d2.getByLabel('E-mail 1', { exact: true }).fill('MARIANA@clinicaaurora.com.br');
  await d2.getByRole('button', { name: 'Criar contato' }).click();
  await expect(d2.getByText('Já existe cadastro com este e-mail ou telefone')).toBeVisible();
  await expect(d2.getByText('Mariana Rocha')).toBeVisible();
  await d2.getByRole('button', { name: 'Criar mesmo assim' }).click();
  await expect(page.getByRole('heading', { name: 'Mari', exact: true })).toBeVisible();
  await expect(page.getByText('Possível cadastro duplicado')).toBeVisible();
  await page.getByRole('button', { name: 'Mesclar aqui' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mesclar' }).click();
  await expect(page.getByText('Possível cadastro duplicado')).toHaveCount(0);
  // Fica o cadastro aberto, completado com o que faltava; nota e arquivo vêm junto.
  await expect(page.getByRole('heading', { name: 'Mari Rocha', exact: true })).toBeVisible();
  await expect(page.getByText('Pediu proposta para 3 unidades.')).toBeVisible();
  await expect(page.getByText('proposta.pdf')).toBeVisible();

  await nav(page, 'Contatos');
  await page.getByLabel('Buscar contatos').fill('clinicaaurora');
  await expect(page.getByText('1 contato encontrados')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '21-contatos');
});

test('negócios: funil padrão, quadro, regras de etapa, ganho e perda', async ({ page }) => {
  await loginAdmin(page);
  await nav(page, 'Negócios');
  await expect(page.getByRole('region', { name: 'Etapa Qualificação' })).toBeVisible();
  await page.getByRole('button', { name: 'Novo negócio' }).click();
  const dlg = page.getByRole('dialog', { name: 'Novo negócio' });
  await dlg.getByLabel('Título').fill('Implantação do CRM — Clínica Aurora');
  await dlg.getByLabel('Contato').fill('Mari');
  await dlg.getByRole('option', { name: /Mari/ }).first().click();
  await dlg.getByRole('button', { name: 'Criar negócio' }).click();
  await expect(page.getByRole('heading', { name: /Implantação do CRM/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Qualificação' })).toHaveAttribute('aria-current', 'step');

  // Proposta exige valor: a mudança é recusada com a explicação.
  await page.getByRole('navigation', { name: 'Etapas do funil' }).getByRole('button', { name: 'Proposta' }).click();
  await expect(page.getByText(/exige campos que faltam.*Informe o valor/)).toBeVisible();
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog', { name: 'Editar negócio' }).getByLabel(/^Valor/).fill('18.500,00');
  // Com previsão de fechamento: a página continua abrindo (antes a data quebrava a tela).
  await page.getByRole('dialog', { name: 'Editar negócio' }).getByLabel('Previsão de fechamento').fill('2026-11-15');
  await page.getByRole('dialog', { name: 'Editar negócio' }).getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('R$ 18.500,00').first()).toBeVisible();
  await expect(page.getByText('15 de nov. de 2026')).toBeVisible();
  // Editar de novo mantém a data no formulário.
  await page.getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByRole('dialog', { name: 'Editar negócio' }).getByLabel('Previsão de fechamento')).toHaveValue('2026-11-15');
  await page.getByRole('dialog', { name: 'Editar negócio' }).getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('navigation', { name: 'Etapas do funil' }).getByRole('button', { name: 'Proposta' }).click();
  await expect(page.getByRole('button', { name: 'Proposta' })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText('Qualificação → Proposta')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '22-negocio');

  // Quadro: arrastar para Negociação.
  await nav(page, 'Negócios');
  const card = page.getByRole('region', { name: 'Etapa Proposta' }).getByRole('article').filter({ hasText: 'Clínica Aurora' });
  await expect(card).toBeVisible();
  const target = page.getByRole('region', { name: 'Etapa Negociação' });
  await page.setViewportSize({ width: 1600, height: 900 });
  const from = await card.boundingBox();
  const to = await target.boundingBox();
  // Segura pela parte de baixo do cartão (o título é um link).
  await page.mouse.move(from!.x + 40, from!.y + from!.height - 14);
  await page.mouse.down();
  await page.mouse.move(from!.x + 60, from!.y + from!.height - 4, { steps: 5 });
  await page.mouse.move(to!.x + 80, to!.y + 120, { steps: 15 });
  await page.mouse.up();
  await expect(target.getByRole('article').filter({ hasText: 'Clínica Aurora' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Etapa Negociação' }).getByRole('article').filter({ hasText: 'Clínica Aurora' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '23-quadro');

  // Perdido pede o motivo; depois reabre e ganha. Abrir pelo quadro mostra o negócio (com a previsão).
  await page.getByRole('link', { name: /Implantação do CRM/ }).click();
  await expect(page.getByText('15 de nov. de 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Perdido' }).click();
  const lost = page.getByRole('dialog', { name: 'Marcar como perdido' });
  await expect(lost.getByRole('button', { name: 'Marcar como perdido' })).toBeDisabled();
  await lost.getByLabel('Motivo da perda').selectOption({ label: 'Preço' });
  await lost.getByRole('button', { name: 'Marcar como perdido' }).click();
  await expect(page.getByText(/Perdido em .* Motivo: Preço/)).toBeVisible();
  await page.getByRole('button', { name: 'Reabrir' }).click();
  await page.getByRole('button', { name: 'Ganho', exact: true }).click();
  await page.getByRole('dialog', { name: 'Marcar como ganho' }).getByRole('button', { name: 'Marcar como ganho' }).click();
  await expect(page.getByText(/^Ganho em/)).toBeVisible();
  // Fechado sai do quadro, mas continua acessível com todo o histórico pelo "Ver ganhos".
  await page.goto('/negocios');
  await page.getByRole('link', { name: 'Ver ganhos' }).click();
  await expect(page.getByLabel('Situação')).toHaveValue('won');
  await page.getByRole('region', { name: 'Lista de negócios' }).getByRole('link', { name: /Implantação do CRM/ }).click();
  await expect(page.getByText(/^Ganho em/)).toBeVisible();
});

test('dado inesperado num negócio mostra um aviso, sem derrubar o CRM', async ({ page }) => {
  await loginAdmin(page);
  const list = await (await page.request.get(`/api/v1/deals?q=${encodeURIComponent('Implantação do CRM')}&status=all`)).json() as { items: { id: string }[] };
  const href = `/negocios/${list.items[0]!.id}`;
  // Datas inválidas não quebram mais a tela.
  await page.route(/\/api\/v1\/deals\/[0-9a-f-]{36}$/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, expectedCloseDate: '2026-11-15T00:00:00.000Z', stageEnteredAt: 'data-quebrada', closedAt: 'x' } });
  });
  await page.goto(href!);
  await expect(page.getByRole('heading', { name: /Implantação do CRM/ })).toBeVisible();
  await expect(page.getByText('15 de nov. de 2026')).toBeVisible();
  await page.unroute(/\/api\/v1\/deals\/[0-9a-f-]{36}$/);
  // Qualquer outro erro de tela: aviso em português, com a mensagem, e o menu continua.
  await page.route(/\/api\/v1\/deals\/[0-9a-f-]{36}$/, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), participants: null } });
  });
  await page.goto(href!);
  await expect(page.getByRole('heading', { name: 'Não foi possível mostrar esta tela' })).toBeVisible();
  await expect(page.getByText(/versão: /)).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Negócios' })).toBeVisible();
  await expect(page.getByText(/^versão /)).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await expectAccessible(page);
});

test('leads: cadastrar e qualificar em negócio', async ({ page }) => {
  await loginAdmin(page);
  await nav(page, 'Leads');
  await page.getByRole('button', { name: 'Novo lead' }).click();
  const dlg = page.getByRole('dialog', { name: 'Novo lead' });
  await dlg.getByLabel('Título').fill('Orçamento pelo site');
  await dlg.getByLabel('Nome', { exact: true }).fill('Paulo');
  await dlg.getByLabel('E-mail').fill('paulo@padariapaulista.com.br');
  await dlg.getByLabel('Origem').fill('site');
  await dlg.getByRole('button', { name: 'Criar lead' }).click();
  await expect(page.getByRole('heading', { name: /Orçamento pelo site/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Qualificar' }).click();
  await page.getByRole('dialog', { name: 'Qualificar lead' }).getByLabel('Valor estimado (R$)').fill('4.800');
  await page.getByRole('dialog', { name: 'Qualificar lead' }).getByRole('button', { name: 'Qualificar e criar negócio' }).click();
  await expect(page).toHaveURL(/\/negocios\//);
  await expect(page.getByText('R$ 4.800,00').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lead qualificado' })).toBeVisible();
});

test('agenda e painel', async ({ page }) => {
  await loginAdmin(page);
  await nav(page, 'Agenda');
  await expect(page.getByRole('group', { name: 'Visão' })).toBeVisible();
  await page.getByRole('button', { name: 'Próximo' }).click();
  await page.getByRole('button', { name: 'Hoje' }).click();
  // A atividade é para amanhã: no sábado (ou perto da meia-noite) ela pode cair na semana seguinte.
  const task = page.getByText('Ligar para apresentar a proposta').first();
  if (!(await task.isVisible().catch(() => false))) {
    await page.waitForTimeout(500);
    if (!(await task.isVisible().catch(() => false))) await page.getByRole('button', { name: 'Próximo' }).click();
  }
  await expect(task).toBeVisible();
  await page.getByRole('button', { name: 'Mês' }).click();
  await expectAccessible(page);
  await shot(page, '24-agenda');
  await nav(page, 'Início');
  await expect(page.getByText('Em negociação')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Funil em aberto' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '25-painel');
});

test('importar planilha CSV com erro por linha', async ({ page }) => {
  await loginAdmin(page);
  await page.goto('/contatos/importar');
  const csv = ['Nome;E-mail;Telefone;Empresa', 'Ana Souza;ana@lote.com;11 91111-2222;Lote A', 'Bruno Lima;bruno@lote.com;;Lote A',
    ';sem-nome@lote.com;;', 'Carla Dias;carla@;21 3333-4444;Lote B'].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'contatos.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('heading', { name: '2. Ligue as colunas aos campos' })).toBeVisible();
  await expect(page.getByLabel('Campo para a coluna Nome')).toHaveValue('fullName');
  await expectAccessible(page);
  await shot(page, '26-importar');
  await page.getByRole('button', { name: 'Conferir antes de importar' }).click();
  // Prévia: o que vai acontecer, antes de gravar.
  await expect(page.getByRole('heading', { name: '3. Confira antes de importar' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '26b-importar-previa');
  await page.getByRole('button', { name: 'Importar 4 linhas' }).click();
  await expect(page.getByText('Concluída').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Linha 4')).toBeVisible();
  await expect(page.getByText(/Linha 5 .*E-mail inválido/)).toBeVisible();
  // Ana e Bruno pelo e-mail; Carla entrou só com o telefone, porque o e-mail era inválido.
  await page.goto('/contatos?q=lote.com');
  await expect(page.getByText('2 contatos encontrados')).toBeVisible();
  await page.goto('/contatos?q=Carla');
  await expect(page.getByText('1 contato encontrado')).toBeVisible();
});

test('planilha modelo: baixar, importar sem mexer em nada e reconhecer todas as colunas', async ({ page }) => {
  await loginAdmin(page);
  await page.goto('/contatos/importar');
  await expect(page.getByRole('table', { name: 'Exemplo de como preencher a planilha' })).toContainText('Primeiro nome');
  await expectAccessible(page);
  await shot(page, '27-planilha-modelo');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar planilha modelo' }).click()]);
  expect(download.suggestedFilename()).toBe('modelo-contatos.csv');
  const buffer = readFileSync((await download.path())!);
  expect(buffer.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  await page.locator('input[type=file]').setInputFiles({ name: download.suggestedFilename(), mimeType: 'text/csv', buffer });
  await expect(page.getByRole('heading', { name: '2. Ligue as colunas aos campos' })).toBeVisible();
  for (const [col, target] of [['Primeiro nome', 'firstName'], ['Sobrenome', 'lastName'], ['E-mail', 'email'], ['Telefone', 'phone'], ['Empresa', 'organization'],
    ['Aniversário', 'birthday'], ['Etiquetas', 'tags'], ['Responsável', 'ownerEmail'], ['Origem', 'source'], ['Cidade', 'city'], ['UF', 'state'], ['Cargo', 'jobTitle']] as const) {
    await expect(page.getByLabel(`Campo para a coluna ${col}`, { exact: true })).toHaveValue(target);
  }
  await page.getByRole('button', { name: 'Conferir antes de importar' }).click();
  await page.getByRole('button', { name: 'Importar 2 linhas' }).click();
  // Os dois entram; o responsável do exemplo (e-mail fictício) vira só um aviso na linha.
  await expect(async () => {
    await page.goto('/contatos?q=exemplo.com.br');
    await expect(page.getByText('2 contatos encontrados')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
});

test('Pipedrive: exportação de pessoas e de negócios entra sem erro', async ({ page }) => {
  test.setTimeout(120_000);
  await loginAdmin(page);
  const people = [
    '"Pessoa - Nome","Pessoa - Etiqueta","Pessoa - Organização","Pessoa - E-mail - Trabalho","Pessoa - E-mail - Residencial","Pessoa - E-mail - Outros","Pessoa - Telefone - Trabalho","Pessoa - Telefone - Residencial","Pessoa - Telefone - Celular","Pessoa - Telefone - Outros","Pessoa - Negócios fechados","Pessoa - Negócios em aberto","Pessoa - Próxima atividade em","Pessoa - Proprietário"',
    '"Drive Natty","","","natty.drive@hotmail.com","","","55 41 9794-7366","","","","0","1","","Servocar Consórcios"',
    '"Drive Iury","","","naopossuo@gmail.com","","","1 (774) 606-6570","","","","0","1","","Servocar Consórcios"',
    '"Drive Felipe","","","naopossuo@gmail.com","","","","","\'+55 83 9983-7655","","0","1","","Servocar Consórcios"',
  ].join('\n');
  await page.goto('/contatos/importar');
  await page.locator('input[type=file]').setInputFiles({ name: 'people-28381201-1.csv', mimeType: 'text/csv', buffer: Buffer.from(people) });
  await expect(page.getByLabel('Campo para a coluna Pessoa - Telefone - Trabalho', { exact: true })).toHaveValue('phone');
  await expect(page.getByLabel('Campo para a coluna Pessoa - Proprietário', { exact: true })).toHaveValue('ownerEmail');
  await page.getByRole('button', { name: 'Conferir antes de importar' }).click();
  await page.getByRole('button', { name: 'Importar 3 linhas' }).click();
  await expect(page.getByText('Tudo certo')).toBeVisible({ timeout: 30_000 });

  // Negócios › Importar: a planilha do Pipedrive é reconhecida sozinha.
  await page.goto('/negocios');
  await page.getByRole('link', { name: 'Importar' }).click();
  const deals = [
    '"Negócio - Título","Negócio - Valor","Negócio - Organização","Negócio - Pessoa de contato","Negócio - Data de fechamento esperada","Negócio - Próxima atividade em","Negócio - Proprietário"',
    '"Drive Natty","200000","","Drive Natty","","","Servocar Consórcios"',
    '"Drive Iury","547812.9","","Drive Iury","","2026-12-12","Servocar Consórcios"',
    '"Drive Felipe","0","","Drive Felipe","","","Servocar Consórcios"',
  ].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'deals-28381201-3.csv', mimeType: 'text/csv', buffer: Buffer.from(deals) });
  await expect(page.getByLabel('Campo para a coluna Negócio - Valor', { exact: true })).toHaveValue('value');
  await expect(page.getByLabel('Campo para a coluna Negócio - Pessoa de contato', { exact: true })).toHaveValue('contactName');
  await expect(page.getByLabel('Funil que recebe os negócios')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '28-importar-negocios-pipedrive');
  await page.getByRole('button', { name: 'Importar 3 linhas' }).click();
  await expect(page.getByText('Tudo certo')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Ver negócios' }).click();
  const list = page.getByRole('region', { name: 'Lista de negócios' });
  await expect(list).toContainText('Drive Iury');
  await expect(list).toContainText('547.812,90');
  // A pessoa do negócio é a do contato importado, com o telefone arrumado.
  const r = await (await page.request.get('/api/v1/contacts?q=Drive%20Felipe')).json() as { items: { phone: string | null }[] };
  expect(r.items[0]!.phone).toBe('+5583999837655');
});

test('contatos em lote: excluir os criados por uma importação e restaurar da lixeira', async ({ page }) => {
  await loginAdmin(page);
  await page.goto('/contatos/lote');
  await expect(page.getByRole('heading', { name: 'Gerenciar contatos em lote' })).toBeVisible();
  const select = page.getByLabel('Etiqueta', { exact: true });
  const option = await select.locator('option', { hasText: /^IMPORTACAO_/ }).first().textContent();
  await select.selectOption({ label: option! });
  await expect(page.getByText('Contatos encontrados:')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '29-contatos-em-lote');
  await page.getByRole('button', { name: /^Excluir \d+ contato/ }).click();
  await page.getByLabel(/Digite o nome da etiqueta/).fill(option!);
  await page.getByRole('button', { name: 'Excluir contatos' }).click();
  await expect(page.getByText(/foram para a lixeira/)).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar' }).first().click();
  await expect(page.getByText(/contato\(s\) restaurado\(s\)\./)).toBeVisible();
});

test('funis: arquivar, ver nos arquivados, renomear, desarquivar; limpar negócios e excluir', async ({ page }) => {
  await loginAdmin(page);
  const pipe = await (await page.request.post('/api/v1/pipelines', { data: { name: 'Funil de Teste E2E' }, headers: { 'x-crm-request': '1' } })).json() as { id: string };
  for (const t of ['Lote 1', 'Lote 2']) await page.request.post('/api/v1/deals', { data: { pipelineId: pipe.id, title: t }, headers: { 'x-crm-request': '1' } });
  await page.goto('/configuracoes/funis');
  await page.getByRole('list', { name: 'Funis ativos' }).getByRole('button', { name: /Funil de Teste E2E/ }).click();
  await page.getByRole('button', { name: 'Arquivar' }).click();
  await expect(page.getByRole('list', { name: 'Funis arquivados' })).toContainText('Funil de Teste E2E');
  await page.getByRole('list', { name: 'Funis arquivados' }).getByRole('button', { name: /Funil de Teste E2E/ }).click();
  await expect(page.getByText(/Funil arquivado: não aparece em Negócios/)).toBeVisible();
  await page.getByLabel('Nome', { exact: true }).fill('Funil de Teste E2E (antigo)');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(page.getByText('Nome salvo.')).toBeVisible();
  await page.getByRole('button', { name: 'Desarquivar' }).click();
  await expect(page.getByRole('list', { name: 'Funis ativos' })).toContainText('Funil de Teste E2E (antigo)');
  // Limpar os negócios: só com o nome digitado.
  await page.getByRole('button', { name: 'Limpar negócios' }).click();
  const d = page.getByRole('dialog', { name: /Limpar negócios de/ });
  await expect(d.getByRole('button', { name: 'Apagar negócios' })).toBeDisabled();
  // Maiúsculas e espaços a mais não atrapalham.
  await d.getByLabel(/Para confirmar, digite o nome do funil/).fill('  FUNIL de teste\u00a0 e2e (antigo) ');
  await expect(d.getByRole('button', { name: 'Apagar negócios' })).toBeEnabled();
  await expectAccessible(page);
  await shot(page, '29-limpar-negocios');
  await d.getByRole('button', { name: 'Apagar negócios' }).click();
  await expect(page.getByText('2 negócio(s) apagado(s).')).toBeVisible();
  await page.getByRole('button', { name: 'Excluir funil' }).click();
  const x = page.getByRole('dialog', { name: /Excluir o funil/ });
  await x.getByLabel(/Para confirmar, digite o nome do funil/).fill('Funil de Teste E2E (antigo)');
  await x.getByRole('button', { name: 'Excluir funil' }).click();
  await expect(page.getByRole('list', { name: 'Funis ativos' })).not.toContainText('Funil de Teste E2E');
});

test('configurações do CRM: funis e campos', async ({ page }) => {
  await loginAdmin(page);
  await page.goto('/configuracoes/funis');
  await expect(page.getByRole('heading', { name: 'Etapas' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '27-funis');
  await page.goto('/configuracoes/campos');
  await page.getByRole('button', { name: 'Novo campo' }).click();
  const dlg = page.getByRole('dialog', { name: 'Novo campo' });
  await dlg.getByLabel('Rótulo').fill('Número de unidades');
  await expect(dlg.getByLabel('Chave')).toHaveValue('numero_de_unidades');
  await dlg.getByLabel('Tipo').selectOption('number');
  await dlg.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Número de unidades')).toBeVisible();
  await expectAccessible(page);
});
