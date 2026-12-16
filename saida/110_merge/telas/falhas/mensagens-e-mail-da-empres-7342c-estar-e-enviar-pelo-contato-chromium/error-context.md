# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mensagens.spec.ts >> e-mail da empresa: cadastrar, testar e enviar pelo contato
- Location: e2e/mensagens.spec.ts:107:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "color-contrast: .text-primary",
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
          - generic [ref=e95]:
            - link "Contatos" [ref=e96] [cursor=pointer]:
              - /url: /contatos
            - generic [ref=e99]:
              - heading [level=1] [ref=e101]:
                - generic [ref=e102]:
                  - generic [aria-hidden] [ref=e103]: MC
                  - text: Maria Cliente
              - generic [ref=e104]:
                - button "WhatsApp" [ref=e105]
                - button "E-mail" [ref=e108]
                - button "Editar" [ref=e112]
                - button "Novo negócio" [ref=e116]
                - button "Excluir" [ref=e118]
          - generic [ref=e122]:
            - generic [ref=e123]:
              - generic [ref=e124]:
                - heading "Dados" [level=2] [ref=e127]
                - generic [ref=e128]:
                  - generic [ref=e129]:
                    - generic [ref=e130]:
                      - term [ref=e131]: E-mails
                      - definition [ref=e132]:
                        - list [ref=e133]:
                          - listitem [ref=e134]:
                            - link "maria@cliente.test" [ref=e135] [cursor=pointer]:
                              - /url: mailto:maria@cliente.test
                            - text: trabalho
                    - generic [ref=e136]:
                      - term [ref=e137]: Telefones
                      - definition [ref=e138]:
                        - list [ref=e139]:
                          - listitem [ref=e140]:
                            - link "(21) 97777-6666" [ref=e141] [cursor=pointer]:
                              - /url: tel:+5521977776666
                            - text: WhatsApp
                    - generic [ref=e142]:
                      - term [ref=e143]: Organização
                      - definition [ref=e144]: —
                    - generic [ref=e145]:
                      - term [ref=e146]: Responsável
                      - definition [ref=e147]: —
                    - generic [ref=e148]:
                      - term [ref=e149]: Equipe
                      - definition [ref=e150]: —
                    - generic [ref=e151]:
                      - term [ref=e152]: Aniversário
                      - definition [ref=e153]: —
                    - generic [ref=e154]:
                      - term [ref=e155]: Documento
                      - definition [ref=e156]: —
                    - generic [ref=e157]:
                      - term [ref=e158]: Endereço
                      - definition [ref=e159]: —
                    - generic [ref=e160]:
                      - term [ref=e161]: Etiquetas
                      - definition [ref=e162]: —
                    - generic [ref=e163]:
                      - term [ref=e164]: Criado em
                      - definition [ref=e165]: 16 de dez. de 2026
                  - generic [ref=e168]:
                    - term [ref=e169]: Número de unidades
                    - definition [ref=e170]: —
              - generic [ref=e171]:
                - generic [ref=e172]:
                  - heading "Origem" [level=2] [ref=e174]
                  - button "Registrar" [ref=e175]
                - generic [ref=e177]:
                  - generic [ref=e178]:
                    - term [ref=e179]: Primeira
                    - definition [ref=e180]:
                      - text: whatsapp / chat
                      - paragraph [ref=e181]: 16 de dez., 09:28
                  - generic [ref=e182]:
                    - term [ref=e183]: Pontos
                    - definition [ref=e184]: "1"
              - generic [ref=e185]:
                - generic [ref=e186]:
                  - heading "Consentimento" [level=2] [ref=e188]
                  - button "Registrar" [ref=e189]
                - paragraph [ref=e191]: Nenhum consentimento registrado. Sem registro, o contato não recebe campanhas.
              - generic [ref=e192]:
                - generic [ref=e194]:
                  - heading "Privacidade (LGPD)" [level=2] [ref=e195]
                  - generic [ref=e196]: Pedidos do titular dos dados.
                - generic [ref=e198]:
                  - button "Exportar dados" [ref=e199]
                  - button "Anonimizar" [ref=e203]
            - generic [ref=e208]:
              - generic [ref=e209]:
                - generic [ref=e211]:
                  - heading "Mensagens" [level=2] [ref=e212]
                  - generic [ref=e213]: WhatsApp e e-mail com este contato, enviados e recebidos.
                - generic [ref=e216]:
                  - tablist "Número da conversa" [ref=e217]:
                    - tab "Vendas" [ref=e218]
                    - tab "Comercial · (11) 98888-7777" [ref=e219]
                    - tab "Todos" [selected] [ref=e220]
                  - list "Mensagens" [ref=e221]:
                    - listitem [ref=e222]:
                      - generic [ref=e223]:
                        - paragraph [ref=e224]:
                          - generic [ref=e227]: WhatsApp · Comercial
                        - paragraph [ref=e228]: Oi! Vocês fazem entrega?
                        - paragraph [ref=e229]:
                          - time [ref=e230]: 16 de dez., 09:28
                    - listitem [ref=e231]:
                      - generic [ref=e232]:
                        - paragraph [ref=e233]:
                          - generic [ref=e236]: WhatsApp · Comercial
                          - generic [ref=e237]: · Gilson Alves
                        - paragraph [ref=e238]: Olá, Maria! Fazemos sim.
                        - paragraph [ref=e239]:
                          - time [ref=e240]: 16 de dez., 09:28
                          - generic "Enviada" [ref=e241]
                    - listitem [ref=e245]:
                      - generic [ref=e246]:
                        - paragraph [ref=e247]:
                          - generic [ref=e250]: WhatsApp · Comercial
                        - button "Baixar 111 B" [ref=e253]:
                          - generic [ref=e257]: Baixar
                          - generic [ref=e258]: 111 B
                        - paragraph [ref=e259]:
                          - time [ref=e260]: 16 de dez., 09:28
                    - listitem [ref=e261]:
                      - generic [ref=e262]:
                        - paragraph [ref=e263]:
                          - generic [ref=e266]: WhatsApp · Comercial
                        - button "Baixar 111 B" [ref=e269]:
                          - generic [ref=e273]: Baixar
                          - generic [ref=e274]: 111 B
                        - paragraph [ref=e275]:
                          - time [ref=e276]: 16 de dez., 09:28
                    - listitem [ref=e277]:
                      - generic [ref=e278]:
                        - paragraph [ref=e279]:
                          - generic [ref=e282]: WhatsApp · Comercial
                        - button "Baixar 8 KB" [ref=e285]:
                          - generic [ref=e289]: Baixar
                          - generic [ref=e290]: 8 KB
                        - paragraph [ref=e291]:
                          - time [ref=e292]: 16 de dez., 09:28
                    - listitem [ref=e293]:
                      - generic [ref=e294]:
                        - paragraph [ref=e295]:
                          - generic [ref=e299]: E-mail · Vendas
                          - generic [ref=e300]: · Gilson Alves
                        - paragraph [ref=e301]: Catálogo de produtos
                        - paragraph [ref=e302]: Olá, Maria. Segue o catálogo.
                        - paragraph [ref=e303]:
                          - time [ref=e304]: 16 de dez., 09:28
                          - generic "Enviada" [ref=e305]
                          - generic [ref=e309]: para maria@cliente.test
                  - generic [ref=e310]:
                    - alert [ref=e311]:
                      - generic [ref=e312]: "Atenção: Maria escreveu por último para Comercial. Você vai enviar por Vendas."
                      - button "Usar Comercial" [ref=e313]
                    - generic [ref=e314]:
                      - generic [ref=e315]: Enviar por
                      - combobox "Enviar por" [ref=e316]:
                        - option "WhatsApp · Comercial · (11) 98888-7777"
                        - option "E-mail · Vendas · vendas@aurora.test" [selected]
                    - generic [ref=e317]: Assunto
                    - textbox "Assunto" [ref=e318]
                    - generic [ref=e319]: Mensagem
                    - textbox "Mensagem" [ref=e320]:
                      - /placeholder: Escreva o e-mail (/ para respostas prontas)
                    - generic [ref=e321]: Digite barra para buscar uma resposta pronta; use as setas e Enter para escolher.
                    - button "Anexar arquivo à mensagem" [ref=e322]
                    - generic [ref=e323]:
                      - generic [ref=e324]:
                        - button "Anexar" [ref=e325]
                        - button "Respostas" [ref=e328]
                      - generic [ref=e331]:
                        - button "Agendar" [disabled] [ref=e332]
                        - button "Enviar" [disabled] [ref=e337]
              - generic [ref=e341]:
                - generic [ref=e342]:
                  - heading "Atividades" [level=2] [ref=e344]
                  - button "Agendar" [ref=e345]
                - generic [ref=e348]:
                  - paragraph [ref=e349]: Nada agendado
                  - generic [ref=e350]: Agende o próximo passo para não perder o ritmo.
              - generic [ref=e356]:
                - heading "Negócios (0)" [level=2] [ref=e359]
                - paragraph [ref=e361]: Nenhum negócio com este contato.
              - generic [ref=e362]:
                - heading "Notas" [level=2] [ref=e365]
                - generic [ref=e366]:
                  - generic [ref=e367]:
                    - generic [ref=e368]: Nova nota
                    - textbox "Nova nota" [ref=e369]:
                      - /placeholder: Escreva uma nota para a equipe
                    - generic [ref=e370]:
                      - button "Gravar áudio" [ref=e371]
                      - button "Salvar nota" [disabled] [ref=e375]
                  - paragraph [ref=e376]: Nenhuma nota ainda.
              - generic [ref=e377]:
                - generic [ref=e378]:
                  - heading "Arquivos" [level=2] [ref=e380]
                  - button "Escolher arquivo para enviar" [ref=e381]
                  - button "Enviar arquivo" [ref=e382]
                - paragraph [ref=e387]: Nenhum arquivo. PDF, imagens, documentos do Office, CSV e áudio de até 25 MB.
              - generic [ref=e388]:
                - heading "Histórico" [level=2] [ref=e391]
                - list [ref=e393]:
                  - listitem [ref=e394]:
                    - paragraph [ref=e396]: Mensagem enviada (E-mail)
                    - paragraph [ref=e397]:
                      - text: Gilson Alves ·
                      - time [ref=e398]: agora
                  - listitem [ref=e399]:
                    - paragraph [ref=e401]: Editou e-mails, telefones, etiquetas
                    - paragraph [ref=e402]:
                      - text: Gilson Alves ·
                      - time [ref=e403]: agora
                  - listitem [ref=e404]:
                    - paragraph [ref=e406]: Mensagem recebida (WhatsApp)
                    - paragraph [ref=e407]:
                      - text: Sistema ·
                      - time [ref=e408]: agora
                  - listitem [ref=e409]:
                    - paragraph [ref=e411]: Mensagem recebida (WhatsApp)
                    - paragraph [ref=e412]:
                      - text: Sistema ·
                      - time [ref=e413]: agora
                  - listitem [ref=e414]:
                    - paragraph [ref=e416]: Mensagem recebida (WhatsApp)
                    - paragraph [ref=e417]:
                      - text: Sistema ·
                      - time [ref=e418]: agora
                  - listitem [ref=e419]:
                    - paragraph [ref=e421]: Mensagem enviada (WhatsApp)
                    - paragraph [ref=e422]:
                      - text: Gilson Alves ·
                      - time [ref=e423]: agora
                  - listitem [ref=e424]:
                    - paragraph [ref=e426]: Mensagem recebida (WhatsApp)
                    - paragraph [ref=e427]:
                      - text: Sistema ·
                      - time [ref=e428]: agora
                  - listitem [ref=e429]:
                    - paragraph [ref=e431]: Contato criado por uma mensagem de WhatsApp
                    - paragraph [ref=e432]:
                      - text: Sistema ·
                      - time [ref=e433]: agora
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