# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: formularios.spec.ts >> formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial
- Location: e2e/formularios.spec.ts:15:1

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /\/entrar\/verificacao/
Received string:  "http://localhost:3000/inicio"
Timeout: 5000ms

Call log:
  - Expect "toHaveURL" with timeout 5000ms
    2 × locator resolved to <html lang="pt-BR" data-theme="light" class="A9TxyG_variable c4cSmq_variable">…</html>
      - unexpected value "http://localhost:3000/entrar"
    12 × locator resolved to <html lang="pt-BR" data-theme="light" class="A9TxyG_variable c4cSmq_variable">…</html>
       - unexpected value "http://localhost:3000/inicio"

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
  - heading "Olá, Gilson" [level=1]
  - paragraph: WTA Gestão e Automações · quinta-feira, 10 de dezembro
  - combobox "Período":
    - option "Este mês" [selected]
    - option "Últimos 30 dias"
    - option "Este trimestre"
    - option "Este ano"
  - combobox "Pessoa":
    - option "Todas as pessoas" [selected]
    - option "Só eu"
    - option "Rita Campos"
  - status:
    - text: Você administra esta empresa. Ative a verificação em duas etapas para abrir as configurações.
    - link "Ativar agora":
      - /url: /conta#dois-fatores
  - group "Visão do painel":
    - button "Visão comercial" [pressed]
    - button "Indicadores comerciais"
    - button "Operação de atendimento"
    - button "KPIs"
  - region "Indicadores":
    - link "Em negociação R$ 0 0 negócios · ponderado R$ 0":
      - /url: /negocios
      - paragraph: Em negociação
      - paragraph: R$ 0
      - paragraph: 0 negócios · ponderado R$ 0
    - paragraph: Ganho neste mês
    - paragraph: R$ 0
    - paragraph: 0 negócios · ticket —
    - paragraph: Taxa de ganho
    - paragraph: —
    - paragraph: 0 ganhos e 0 perdidos neste mês
    - link "Leads neste mês 0 0 qualificados · conversão —":
      - /url: /leads
      - paragraph: Leads neste mês
      - paragraph: "0"
      - paragraph: 0 qualificados · conversão —
  - heading "Funil em aberto" [level=2]
  - text: Valor e quantidade por etapa, hoje.
  - list:
    - listitem: Qualificação R$ 0 · 0
    - listitem: Contato feito R$ 0 · 0
    - listitem: Proposta R$ 0 · 0
    - listitem: Negociação R$ 0 · 0
  - heading "Leads por origem" [level=2]
  - text: Neste mês
  - paragraph: Nenhum lead no período.
  - heading "Motivos de perda" [level=2]
  - text: Neste mês
  - paragraph: Nenhuma perda no período.
  - heading "Sua agenda hoje" [level=2]
  - link "Abrir agenda":
    - /url: /agenda?visao=dia
  - link "0 atrasadas":
    - /url: /agenda?visao=tarefas&prazo=overdue
  - text: 0 hoje
  - paragraph: Nada agendado para hoje.
  - heading "Segurança da conta" [level=2]
  - paragraph: Verificação em duas etapas desligada
  - link "Abrir conta e segurança":
    - /url: /conta
  - heading "Base de contatos" [level=2]
  - paragraph: "0"
  - paragraph: 0 novos neste mês
