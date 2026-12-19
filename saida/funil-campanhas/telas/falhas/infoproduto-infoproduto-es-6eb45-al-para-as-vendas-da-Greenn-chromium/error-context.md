# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: infoproduto.spec.ts >> infoproduto: escolher o nicho muda o painel inicial para as vendas da Greenn
- Location: e2e/infoproduto.spec.ts:9:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 4

- Array []
+ Array [
+   "scrollable-region-focusable: .px-5.py-4:nth-child(2) > .overflow-x-auto",
+   "target-size: fieldset:nth-child(1) > label:nth-child(2) > input, fieldset:nth-child(1) > label:nth-child(3) > input, label[title=\"Custo por mil impressões.\"] > input, fieldset:nth-child(1) > label:nth-child(5) > input, label[title=\"Cliques no link ÷ impressões.\"] > input, label[title=\"Custo por clique no link.\"] > input, fieldset:nth-child(1) > label:nth-child(8) > input, fieldset:nth-child(1) > label:nth-child(9) > input, fieldset:nth-child(1) > label:nth-child(10) > input, label[title=\"Pixel: adicionou ao carrinho.\"] > input, label[title=\"Pixel: abriu o checkout.\"] > input, label:nth-child(13) > input, label:nth-child(14) > input, label:nth-child(15) > input, label:nth-child(16) > input, label:nth-child(17) > input, fieldset:nth-child(2) > label:nth-child(2) > input, label[title=\"Investimento ÷ leads no CRM.\"] > input, fieldset:nth-child(3) > label:nth-child(2) > input, fieldset:nth-child(3) > label:nth-child(3) > input, fieldset:nth-child(3) > label:nth-child(4) > input, label[title=\"Order bumps ÷ vendas.\"] > input, fieldset:nth-child(3) > label:nth-child(6) > input, fieldset:nth-child(3) > label:nth-child(7) > input, label[title=\"Investimento ÷ vendas.\"] > input, fieldset:nth-child(3) > label:nth-child(9) > input, fieldset:nth-child(3) > label:nth-child(10) > input, label[title=\"Vendas ÷ cliques no link.\"] > input",
+ ]
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - alert [ref=e2]: Olá, Gilson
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
        - link "Webinários" [ref=e47] [cursor=pointer]:
          - /url: /webinarios
        - link "Campanhas" [ref=e51] [cursor=pointer]:
          - /url: /campanhas
        - link "Instagram" [ref=e55] [cursor=pointer]:
          - /url: /instagram
        - link "WhatsApp" [ref=e60] [cursor=pointer]:
          - /url: /whatsapp
        - link "Agenda" [ref=e64] [cursor=pointer]:
          - /url: /agenda
      - generic [ref=e67]:
        - link "Plataforma" [ref=e68] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=e73] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=e77] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=e81]: versão dev
    - generic [ref=e82]:
      - banner [ref=e83]:
        - 'button "Avisos: 4 não lidos" [ref=e85]':
          - generic [aria-hidden] [ref=e89]: "4"
        - generic [ref=e90]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=e92]: GA
      - main [ref=e93]:
        - generic [ref=e94]:
          - generic [ref=e96]:
            - heading "Olá, Gilson" [level=1] [ref=e97]
            - paragraph [ref=e98]: WTA Gestão e Automações · sábado, 19 de dezembro
          - group "Visão do painel" [ref=e99]:
            - button "Vendas" [ref=e100]
            - button "Visão comercial" [ref=e101]
            - button "Indicadores comerciais" [ref=e102]
            - button "Operação de atendimento" [ref=e103]
            - button "KPIs" [ref=e104]
            - button "Funil de campanhas" [pressed] [ref=e105]
          - generic [ref=e106]:
            - generic [ref=e107]:
              - group "Período" [ref=e109]:
                - button "Hoje" [ref=e110]
                - button "Ontem" [ref=e111]
                - button "3 dias" [ref=e112]
                - button "7 dias" [ref=e113]
                - button "30 dias" [pressed] [ref=e114]
                - button "Este mês" [ref=e115]
                - button "Mês passado" [ref=e116]
                - button "90 dias" [ref=e117]
              - generic [ref=e118]:
                - group "Ver por" [ref=e119]:
                  - button "Campanhas" [pressed] [ref=e120]
                  - button "Conjuntos" [ref=e121]
                  - button "Anúncios" [ref=e122]
                - combobox "Campanha" [ref=e123]:
                  - option "Todas as campanhas" [selected]
                - combobox "Conjunto" [ref=e124]:
                  - option "Todos os conjuntos" [selected]
                - combobox "Anúncio" [ref=e125]:
                  - option "Todos os anúncios" [selected]
            - region "Caminho até a venda" [ref=e126]:
              - generic [ref=e127]:
                - heading "Página de vendas" [level=3] [ref=e128]
                - list [ref=e135]:
                  - listitem [ref=e136]:
                    - generic [ref=e137]: Impressões
                    - generic [ref=e139]: "0"
                  - listitem [ref=e140]:
                    - generic [ref=e141]: Cliques no link
                    - generic [ref=e143]:
                      - text: "0"
                      - generic [ref=e144]: — CTR
                  - listitem [ref=e145]:
                    - generic [ref=e146]: Visualizações da página
                    - generic [ref=e148]:
                      - text: "0"
                      - generic [ref=e149]: — carregaram
                  - listitem [ref=e150]:
                    - generic [ref=e151]: Checkouts iniciados
                    - generic [ref=e153]:
                      - text: "0"
                      - generic [ref=e154]: — abriram o checkout
                  - listitem [ref=e155]:
                    - generic [ref=e156]: Vendas (CRM)
                    - generic [ref=e158]:
                      - text: "0"
                      - generic [ref=e159]: — compraram
              - generic [ref=e160]:
                - heading "Anúncio → WhatsApp" [level=3] [ref=e161]
                - list [ref=e164]:
                  - listitem [ref=e165]:
                    - generic [ref=e166]: Impressões
                    - generic [ref=e168]: "0"
                  - listitem [ref=e169]:
                    - generic [ref=e170]: Conversas iniciadas
                    - generic [ref=e172]:
                      - text: "0"
                      - generic [ref=e173]: — chamaram
                  - listitem [ref=e174]:
                    - generic [ref=e175]: Leads no CRM
                    - generic [ref=e177]:
                      - text: "0"
                      - generic [ref=e178]: — viraram contato
                  - listitem [ref=e179]:
                    - generic [ref=e180]: Vendas (CRM)
                    - generic [ref=e182]:
                      - text: "0"
                      - generic [ref=e183]: — compraram
            - region "Resumo" [ref=e184]:
              - generic [ref=e185]:
                - paragraph [ref=e186]: Investimento
                - paragraph [ref=e187]: R$ 0,00
              - generic [ref=e188]:
                - paragraph [ref=e189]: Faturamento ligado aos anúncios
                - paragraph [ref=e190]: R$ 0,00
              - generic [ref=e191]:
                - paragraph [ref=e192]: ROAS
                - paragraph [ref=e193]: —
              - generic [ref=e194]:
                - paragraph [ref=e195]: Custo por venda
                - paragraph [ref=e196]: —
              - generic [ref=e197]:
                - paragraph [ref=e198]: Vendas + order bumps
                - paragraph [ref=e199]: 0 + 0
              - generic "Para comparar com as vendas reais do CRM." [ref=e200]:
                - paragraph [ref=e201]: Compras que a Meta contou
                - paragraph [ref=e202]: "0"
            - generic [ref=e203]:
              - generic [ref=e204]:
                - heading "Campanhas" [level=2] [ref=e206]
                - button "Escolher métricas" [expanded] [ref=e207]
              - generic [ref=e210]:
                - navigation "Caminho" [ref=e211]:
                  - button "Todas as campanhas" [ref=e213]
                - generic [ref=e214]:
                  - generic [ref=e215]:
                    - group "Da Meta" [ref=e216]:
                      - generic "Quanto a Meta cobrou no período." [ref=e218]:
                        - checkbox "Investimento" [checked] [ref=e219]
                        - generic [ref=e220]: Investimento
                      - generic "Quantas vezes o anúncio apareceu." [ref=e221]:
                        - checkbox "Impressões" [ref=e222]
                        - generic [ref=e223]: Impressões
                      - generic "Custo por mil impressões." [ref=e224]:
                        - checkbox "CPM" [ref=e225]
                        - generic [ref=e226]: CPM
                      - generic "Cliques que levaram para a página ou para o WhatsApp." [ref=e227]:
                        - checkbox "Cliques no link" [checked] [ref=e228]
                        - generic [ref=e229]: Cliques no link
                      - generic "Cliques no link ÷ impressões." [ref=e230]:
                        - checkbox "CTR" [checked] [ref=e231]
                        - generic [ref=e232]: CTR
                      - generic "Custo por clique no link." [ref=e233]:
                        - checkbox "CPC" [ref=e234]
                        - generic [ref=e235]: CPC
                      - generic "A página de vendas carregou (pixel da Meta)." [ref=e236]:
                        - checkbox "Visualizações da página" [checked] [ref=e237]
                        - generic [ref=e238]: Visualizações da página
                      - generic "Visualizações da página ÷ cliques. Baixa = página lenta." [ref=e239]:
                        - checkbox "Taxa de carregamento" [ref=e240]
                        - generic [ref=e241]: Taxa de carregamento
                      - generic "Cadastros que o pixel ou o formulário da Meta contou." [ref=e242]:
                        - checkbox "Leads (Meta)" [ref=e243]
                        - generic [ref=e244]: Leads (Meta)
                      - 'generic "Pixel: adicionou ao carrinho." [ref=e245]':
                        - checkbox "Adições ao carrinho" [ref=e246]
                        - generic [ref=e247]: Adições ao carrinho
                      - 'generic "Pixel: abriu o checkout." [ref=e248]':
                        - checkbox "Checkouts iniciados" [checked] [ref=e249]
                        - generic [ref=e250]: Checkouts iniciados
                      - 'generic "Pixel: preencheu os dados de pagamento." [ref=e251]':
                        - checkbox "Pagamento informado" [ref=e252]
                        - generic [ref=e253]: Pagamento informado
                      - generic "Compras que a própria Meta contou (pixel/API). Pode diferir das vendas reais." [ref=e254]:
                        - checkbox "Compras (Meta)" [ref=e255]
                        - generic [ref=e256]: Compras (Meta)
                      - generic "Pessoas que começaram uma conversa no WhatsApp/Direct pelo anúncio." [ref=e257]:
                        - checkbox "Conversas iniciadas" [checked] [ref=e258]
                        - generic [ref=e259]: Conversas iniciadas
                      - generic "Investimento ÷ conversas iniciadas." [ref=e260]:
                        - checkbox "Custo por conversa" [ref=e261]
                        - generic [ref=e262]: Custo por conversa
                      - generic "Vídeo assistido (3 segundos ou mais)." [ref=e263]:
                        - checkbox "Visualizações de vídeo" [checked] [active] [ref=e264]
                        - generic [ref=e265]: Visualizações de vídeo
                    - group "Do CRM" [ref=e266]:
                      - generic "Contatos que chegaram ao CRM por este anúncio." [ref=e268]:
                        - checkbox "Leads no CRM" [ref=e269]
                        - generic [ref=e270]: Leads no CRM
                      - generic "Investimento ÷ leads no CRM." [ref=e271]:
                        - checkbox "Custo por lead (CRM)" [ref=e272]
                        - generic [ref=e273]: Custo por lead (CRM)
                    - group "Vendas e retorno" [ref=e274]:
                      - generic "Vendas do produto principal aprovadas (Greenn), ligadas a este anúncio." [ref=e276]:
                        - checkbox "Vendas" [checked] [ref=e277]
                        - generic [ref=e278]: Vendas
                      - generic "Order bumps comprados no mesmo pedido." [ref=e279]:
                        - checkbox "Order bumps" [checked] [ref=e280]
                        - generic [ref=e281]: Order bumps
                      - generic "Upsells e downsells do mesmo pedido." [ref=e282]:
                        - checkbox "Upsells" [ref=e283]
                        - generic [ref=e284]: Upsells
                      - generic "Order bumps ÷ vendas." [ref=e285]:
                        - checkbox "Taxa de order bump" [ref=e286]
                        - generic [ref=e287]: Taxa de order bump
                      - generic "Soma das vendas (com bump e upsell)." [ref=e288]:
                        - checkbox "Faturamento" [checked] [ref=e289]
                        - generic [ref=e290]: Faturamento
                      - generic "Valor das vendas que foram reembolsadas." [ref=e291]:
                        - checkbox "Reembolsado" [ref=e292]
                        - generic [ref=e293]: Reembolsado
                      - generic "Investimento ÷ vendas." [ref=e294]:
                        - checkbox "Custo por venda" [checked] [ref=e295]
                        - generic [ref=e296]: Custo por venda
                      - generic "Faturamento ÷ investimento. Acima de 1 = voltou mais do que gastou." [ref=e297]:
                        - checkbox "ROAS" [checked] [ref=e298]
                        - generic [ref=e299]: ROAS
                      - generic "Faturamento − reembolsos − investimento." [ref=e300]:
                        - checkbox "Lucro sobre anúncio" [ref=e301]
                        - generic [ref=e302]: Lucro sobre anúncio
                      - generic "Vendas ÷ cliques no link." [ref=e303]:
                        - checkbox "Conversão do clique" [ref=e304]
                        - generic [ref=e305]: Conversão do clique
                  - button "Voltar ao padrão" [ref=e306]
                - table [ref=e308]:
                  - rowgroup [ref=e309]:
                    - row [ref=e310]:
                      - columnheader "Nome" [ref=e311]
                      - columnheader "Investimento" [ref=e312]
                      - columnheader "Cliques no link" [ref=e313]
                      - columnheader "CTR" [ref=e314]
                      - columnheader "Visualizações da página" [ref=e315]
                      - columnheader "Checkouts iniciados" [ref=e316]
                      - columnheader "Conversas iniciadas" [ref=e317]
                      - columnheader "Vendas" [ref=e318]
                      - columnheader "Order bumps" [ref=e319]
                      - columnheader "Faturamento" [ref=e320]
                      - columnheader "Custo por venda" [ref=e321]
                      - columnheader "ROAS" [ref=e322]
                      - columnheader "Visualizações de vídeo" [ref=e323]
                  - rowgroup
                  - rowgroup [ref=e324]:
                    - row [ref=e325]:
                      - cell "Total" [ref=e326]
                      - cell "R$ 0,00" [ref=e327]
                      - cell "0" [ref=e328]
                      - cell "—" [ref=e329]
                      - cell "0" [ref=e330]
                      - cell "0" [ref=e331]
                      - cell "0" [ref=e332]
                      - cell "0" [ref=e333]
                      - cell "0" [ref=e334]
                      - cell "R$ 0,00" [ref=e335]
                      - cell "—" [ref=e336]
                      - cell "—" [ref=e337]
                      - cell "0" [ref=e338]
                - paragraph [ref=e339]:
                  - generic [ref=e342]:
                    - text: 2 venda(s) e 1 order bump(s) (R$ 197.002.700.197,00) sem anúncio identificado (3 pela página, 0 por WhatsApp). Para ligar as vendas da página, use nos anúncios os parâmetros de URL
                    - code [ref=e343]: "utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}"
                    - text: .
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