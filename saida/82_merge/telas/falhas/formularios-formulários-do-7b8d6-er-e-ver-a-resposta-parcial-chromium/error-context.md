# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: formularios.spec.ts >> formulários do CRM: importar do WTA Forms, publicar, responder e ver a resposta parcial
- Location: e2e/formularios.spec.ts:15:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "target-size: input[aria-label=\"Opção 1\"], input[aria-label=\"Opção 2\"], input[aria-label=\"Opção 3\"], input[aria-label=\"Opção 4\"], input[aria-label=\"Opção 5\"]",
+ ]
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
                  - tab "Perguntas" [selected] [ref=e121]
                  - tab "Qualificação" [ref=e122]
                  - tab "Telas finais" [ref=e123]
                  - tab "Design" [ref=e124]
                - status [ref=e125]: Rascunho salvo
              - generic [ref=e126]:
                - navigation "Perguntas do formulário" [ref=e127]:
                  - generic [ref=e128]: Abertura
                  - button "Sua estratégia personalizada para construir patrimônio com consórcio" [ref=e129]
                  - generic [ref=e130]: Perguntas (9)
                  - list [ref=e131]:
                    - listitem [ref=e132]:
                      - button "1. Para começar, como podemos falar com você? Dados de contato" [ref=e133]:
                        - generic [ref=e141]:
                          - generic [ref=e142]: 1. Para começar, como podemos falar com você?
                          - generic [ref=e143]: Dados de contato
                    - listitem [ref=e144]:
                      - button "2. Qual é o seu principal objetivo hoje? Escolha única Pontos" [ref=e145]:
                        - generic [ref=e153]:
                          - generic [ref=e154]: 2. Qual é o seu principal objetivo hoje?
                          - generic [ref=e155]:
                            - text: Escolha única
                            - generic [ref=e156]: Pontos
                    - listitem [ref=e157]:
                      - button "3. Em quanto tempo pretende começar? Escolha única Pontos" [ref=e158]:
                        - generic [ref=e166]:
                          - generic [ref=e167]: 3. Em quanto tempo pretende começar?
                          - generic [ref=e168]:
                            - text: Escolha única
                            - generic [ref=e169]: Pontos
                    - listitem [ref=e170]:
                      - button "4. Qual valor de patrimônio você quer construir? Escolha única Pontos" [ref=e171]:
                        - generic [ref=e179]:
                          - generic [ref=e180]: 4. Qual valor de patrimônio você quer construir?
                          - generic [ref=e181]:
                            - text: Escolha única
                            - generic [ref=e182]: Pontos
                    - listitem [ref=e183]:
                      - button "5. Qual parcela mensal caberia no seu planejamento? Escolha única Pontos" [ref=e184]:
                        - generic [ref=e192]:
                          - generic [ref=e193]: 5. Qual parcela mensal caberia no seu planejamento?
                          - generic [ref=e194]:
                            - text: Escolha única
                            - generic [ref=e195]: Pontos
                    - listitem [ref=e196]:
                      - button "6. Você tem algum valor guardado que poderia usar para acelerar seu plano? Escolha única Pontos" [ref=e197]:
                        - generic [ref=e205]:
                          - generic [ref=e206]: 6. Você tem algum valor guardado que poderia usar para acelerar seu plano?
                          - generic [ref=e207]:
                            - text: Escolha única
                            - generic [ref=e208]: Pontos
                    - listitem [ref=e209]:
                      - button "7. Você já teve consórcio? Escolha única Pontos" [ref=e210]:
                        - generic [ref=e218]:
                          - generic [ref=e219]: 7. Você já teve consórcio?
                          - generic [ref=e220]:
                            - text: Escolha única
                            - generic [ref=e221]: Pontos
                    - listitem [ref=e222]:
                      - button "8. Em qual estado você mora? Estado (UF)" [ref=e223]:
                        - generic [ref=e231]:
                          - generic [ref=e232]: 8. Em qual estado você mora?
                          - generic [ref=e233]: Estado (UF)
                    - listitem [ref=e234]:
                      - button "9. Quem decide junto com você? Escolha única Pontos" [ref=e235]:
                        - generic [ref=e243]:
                          - generic [ref=e244]: 9. Quem decide junto com você?
                          - generic [ref=e245]:
                            - text: Escolha única
                            - generic [ref=e246]: Pontos
                  - button "Adicionar pergunta" [ref=e247]
                - generic [ref=e250]:
                  - generic [ref=e251]:
                    - generic [ref=e252]:
                      - generic [ref=e253]: Pergunta 2
                      - button "Escolha única · trocar tipo" [ref=e254]
                      - button "Mover para cima" [ref=e255]
                      - button "Mover para baixo" [ref=e258]
                      - button "Duplicar pergunta" [ref=e261]
                      - button "Excluir pergunta" [ref=e265]
                    - generic [ref=e269]:
                      - generic [ref=e270]: Pergunta
                      - textbox "Pergunta" [active] [ref=e272]: Qual é o seu principal objetivo hoje?
                    - generic [ref=e273]:
                      - generic [ref=e274]: Texto de apoio (opcional)
                      - textbox "Texto de apoio (opcional)" [ref=e276]:
                        - /placeholder: Explicação curta abaixo da pergunta
                    - generic [ref=e277]:
                      - generic [ref=e278]: Opções de resposta
                      - generic [ref=e280]:
                        - generic: Texto
                        - generic [ref=e283]: Pontos
                        - generic "Número usado em regras do tipo maior que" [ref=e284]: Valor
                      - list [ref=e286]:
                        - listitem [ref=e287]:
                          - generic [ref=e295]: A
                          - textbox "Opção 1" [ref=e296]: Comprar meu imóvel e sair do aluguel
                          - spinbutton "Pontos da opção 1" [ref=e297]: "10"
                          - textbox "Valor da opção 1" [ref=e298]:
                            - /placeholder: —
                          - button "Remover opção 1" [ref=e299]
                        - listitem [ref=e303]:
                          - generic [ref=e311]: B
                          - textbox "Opção 2" [ref=e312]: Ter renda de aluguel / me aposentar com imóveis
                          - spinbutton "Pontos da opção 2" [ref=e313]: "10"
                          - textbox "Valor da opção 2" [ref=e314]:
                            - /placeholder: —
                          - button "Remover opção 2" [ref=e315]
                        - listitem [ref=e319]:
                          - generic [ref=e327]: C
                          - textbox "Opção 3" [ref=e328]: Multiplicar o patrimônio que eu já possuo
                          - spinbutton "Pontos da opção 3" [ref=e329]: "10"
                          - textbox "Valor da opção 3" [ref=e330]:
                            - /placeholder: —
                          - button "Remover opção 3" [ref=e331]
                        - listitem [ref=e335]:
                          - generic [ref=e343]: D
                          - textbox "Opção 4" [ref=e344]: Ter uma estratégia para investir um capital que está parado
                          - spinbutton "Pontos da opção 4" [ref=e345]: "10"
                          - textbox "Valor da opção 4" [ref=e346]:
                            - /placeholder: —
                          - button "Remover opção 4" [ref=e347]
                        - listitem [ref=e351]:
                          - generic [ref=e359]: E
                          - textbox "Opção 5" [ref=e360]: Levantar capital com os imóveis que já possuo
                          - spinbutton "Pontos da opção 5" [ref=e361]: "10"
                          - textbox "Valor da opção 5" [ref=e362]:
                            - /placeholder: —
                          - button "Remover opção 5" [ref=e363]
                      - generic [ref=e367]:
                        - button "Adicionar opção" [ref=e368]
                        - button "Colar várias de uma vez" [ref=e370]
                        - generic [ref=e371]: Enter cria nova opção
                  - generic [ref=e372]:
                    - heading "Configurações" [level=3] [ref=e374]
                    - generic [ref=e375]:
                      - checkbox "Resposta obrigatória" [checked] [ref=e376]
                      - generic [ref=e377]: Resposta obrigatória
                    - generic [ref=e379]:
                      - 'checkbox "Campo de texto extra na mesma tela Ex.: \"Em uma frase, o que você quer conquistar?\" Com ele ativo, a pergunta pede clique em Continuar." [ref=e380]'
                      - generic [ref=e381]:
                        - generic [ref=e382]: Campo de texto extra na mesma tela
                        - generic [ref=e383]: "Ex.: \"Em uma frase, o que você quer conquistar?\" Com ele ativo, a pergunta pede clique em Continuar."
                    - generic [ref=e384]:
                      - generic [ref=e385]:
                        - generic [ref=e386]: Nome do campo no CRM / webhook
                        - generic [ref=e387]: A resposta chega como answers.objetivo. Use só letras, números e _.
                      - textbox "Nome do campo no CRM / webhook" [ref=e388]: objetivo
                  - generic [ref=e389]:
                    - heading "Lógica condicional" [level=3] [ref=e391]
                    - generic [ref=e396]:
                      - generic [ref=e397]:
                        - text: Próxima pergunta conforme a resposta
                        - paragraph [ref=e398]: Escolha para onde cada resposta leva. “Próxima pergunta” segue a ordem normal.
                      - generic [ref=e399]:
                        - generic [ref=e400]: → Comprar meu imóvel e sair do aluguel
                        - combobox "Destino da resposta Comprar meu imóvel e sair do aluguel" [ref=e401]:
                          - option "— Próxima pergunta (padrão) —" [selected]
                          - option "1. Para começar, como podemos falar com você?"
                          - option "3. Em quanto tempo pretende começar?"
                          - option "4. Qual valor de patrimônio você quer construir?"
                          - option "5. Qual parcela mensal caberia no seu planejamento?"
                          - option "6. Você tem algum valor guardado que poderia usar para acelerar"
                          - option "7. Você já teve consórcio?"
                          - option "8. Em qual estado você mora?"
                          - option "9. Quem decide junto com você?"
                          - 'option "🏁 Tela final: Agendamento (qualificado)"'
                          - 'option "🏁 Tela final: Não qualificado"'
                          - option "🏁 Encerrar (tela final pelas regras)"
                      - generic [ref=e402]:
                        - generic [ref=e403]: → Ter renda de aluguel / me aposentar com imóveis
                        - combobox "Destino da resposta Ter renda de aluguel / me aposentar com imóveis" [ref=e404]:
                          - option "— Próxima pergunta (padrão) —" [selected]
                          - option "1. Para começar, como podemos falar com você?"
                          - option "3. Em quanto tempo pretende começar?"
                          - option "4. Qual valor de patrimônio você quer construir?"
                          - option "5. Qual parcela mensal caberia no seu planejamento?"
                          - option "6. Você tem algum valor guardado que poderia usar para acelerar"
                          - option "7. Você já teve consórcio?"
                          - option "8. Em qual estado você mora?"
                          - option "9. Quem decide junto com você?"
                          - 'option "🏁 Tela final: Agendamento (qualificado)"'
                          - 'option "🏁 Tela final: Não qualificado"'
                          - option "🏁 Encerrar (tela final pelas regras)"
                      - generic [ref=e405]:
                        - generic [ref=e406]: → Multiplicar o patrimônio que eu já possuo
                        - combobox "Destino da resposta Multiplicar o patrimônio que eu já possuo" [ref=e407]:
                          - option "— Próxima pergunta (padrão) —" [selected]
                          - option "1. Para começar, como podemos falar com você?"
                          - option "3. Em quanto tempo pretende começar?"
                          - option "4. Qual valor de patrimônio você quer construir?"
                          - option "5. Qual parcela mensal caberia no seu planejamento?"
                          - option "6. Você tem algum valor guardado que poderia usar para acelerar"
                          - option "7. Você já teve consórcio?"
                          - option "8. Em qual estado você mora?"
                          - option "9. Quem decide junto com você?"
                          - 'option "🏁 Tela final: Agendamento (qualificado)"'
                          - 'option "🏁 Tela final: Não qualificado"'
                          - option "🏁 Encerrar (tela final pelas regras)"
                      - generic [ref=e408]:
                        - generic [ref=e409]: → Ter uma estratégia para investir um capital que está parado
                        - combobox "Destino da resposta Ter uma estratégia para investir um capital que está parado" [ref=e410]:
                          - option "— Próxima pergunta (padrão) —" [selected]
                          - option "1. Para começar, como podemos falar com você?"
                          - option "3. Em quanto tempo pretende começar?"
                          - option "4. Qual valor de patrimônio você quer construir?"
                          - option "5. Qual parcela mensal caberia no seu planejamento?"
                          - option "6. Você tem algum valor guardado que poderia usar para acelerar"
                          - option "7. Você já teve consórcio?"
                          - option "8. Em qual estado você mora?"
                          - option "9. Quem decide junto com você?"
                          - 'option "🏁 Tela final: Agendamento (qualificado)"'
                          - 'option "🏁 Tela final: Não qualificado"'
                          - option "🏁 Encerrar (tela final pelas regras)"
                      - generic [ref=e411]:
                        - generic [ref=e412]: → Levantar capital com os imóveis que já possuo
                        - combobox "Destino da resposta Levantar capital com os imóveis que já possuo" [ref=e413]:
                          - option "— Próxima pergunta (padrão) —" [selected]
                          - option "1. Para começar, como podemos falar com você?"
                          - option "3. Em quanto tempo pretende começar?"
                          - option "4. Qual valor de patrimônio você quer construir?"
                          - option "5. Qual parcela mensal caberia no seu planejamento?"
                          - option "6. Você tem algum valor guardado que poderia usar para acelerar"
                          - option "7. Você já teve consórcio?"
                          - option "8. Em qual estado você mora?"
                          - option "9. Quem decide junto com você?"
                          - 'option "🏁 Tela final: Agendamento (qualificado)"'
                          - 'option "🏁 Tela final: Não qualificado"'
                          - option "🏁 Encerrar (tela final pelas regras)"
                    - generic [ref=e414]:
                      - generic [ref=e415]:
                        - text: Regras avançadas de salto
                        - paragraph [ref=e416]: Combine respostas de várias perguntas. A primeira regra verdadeira decide para onde ir.
                      - generic [ref=e417]:
                        - button "Nova regra" [ref=e418]
                        - generic [ref=e420]:
                          - text: "Caso nenhuma valha:"
                          - combobox "Caso nenhuma valha:" [ref=e421]:
                            - option "— Próxima pergunta (padrão) —" [selected]
                            - option "1. Para começar, como podemos falar com você?"
                            - option "3. Em quanto tempo pretende começar?"
                            - option "4. Qual valor de patrimônio você quer construir?"
                            - option "5. Qual parcela mensal caberia no seu planejamento?"
                            - option "6. Você tem algum valor guardado que poderia usar para acelerar"
                            - option "7. Você já teve consórcio?"
                            - option "8. Em qual estado você mora?"
                            - option "9. Quem decide junto com você?"
                            - 'option "🏁 Tela final: Agendamento (qualificado)"'
                            - 'option "🏁 Tela final: Não qualificado"'
                            - option "🏁 Encerrar (tela final pelas regras)"
                    - generic [ref=e422]:
                      - generic [ref=e423]:
                        - text: Exibir esta pergunta somente se…
                        - paragraph [ref=e424]: Se a condição não for atendida, a pergunta é pulada.
                      - generic [ref=e425]:
                        - checkbox "Ativar exibição condicional" [ref=e426]
                        - text: Ativar exibição condicional
            - region "Pré-visualização ao vivo" [ref=e427]:
              - generic [ref=e428]:
                - generic [ref=e429]: Pré-visualização ao vivo
                - radiogroup "Tamanho da tela" [ref=e430]:
                  - radio "Computador" [checked] [ref=e431]
                  - radio "Celular" [ref=e434]
                - button "Recarregar a pré-visualização" [ref=e437]
              - iframe [ref=e444]:
                - main [ref=f1e3]:
                  - generic:
                    - button "Voltar" [ref=f1e6] [cursor=pointer]
                    - generic [ref=f1e9]: Etapa 2 de 9
                  - generic [ref=f1e11]:
                    - heading "Qual é o seu principal objetivo hoje?" [level=1] [ref=f1e13]
                    - radiogroup "Qual é o seu principal objetivo hoje?" [ref=f1e15]:
                      - radio "A Comprar meu imóvel e sair do aluguel" [ref=f1e16] [cursor=pointer]:
                        - generic [ref=f1e17]: A
                        - generic [ref=f1e18]: Comprar meu imóvel e sair do aluguel
                      - radio "B Ter renda de aluguel / me aposentar com imóveis" [ref=f1e22] [cursor=pointer]:
                        - generic [ref=f1e23]: B
                        - generic [ref=f1e24]: Ter renda de aluguel / me aposentar com imóveis
                      - radio "C Multiplicar o patrimônio que eu já possuo" [ref=f1e28] [cursor=pointer]:
                        - generic [ref=f1e29]: C
                        - generic [ref=f1e30]: Multiplicar o patrimônio que eu já possuo
                      - radio "D Ter uma estratégia para investir um capital que está parado" [ref=f1e34] [cursor=pointer]:
                        - generic [ref=f1e35]: D
                        - generic [ref=f1e36]: Ter uma estratégia para investir um capital que está parado
                      - radio "E Levantar capital com os imóveis que já possuo" [ref=f1e40] [cursor=pointer]:
                        - generic [ref=f1e41]: E
                        - generic [ref=f1e42]: Levantar capital com os imóveis que já possuo
                  - generic [ref=f1e46]: PRÉ-VISUALIZAÇÃO
              - paragraph [ref=e445]: Rascunho, sem gravar respostas e sem disparar eventos. Publique para valer no link.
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