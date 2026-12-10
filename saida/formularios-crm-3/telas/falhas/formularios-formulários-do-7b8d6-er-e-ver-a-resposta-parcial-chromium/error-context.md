# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: formularios.spec.ts >> formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial
- Location: e2e/formularios.spec.ts:15:1

# Error details

```
Test timeout of 120000ms exceeded.
```

```
Error: page.evaluate: Target page, context or browser has been closed
```

# Page snapshot

```yaml
- generic [ref=e1]:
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
                - heading "Consultoria de Consórcio — Servocar Rascunho" [level=1] [ref=e97]:
                  - generic [ref=e98]:
                    - text: Consultoria de Consórcio — Servocar
                    - generic [ref=e99]: Rascunho
                - generic [ref=e100]: "Rascunho: edite, confira a pré-visualização e publique."
              - generic [ref=e101]:
                - button "Publicar" [ref=e102]
                - group [ref=e106]:
                  - generic "Mais" [ref=e107] [cursor=pointer]
          - tablist "Seções do formulário" [ref=e112]:
            - tab "Editar formulário" [selected] [ref=e113]
            - tab "Destino no CRM" [ref=e114]
            - tab "Compartilhar" [ref=e115]
            - tab "Respostas" [ref=e116]
          - generic [ref=e117]:
            - generic [ref=e118]:
              - generic [ref=e119]:
                - tablist "Partes do formulário" [ref=e120]:
                  - tab "Perguntas" [ref=e121]
                  - tab "Qualificação" [ref=e122]
                  - tab "Telas finais" [ref=e123]
                  - tab "Design" [active] [selected] [ref=e124]
                - status [ref=e125]: Rascunho salvo
              - generic [ref=e126]:
                - generic [ref=e127]:
                  - heading "Estilos prontos" [level=3] [ref=e129]
                  - generic [ref=e130]:
                    - button "Noite dourada" [pressed] [ref=e131]
                    - button "Royal" [ref=e136]
                    - button "Oceano" [ref=e141]
                    - button "Floresta" [ref=e146]
                    - button "Claro" [ref=e151]
                    - button "Rosé" [ref=e156]
                - generic [ref=e161]:
                  - heading "Cores e tipografia" [level=3] [ref=e163]
                  - generic [ref=e164]:
                    - generic [ref=e165]:
                      - generic [ref=e166]: Destaque (botões)
                      - generic [ref=e168]:
                        - textbox "Destaque (botões)" [ref=e169] [cursor=pointer]: "#c9a45c"
                        - textbox "Destaque (botões) (código)" [ref=e170]: "#C9A45C"
                    - generic [ref=e171]:
                      - generic [ref=e172]: Fundo
                      - generic [ref=e174]:
                        - textbox "Fundo" [ref=e175] [cursor=pointer]: "#0e1116"
                        - textbox "Fundo (código)" [ref=e176]: "#0E1116"
                    - generic [ref=e177]:
                      - generic [ref=e178]: Texto
                      - generic [ref=e180]:
                        - textbox "Texto" [ref=e181] [cursor=pointer]: "#f4f1ea"
                        - textbox "Texto (código)" [ref=e182]: "#F4F1EA"
                  - generic [ref=e183]:
                    - generic [ref=e184]:
                      - generic [ref=e185]: Fonte dos títulos
                      - combobox "Fonte dos títulos" [ref=e187]:
                        - option "Plus Jakarta Sans"
                        - option "Inter"
                        - option "Manrope"
                        - option "DM Sans"
                        - option "Outfit"
                        - option "Sora"
                        - option "Poppins"
                        - option "Montserrat"
                        - option "Lato"
                        - option "Nunito"
                        - option "Fraunces" [selected]
                        - option "Playfair Display"
                        - option "Lora"
                        - option "Cormorant Garamond"
                        - option "DM Serif Display"
                        - option "Libre Baskerville"
                    - generic [ref=e188]:
                      - generic [ref=e189]: Fonte do texto
                      - combobox "Fonte do texto" [ref=e191]:
                        - option "Plus Jakarta Sans" [selected]
                        - option "Inter"
                        - option "Manrope"
                        - option "DM Sans"
                        - option "Outfit"
                        - option "Sora"
                        - option "Poppins"
                        - option "Montserrat"
                        - option "Lato"
                        - option "Nunito"
                        - option "Fraunces"
                        - option "Playfair Display"
                        - option "Lora"
                        - option "Cormorant Garamond"
                        - option "DM Serif Display"
                        - option "Libre Baskerville"
                  - generic [ref=e192]:
                    - generic [ref=e193]: "Arredondamento dos cantos: 14px"
                    - 'slider "Arredondamento dos cantos: 14px" [ref=e195]': "14"
                  - generic [ref=e196]:
                    - generic [ref=e197]: Alinhamento
                    - radiogroup "Alinhamento" [ref=e198]:
                      - radio "Esquerda" [checked] [ref=e199]
                      - radio "Centralizado" [ref=e200]
                - generic [ref=e201]:
                  - heading "Imagens" [level=3] [ref=e203]
                  - generic [ref=e204]:
                    - generic [ref=e205]:
                      - generic [ref=e206]: Imagem de fundo
                      - generic [ref=e207]: Foto larga (1920×1080). Fica atrás de todas as telas, com uma camada escura por cima.
                    - generic [ref=e208]:
                      - textbox "Imagem de fundo" [ref=e209]:
                        - /placeholder: https://… ou envie um arquivo
                      - 'button "Enviar arquivo: Imagem de fundo" [ref=e210]'
                      - button "Enviar" [ref=e211]
                  - generic [ref=e215]:
                    - generic [ref=e216]: Logotipo (canto superior)
                    - generic [ref=e218]:
                      - textbox "Logotipo (canto superior)" [ref=e219]:
                        - /placeholder: https://… ou envie um arquivo
                      - 'button "Enviar arquivo: Logotipo (canto superior)" [ref=e220]'
                      - button "Enviar" [ref=e221]
                - generic [ref=e225]:
                  - heading "Experiência" [level=3] [ref=e227]
                  - generic [ref=e228]:
                    - generic [ref=e229]: Indicador de progresso
                    - radiogroup [ref=e230]:
                      - radio "Etapa X de N" [checked] [ref=e231]
                      - radio "Só barra" [ref=e232]
                      - radio "Nenhum" [ref=e233]
                  - generic [ref=e234]:
                    - generic [ref=e235]:
                      - generic [ref=e236]: Texto do progresso
                      - generic [ref=e237]: "{x} = etapa atual, {n} = total"
                    - textbox "Texto do progresso" [ref=e238]:
                      - /placeholder: "Etapa {x} de {n}"
                      - text: "Etapa {x} de {n}"
                  - generic [ref=e239]:
                    - checkbox "Avançar sozinho ao clicar na resposta Escolha única, estado, avaliação e NPS" [checked] [ref=e240]
                    - generic [ref=e241]:
                      - generic [ref=e242]: Avançar sozinho ao clicar na resposta
                      - generic [ref=e243]: Escolha única, estado, avaliação e NPS
                  - generic [ref=e244]:
                    - checkbox "Permitir voltar para a pergunta anterior" [checked] [ref=e245]
                    - generic [ref=e246]: Permitir voltar para a pergunta anterior
                  - generic [ref=e248]:
                    - checkbox "Continuar de onde parou Se a pessoa fechar e voltar no mesmo aparelho, retoma a pergunta onde estava" [checked] [ref=e249]
                    - generic [ref=e250]:
                      - generic [ref=e251]: Continuar de onde parou
                      - generic [ref=e252]: Se a pessoa fechar e voltar no mesmo aparelho, retoma a pergunta onde estava
                  - generic [ref=e253]:
                    - checkbox "Mostrar a dica \"pressione Enter\" no computador" [checked] [ref=e254]
                    - generic [ref=e255]: Mostrar a dica "pressione Enter" no computador
                  - generic [ref=e257]:
                    - generic [ref=e258]:
                      - generic [ref=e259]: Botão padrão
                      - textbox "Botão padrão" [ref=e261]:
                        - /placeholder: Continuar
                        - text: Continuar
                    - generic [ref=e262]:
                      - generic [ref=e263]: Mensagem de resposta obrigatória
                      - textbox "Mensagem de resposta obrigatória" [ref=e265]: Responda para continuar
                - generic [ref=e266]:
                  - heading "Compartilhamento (Facebook, WhatsApp)" [level=3] [ref=e268]
                  - generic [ref=e269]:
                    - generic [ref=e270]:
                      - generic [ref=e271]: Título da página
                      - generic [ref=e272]: Aparece na aba do navegador e na prévia do link.
                    - textbox "Título da página" [ref=e273]: Sua estratégia patrimonial com consórcio — Rhus dos consórcios
                  - generic [ref=e274]:
                    - generic [ref=e275]: Descrição
                    - textbox "Descrição" [ref=e277]: Responda em 2 minutos e agende uma conversa individual com o Rhus.
                  - generic [ref=e278]:
                    - generic [ref=e279]: Imagem de prévia (1200×630)
                    - generic [ref=e281]:
                      - textbox "Imagem de prévia (1200×630)" [ref=e282]:
                        - /placeholder: https://… ou envie um arquivo
                      - 'button "Enviar arquivo: Imagem de prévia (1200×630)" [ref=e283]'
                      - button "Enviar" [ref=e284]
                - generic [ref=e288]:
                  - heading "Status" [level=3] [ref=e290]
                  - generic [ref=e291]:
                    - checkbox "Pausar formulário (não aceitar respostas) Vale quando publicar. Também dá para pausar pelo botão no topo." [ref=e292]
                    - generic [ref=e293]:
                      - generic [ref=e294]: Pausar formulário (não aceitar respostas)
                      - generic [ref=e295]: Vale quando publicar. Também dá para pausar pelo botão no topo.
            - region "Pré-visualização ao vivo" [ref=e296]:
              - generic [ref=e297]:
                - generic [ref=e298]: Pré-visualização ao vivo
                - radiogroup "Tamanho da tela" [ref=e299]:
                  - radio "Computador" [checked] [ref=e300]
                  - radio "Celular" [ref=e303]
                - button "Recarregar a pré-visualização" [ref=e306]
              - iframe [ref=e313]:
                - main [ref=f1e3]:
                  - generic [ref=f1e8]:
                    - heading "Escolha o melhor horário para a sua estratégia personalizada" [level=1] [ref=f1e9]
                    - paragraph [ref=f1e10]: Seu perfil é ideal para a consultoria. Escolha abaixo o dia e o horário.
                    - iframe [ref=f1e12]
                  - generic [ref=f1e13]: PRÉ-VISUALIZAÇÃO
              - paragraph [ref=e314]: Rascunho, sem gravar respostas e sem disparar eventos. Publique para valer no link.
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
> 65 |   const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
     |                                                                                                    ^ Error: page.evaluate: Target page, context or browser has been closed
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
  91 |   await expect(page).toHaveURL(/\/entrar\/verificacao/);
  92 |   await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
  93 |   await page.getByRole('button', { name: 'Confirmar' }).click();
  94 |   await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  95 | }
  96 | 
```