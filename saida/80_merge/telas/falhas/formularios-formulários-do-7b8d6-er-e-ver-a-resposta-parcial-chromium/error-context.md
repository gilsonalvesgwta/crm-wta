# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: formularios.spec.ts >> formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial
- Location: e2e/formularios.spec.ts:10:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "color-contrast: p, label[for=\"f-nome\"], label[for=\"f-whatsapp\"], .btn, .hint, kbd",
+ ]
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - alert [ref=e2]: CRM WTA
  - generic [ref=e3]:
    - navigation "Menu principal" [ref=e4]:
      - img "WTA" [ref=e6]
      - generic [ref=e7]:
        - paragraph [ref=e8]: Trabalho
        - link "Início" [ref=e9] [cursor=pointer]:
          - /url: /inicio
        - link "Conversas" [ref=e13] [cursor=pointer]:
          - /url: /conversas
        - link "Negócios" [ref=e17] [cursor=pointer]:
          - /url: /negocios
        - link "Pós-venda" [ref=e23] [cursor=pointer]:
          - /url: /pos-venda
        - link "Leads" [ref=e26] [cursor=pointer]:
          - /url: /leads
        - link "Contatos" [ref=e30] [cursor=pointer]:
          - /url: /contatos
        - link "Organizações" [ref=e36] [cursor=pointer]:
          - /url: /organizacoes
        - link "Automações" [ref=e40] [cursor=pointer]:
          - /url: /automacoes
        - link "Formulários" [ref=e43] [cursor=pointer]:
          - /url: /formularios
        - link "Campanhas" [ref=e47] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=e51] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=e56] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=e60] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=e63]:
        - link "Plataforma" [ref=e64] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=e69] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=e73] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=e77]: versão dev
    - generic [ref=e78]:
      - banner [ref=e79]:
        - 'button "Avisos: 4 não lidos" [ref=e81]':
          - generic [aria-hidden] [ref=e85]: "4"
        - generic [ref=e86]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=e88]: GA
      - main [ref=e89]:
        - generic [ref=e90]:
          - generic [ref=e91]:
            - link "Formulários" [ref=e92] [cursor=pointer]:
              - /url: /formularios
            - generic [ref=e95]:
              - generic [ref=e96]:
                - heading "Consultoria de Consórcio — Servocar No ar" [level=1] [ref=e97]:
                  - generic [ref=e98]:
                    - text: Consultoria de Consórcio — Servocar
                    - generic [ref=e99]: No ar
                - generic [ref=e100]: Publicado em 10/12/2026, 08:43
              - generic [ref=e101]:
                - button "Pausar" [ref=e102]
                - button "Tirar do ar" [ref=e106]
                - button "Arquivar formulário" [ref=e107]
          - generic [ref=e111]:
            - generic [ref=e112]:
              - generic [ref=e113]:
                - generic [ref=e115]:
                  - heading "Links para divulgar" [level=2] [ref=e116]
                  - generic [ref=e117]: Use o link nos anúncios. Com os parâmetros do Meta, cada lead chega com a campanha, o conjunto e o anúncio de origem.
                - generic [ref=e119]:
                  - generic [ref=e120]:
                    - code [ref=e121]: https://f.wtatech.com.br/wta/consultoria-consorcio
                    - button "Copiar link" [ref=e122]
                    - link "Abrir" [ref=e126] [cursor=pointer]:
                      - /url: https://f.wtatech.com.br/wta/consultoria-consorcio
                  - generic [ref=e131]:
                    - generic [ref=e132]:
                      - generic [ref=e133]: Final do link
                      - textbox "Final do link" [ref=e135]: consultoria-consorcio
                      - paragraph [ref=e136]: https://f.wtatech.com.br/wta/consultoria-consorcio
                    - generic [ref=e137]:
                      - generic [ref=e138]: Link curto (opcional)
                      - textbox "Link curto (opcional)" [ref=e140]
                      - paragraph [ref=e141]: "Único em toda a plataforma. Ex.: consultoria-consorcio"
                    - button "Salvar links" [ref=e143]
                  - generic [ref=e144]:
                    - generic [ref=e145]:
                      - generic [ref=e146]: Parâmetros de URL para os anúncios do Meta
                      - button "Copiar parâmetros" [ref=e147]
                    - code [ref=e151]: "utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{adset.name}}&utm_id={{campaign.id}}&ad_id={{ad.id}}"
                    - paragraph [ref=e152]: No Gerenciador de Anúncios, cole em Rastreamento › Parâmetros de URL, em cada anúncio.
                  - generic [ref=e153]:
                    - generic [ref=e154]:
                      - generic [ref=e155]: Código para incorporar no seu site
                      - button "Copiar código" [ref=e156]
                    - code [ref=e160]: <iframe src="https://f.wtatech.com.br/wta/consultoria-consorcio" title="Consultoria de Consórcio — Servocar" style="width:100%;height:720px;border:0" allow="clipboard-write"></iframe>
              - generic [ref=e161]:
                - generic [ref=e162]:
                  - generic [ref=e163]:
                    - heading "Respostas" [level=2] [ref=e164]
                    - generic [ref=e165]: "Cada resposta é gravada a cada pergunta: quem parou no meio também aparece aqui, com a última pergunta que viu."
                  - button "Atualizar" [ref=e166]
                - generic [ref=e170]:
                  - tablist "Filtrar respostas" [ref=e171]:
                    - tab "Todas" [selected] [ref=e172]
                    - tab "Leads" [ref=e173]
                    - tab "Qualificados" [ref=e174]
                    - tab "Não qualificados" [ref=e175]
                    - tab "Agendados" [ref=e176]
                    - tab "Parou no meio" [ref=e177]
                    - tab "Concluídas" [ref=e178]
                    - tab "Sem contato" [ref=e179]
                  - paragraph [ref=e180]: Nenhuma resposta neste filtro.
            - generic [ref=e181]:
              - generic [ref=e183]:
                - heading "Pré-visualização" [level=2] [ref=e184]
                - generic [ref=e185]: Rascunho, sem gravar respostas e sem disparar eventos.
              - iframe [ref=e187]:
                - main [ref=f2e3]:
                  - generic [ref=f2e7]:
                    - generic [ref=f2e8]: Consultoria individual gratuita
                    - heading "Sua estratégia personalizada para construir patrimônio com consórcio" [level=1] [ref=f2e10]
                    - paragraph [ref=f2e11]:
                      - text: "Responda em 2 minutos e agende uma conversa individual com o Rhus. Você sai com um plano feito para o seu momento:"
                      - strong [ref=f2e12]: quanto investir, em quanto tempo e como transformar isso em patrimônio, renda ou capital
                      - text: — com base nos seus objetivos.
                    - generic [ref=f2e13]: Destinado a quem pode investir a partir de R$1.000 por mês ou tem uma reserva guardada.
                    - generic [ref=f2e19]:
                      - generic [ref=f2e20]: 36 anos de mercado
                      - paragraph [ref=f2e21]: Sua estratégia será desenvolvida e implementada por uma empresa familiar com 36 anos de atuação na área de consórcios, com diversos reconhecimentos nacionais e internacionais.
                    - generic [ref=f2e22]:
                      - button "Montar minha estratégia patrimonial" [ref=f2e23] [cursor=pointer]
                      - generic [ref=f2e26]: Leva 2 minutos
                  - generic [ref=f2e30]: PRÉ-VISUALIZAÇÃO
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