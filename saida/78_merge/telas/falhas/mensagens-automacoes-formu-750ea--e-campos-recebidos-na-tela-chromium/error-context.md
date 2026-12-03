# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mensagens-automacoes.spec.ts >> formulário externo: endereço exclusivo, envio sem chave e campos recebidos na tela
- Location: e2e/mensagens-automacoes.spec.ts:99:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "scrollable-region-focusable: pre",
+ ]
```

# Page snapshot

```yaml
- generic [ref=f1e1]:
  - alert [ref=f1e2]
  - generic [ref=f1e3]:
    - navigation "Menu principal" [ref=f1e4]:
      - img "WTA" [ref=f1e6]
      - generic [ref=f1e7]:
        - paragraph [ref=f1e8]: Trabalho
        - link "Início" [ref=f1e9] [cursor=pointer]:
          - /url: /inicio
        - link "Conversas" [ref=f1e13] [cursor=pointer]:
          - /url: /conversas
        - link "Negócios" [ref=f1e17] [cursor=pointer]:
          - /url: /negocios
        - link "Pós-venda" [ref=f1e23] [cursor=pointer]:
          - /url: /pos-venda
        - link "Leads" [ref=f1e26] [cursor=pointer]:
          - /url: /leads
        - link "Contatos" [ref=f1e30] [cursor=pointer]:
          - /url: /contatos
        - link "Organizações" [ref=f1e36] [cursor=pointer]:
          - /url: /organizacoes
        - link "Automações" [ref=f1e40] [cursor=pointer]:
          - /url: /automacoes
        - link "Campanhas" [ref=f1e43] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=f1e47] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=f1e52] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=f1e56] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=f1e59]:
        - link "Plataforma" [ref=f1e60] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=f1e65] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=f1e69] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=f1e73]: versão dev
    - generic [ref=f1e74]:
      - banner [ref=f1e75]:
        - 'button "Avisos: 4 não lidos" [ref=f1e77]':
          - generic [aria-hidden] [ref=f1e81]: "4"
        - generic [ref=f1e82]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=f1e84]: GA
      - main [ref=f1e85]:
        - generic [ref=f1e86]:
          - heading "Configurações" [level=1] [ref=f1e87]
          - navigation "Seções de configurações" [ref=f1e88]:
            - list [ref=f1e89]:
              - listitem [ref=f1e90]:
                - link "Empresa" [ref=f1e91] [cursor=pointer]:
                  - /url: /configuracoes/empresa
              - listitem [ref=f1e92]:
                - link "Identidade visual" [ref=f1e93] [cursor=pointer]:
                  - /url: /configuracoes/identidade-visual
              - listitem [ref=f1e94]:
                - link "Domínio próprio" [ref=f1e95] [cursor=pointer]:
                  - /url: /configuracoes/dominio
              - listitem [ref=f1e96]:
                - link "Canais" [ref=f1e97] [cursor=pointer]:
                  - /url: /configuracoes/canais
              - listitem [ref=f1e98]:
                - link "Formulários" [ref=f1e99] [cursor=pointer]:
                  - /url: /configuracoes/formularios
              - listitem [ref=f1e100]:
                - link "API e n8n" [ref=f1e101] [cursor=pointer]:
                  - /url: /configuracoes/integracoes
              - listitem [ref=f1e102]:
                - link "Usuários" [ref=f1e103] [cursor=pointer]:
                  - /url: /configuracoes/usuarios
              - listitem [ref=f1e104]:
                - link "Equipes" [ref=f1e105] [cursor=pointer]:
                  - /url: /configuracoes/equipes
              - listitem [ref=f1e106]:
                - link "Perfis e permissões" [ref=f1e107] [cursor=pointer]:
                  - /url: /configuracoes/perfis
              - listitem [ref=f1e108]:
                - link "Funis" [ref=f1e109] [cursor=pointer]:
                  - /url: /configuracoes/funis
              - listitem [ref=f1e110]:
                - link "Campos" [ref=f1e111] [cursor=pointer]:
                  - /url: /configuracoes/campos
              - listitem [ref=f1e112]:
                - link "Ganho e perda" [ref=f1e113] [cursor=pointer]:
                  - /url: /configuracoes/motivos
              - listitem [ref=f1e114]:
                - link "Produtos" [ref=f1e115] [cursor=pointer]:
                  - /url: /configuracoes/produtos
              - listitem [ref=f1e116]:
                - link "Etiquetas" [ref=f1e117] [cursor=pointer]:
                  - /url: /configuracoes/etiquetas
              - listitem [ref=f1e118]:
                - link "Distribuição de leads" [ref=f1e119] [cursor=pointer]:
                  - /url: /configuracoes/distribuicao
              - listitem [ref=f1e120]:
                - link "Auditoria" [ref=f1e121] [cursor=pointer]:
                  - /url: /configuracoes/auditoria
              - listitem [ref=f1e122]:
                - link "Cópias de segurança" [ref=f1e123] [cursor=pointer]:
                  - /url: /configuracoes/backup
          - generic [ref=f1e125]:
            - generic [ref=f1e126]:
              - generic [ref=f1e127]:
                - heading "Formulários" [level=2] [ref=f1e128]
                - generic [ref=f1e129]: "Receba os leads da sua página de captura, Elementor, Typeform, Tally ou qualquer formulário direto no CRM: crie o formulário aqui e cole o endereço no webhook da ferramenta."
              - button "Novo formulário" [ref=f1e130]
            - list [ref=f1e133]:
              - listitem [ref=f1e134]:
                - generic [ref=f1e135]:
                  - generic [ref=f1e136]:
                    - paragraph [ref=f1e137]:
                      - text: Página de captura
                      - generic [ref=f1e138]: Recebendo
                    - paragraph [ref=f1e139]: Só o contato (sem negócio) · responsável Gilson Alves · 1 recebido(s) · último 03/12/2026, 10:54
                  - generic [ref=f1e140]:
                    - button "Editar" [ref=f1e141]
                    - button "Novo endereço" [ref=f1e145]
                    - button "Excluir Página de captura" [ref=f1e151]
                - generic [ref=f1e155]:
                  - code [ref=f1e156]: http://localhost:3000/api/v1/public/formularios/5237ebfa-219a-4b35-b270-203bf03da357.AKYGUN0UaGsJ8kLnKZnDh9TDd6PAF6Pm
                  - button "Copiar endereço" [ref=f1e157]
                - button "Como usar e campos recebidos" [expanded] [active] [ref=f1e161]
                - generic [ref=f1e164]:
                  - region "Campos do último envio" [ref=f1e165]:
                    - heading "Campos do último envio" [level=3] [ref=f1e166]
                    - table [ref=f1e168]:
                      - rowgroup [ref=f1e169]:
                        - row [ref=f1e170]:
                          - columnheader "Campo" [ref=f1e171]
                          - columnheader "Valor" [ref=f1e172]
                          - columnheader "Virou" [ref=f1e173]
                      - rowgroup [ref=f1e174]:
                        - row [ref=f1e175]:
                          - cell "nome" [ref=f1e176]
                          - cell "Lúcia Prado" [ref=f1e177]
                          - cell "Nome" [ref=f1e178]
                        - row [ref=f1e179]:
                          - cell "whatsapp" [ref=f1e180]
                          - cell "11 98888-7777" [ref=f1e181]
                          - cell "Telefone" [ref=f1e182]
                        - row [ref=f1e183]:
                          - cell "Qual seu objetivo?" [ref=f1e184]
                          - cell "Imóvel" [ref=f1e185]
                          - cell "Resposta (na nota)" [ref=f1e186]
                  - generic [ref=f1e187]:
                    - list [ref=f1e188]:
                      - listitem [ref=f1e189]:
                        - strong [ref=f1e190]: "Elementor:"
                        - text: no formulário, em “Ações após o envio”, adicione
                        - strong [ref=f1e191]: Webhook
                        - text: e cole o endereço no campo “URL do Webhook”.
                      - listitem [ref=f1e192]:
                        - strong [ref=f1e193]: "WordPress (Contact Form 7, WPForms, Gravity Forms):"
                        - text: use o complemento de webhook da ferramenta e cole o endereço (método POST).
                      - listitem [ref=f1e194]:
                        - strong [ref=f1e195]: "Typeform, Tally, Jotform, Google Forms com complemento:"
                        - text: em Integrações/Conectar, escolha
                        - strong [ref=f1e196]: Webhooks
                        - text: e cole o endereço.
                      - listitem [ref=f1e197]:
                        - strong [ref=f1e198]: "Página feita à mão (HTML):"
                        - text: use o endereço no
                        - code [ref=f1e199]: action
                        - text: do formulário, como no exemplo abaixo. Depois do envio a pessoa vê a página de obrigado.
                    - generic [ref=f1e200]:
                      - generic [ref=f1e201]:
                        - generic [ref=f1e202]: Exemplo de formulário HTML
                        - button "Copiar exemplo" [ref=f1e203]
                      - generic [ref=f1e207]: "<form action=\"http://localhost:3000/api/v1/public/formularios/5237ebfa-219a-4b35-b270-203bf03da357.AKYGUN0UaGsJ8kLnKZnDh9TDd6PAF6Pm\" method=\"POST\"> <input name=\"nome\" placeholder=\"Seu nome\" required> <input name=\"whatsapp\" placeholder=\"WhatsApp com DDD\" required> <input name=\"email\" type=\"email\" placeholder=\"Seu e-mail\"> <!-- Outras perguntas: qualquer nome de campo vai para a nota --> <input name=\"Qual seu objetivo?\" placeholder=\"Qual seu objetivo?\"> <!-- Isca contra robôs: deixe escondido --> <input name=\"_gotcha\" style=\"display:none\" tabindex=\"-1\" autocomplete=\"off\"> <button type=\"submit\">Quero receber contato</button> </form>"
                    - paragraph [ref=f1e208]: O CRM reconhece sozinho nome, sobrenome, e-mail, telefone/WhatsApp e as UTMs (utm_source, utm_campaign, utm_content…). Todo o resto vai para a nota do negócio, com o nome da pergunta. Para saber de qual anúncio veio, coloque as UTMs no link do anúncio e campos ocultos com elas no formulário.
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
> 67 |   expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
     |                                                                                               ^ Error: expect(received).toEqual(expected) // deep equality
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
  91 |   await expect(page).toHaveURL(/\/entrar\/verificacao/);
  92 |   await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
  93 |   await page.getByRole('button', { name: 'Confirmar' }).click();
  94 |   await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  95 | }
  96 | 
```