```

# Test source

```ts
  1  | import { createHash, createHmac } from 'node:crypto';
  2  | import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
  3  | import path from 'node:path';
  4  | import { execFileSync } from 'node:child_process';
  5  | import AxeBuilder from '@axe-core/playwright';
  6  | import { expect, type Page } from '@playwright/test';
  7  | 
  8  | export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'dono@wta.test';
  9  | export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'senha inicial forte 2026';
  10 | const MAIL_DIR = process.env.MAIL_DIR ?? '/tmp/crm-mail';
  11 | const SHOTS = process.env.E2E_SHOTS ?? 'e2e-shots';
  12 | 
  13 | /** Último e-mail enviado para o endereço, lido da pasta do MAIL_MODE=file. */
  14 | export function lastMailTo(to: string): { subject: string; text: string } {
  15 |   const files = readdirSync(MAIL_DIR).sort();
  16 |   for (const f of files.reverse()) {
  17 |     const m = JSON.parse(readFileSync(path.join(MAIL_DIR, f), 'utf8')) as { to: string; subject: string; text: string };
  18 |     if (m.to === to) return m;
  19 |   }
  20 |   throw new Error(`nenhum e-mail para ${to}`);
  21 | }
  22 | 
  23 | export function linkFrom(text: string): string {
  24 |   const m = /(https?:\/\/\S+)/.exec(text);
  25 |   if (!m) throw new Error('e-mail sem link');
  26 |   const u = new URL(m[1]!);
  27 |   return u.pathname + u.search;
  28 | }
  29 | 
  30 | /** Executa SQL no banco do CRM como superusuário (só preparo de dados de teste). */
  31 | export function sql(statement: string): string {
  32 |   return execFileSync('psql', [process.env.E2E_ADMIN_DATABASE_URL!, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', statement], { encoding: 'utf8' });
  33 | }
  34 | 
  35 | export function sha256Hex(s: string): string {
  36 |   return createHash('sha256').update(s).digest('hex');
  37 | }
  38 | 
  39 | const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  40 | export function totp(base32: string, at = Date.now()): string {
  41 |   let bits = 0, value = 0;
  42 |   const bytes: number[] = [];
  43 |   for (const ch of base32.replace(/\s/g, '').toUpperCase()) {
  44 |     value = (value << 5) | B32.indexOf(ch);
  45 |     bits += 5;
  46 |     if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  47 |   }
  48 |   const counter = Buffer.alloc(8);
  49 |   counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  50 |   const mac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  51 |   const o = mac[mac.length - 1]! & 15;
  52 |   const bin = ((mac[o]! & 127) << 24) | (mac[o + 1]! << 16) | (mac[o + 2]! << 8) | mac[o + 3]!;
  53 |   return (bin % 1_000_000).toString().padStart(6, '0');
  54 | }
  55 | 
  56 | export async function shot(page: Page, name: string): Promise<void> {
  57 |   mkdirSync(SHOTS, { recursive: true });
  58 |   await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  59 | }
  60 | 
  61 | /** Sem violações de acessibilidade graves ou críticas (axe, WCAG 2.2 AA). */
  62 | export async function expectAccessible(page: Page): Promise<void> {
  63 |   // Painéis que ainda carregam mudam a página no meio da análise.
  64 |   await page.waitForLoadState('networkidle').catch(() => undefined);
  65 |   const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  66 |   const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  67 |   expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  68 | }
  69 | 
  70 | export async function login(page: Page, email: string, password: string): Promise<void> {
  71 |   await page.goto('/entrar');
  72 |   await page.getByLabel('E-mail').fill(email);
  73 |   await page.getByLabel('Senha', { exact: true }).fill(password);
  74 |   await page.getByRole('button', { name: 'Entrar' }).click();
  75 | }
  76 | 
  77 | /** Avisos da página (o anunciador de rotas do Next também usa role="alert"). */
  78 | export function alertBox(page: Page) {
  79 |   return page.locator('[role="alert"]:not(#__next-route-announcer__)');
  80 | }
  81 | 
  82 | const SECRET_FILE = path.join(process.env.MAIL_DIR ?? '/tmp/crm-mail', '..', 'e2e-admin-totp.txt');
  83 | export function saveAdminSecret(secret: string): void {
  84 |   writeFileSync(SECRET_FILE, secret);
  85 | }
  86 | 
  87 | /** Entra como o administrador, que já tem a verificação em duas etapas ativa. */
  88 | export async function loginAdmin(page: Page): Promise<void> {
  89 |   const secret = readFileSync(SECRET_FILE, 'utf8').trim();
  90 |   await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
> 91 |   await expect(page).toHaveURL(/\/entrar\/verificacao/);
     |                      ^ Error: expect(page).toHaveURL(expected) failed
  92 |   await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
  93 |   await page.getByRole('button', { name: 'Confirmar' }).click();
  94 |   await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  95 | }
  96 | 
```