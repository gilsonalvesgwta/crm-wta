# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: crm.spec.ts >> configurações do CRM: funis e campos
- Location: e2e/crm.spec.ts:381:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "target-size: input[aria-label=\"Nome da etapa 1\"], input[aria-label=\"Nome da etapa 2\"], input[aria-label=\"Nome da etapa 3\"], input[aria-label=\"Nome da etapa 4\"], input[aria-label=\"Nome da etapa 5\"], input[aria-label=\"Nome da etapa 6\"]",
+ ]
```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - alert [ref=f1e2]
  - generic [ref=f1e3]:
    - navigation "Menu principal" [ref=f1e4]:
      - img "WTA" [ref=f1e6]
      - generic [ref=f1e7]:
        - link "Início" [ref=f1e9] [cursor=pointer]:
          - /url: /inicio
        - generic [ref=f1e13]:
          - paragraph [ref=f1e14]: Atendimento
          - link "Conversas" [ref=f1e15] [cursor=pointer]:
            - /url: /conversas
          - link "Agenda" [ref=f1e19] [cursor=pointer]:
            - /url: /agenda
        - generic [ref=f1e22]:
          - paragraph [ref=f1e23]: Vendas
          - link "Leads" [ref=f1e24] [cursor=pointer]:
            - /url: /leads
          - link "Negócios" [ref=f1e28] [cursor=pointer]:
            - /url: /negocios
          - link "Pós-venda" [ref=f1e34] [cursor=pointer]:
            - /url: /pos-venda
        - generic [ref=f1e37]:
          - paragraph [ref=f1e38]: Clientes
          - link "Contatos" [ref=f1e39] [cursor=pointer]:
            - /url: /contatos
          - link "Organizações" [ref=f1e45] [cursor=pointer]:
            - /url: /organizacoes
        - generic [ref=f1e49]:
          - paragraph [ref=f1e50]: Marketing
          - link "Campanhas" [ref=f1e51] [cursor=pointer]:
            - /url: /campanhas
          - link "Formulários" [ref=f1e55] [cursor=pointer]:
            - /url: /formularios
          - link "Webinários" [ref=f1e59] [cursor=pointer]:
            - /url: /webinarios
        - generic [ref=f1e63]:
          - paragraph [ref=f1e64]: Automação
          - link "Automações" [ref=f1e65] [cursor=pointer]:
            - /url: /automacoes
          - link "Fluxos de WhatsApp" [ref=f1e68] [cursor=pointer]:
            - /url: /whatsapp
          - link "Instagram" [ref=f1e72] [cursor=pointer]:
            - /url: /instagram
      - generic [ref=f1e77]:
        - link "Plataforma" [ref=f1e78] [cursor=pointer]:
          - /url: /plataforma
        - link "Configurações" [ref=f1e83] [cursor=pointer]:
          - /url: /configuracoes
        - link "Minha conta" [ref=f1e87] [cursor=pointer]:
          - /url: /conta
        - paragraph [ref=f1e91]: versão dev
    - generic [ref=f1e92]:
      - banner [ref=f1e93]:
        - 'button "Avisos: 4 não lidos" [ref=f1e95]':
          - generic [aria-hidden] [ref=f1e99]: "4"
        - generic [ref=f1e100]: WTA Gestão e Automações
        - button "Menu de Gilson Alves" [ref=f1e102]: GA
      - main [ref=f1e103]:
        - generic [ref=f1e104]:
          - heading "Configurações" [level=1] [ref=f1e105]
          - generic [ref=f1e106]:
            - navigation "Seções de configurações" [ref=f1e107]:
              - generic [ref=f1e108]:
                - generic [ref=f1e109]:
                  - paragraph [ref=f1e110]: Sua empresa
                  - link "Empresa e plano" [ref=f1e111] [cursor=pointer]:
                    - /url: /configuracoes/empresa
                  - link "Identidade visual" [ref=f1e112] [cursor=pointer]:
                    - /url: /configuracoes/identidade-visual
                  - link "Domínio próprio" [ref=f1e113] [cursor=pointer]:
                    - /url: /configuracoes/dominio
                - generic [ref=f1e114]:
                  - paragraph [ref=f1e115]: Equipe e acessos
                  - link "Usuários" [ref=f1e116] [cursor=pointer]:
                    - /url: /configuracoes/usuarios
                  - link "Equipes" [ref=f1e117] [cursor=pointer]:
                    - /url: /configuracoes/equipes
                  - link "Perfis e permissões" [ref=f1e118] [cursor=pointer]:
                    - /url: /configuracoes/perfis
                  - link "Distribuição de leads" [ref=f1e119] [cursor=pointer]:
                    - /url: /configuracoes/distribuicao
                - generic [ref=f1e120]:
                  - paragraph [ref=f1e121]: Vendas
                  - link "Funis" [ref=f1e122] [cursor=pointer]:
                    - /url: /configuracoes/funis
                  - link "Campos" [ref=f1e123] [cursor=pointer]:
                    - /url: /configuracoes/campos
                  - link "Motivos de ganho e perda" [ref=f1e124] [cursor=pointer]:
                    - /url: /configuracoes/motivos
                  - link "Produtos" [ref=f1e125] [cursor=pointer]:
                    - /url: /configuracoes/produtos
                  - link "Etiquetas" [ref=f1e126] [cursor=pointer]:
                    - /url: /configuracoes/etiquetas
                - generic [ref=f1e127]:
                  - paragraph [ref=f1e128]: Canais e integrações
                  - 'link "Canais: WhatsApp, Meta, e-mail e voz" [ref=f1e129] [cursor=pointer]':
                    - /url: /configuracoes/canais
                  - link "Formulários do site" [ref=f1e130] [cursor=pointer]:
                    - /url: /configuracoes/formularios
                  - 'link "Integrações: Greenn, Google, API e n8n" [ref=f1e131] [cursor=pointer]':
                    - /url: /configuracoes/integracoes
                - generic [ref=f1e132]:
                  - paragraph [ref=f1e133]: Segurança
                  - link "Auditoria" [ref=f1e134] [cursor=pointer]:
                    - /url: /configuracoes/auditoria
                  - link "Cópias de segurança" [ref=f1e135] [cursor=pointer]:
                    - /url: /configuracoes/backup
            - generic [ref=f1e137]:
              - generic [ref=f1e139]:
                - heading "Funis" [level=2] [ref=f1e142]
                - generic [ref=f1e143]:
                  - list "Funis ativos" [ref=f1e144]:
                    - listitem [ref=f1e145]:
                      - button "Vendas 5" [ref=f1e146]:
                        - generic [ref=f1e147]: Vendas
                        - generic [ref=f1e148]: "5"
                  - generic [ref=f1e149]:
                    - generic [ref=f1e150]:
                      - generic [ref=f1e151]: Novo funil
                      - textbox "Novo funil" [ref=f1e153]:
                        - /placeholder: "Ex.: Vendas, Onboarding"
                      - paragraph [ref=f1e154]: Nasce com etapas padrão, que você ajusta.
                    - button "Criar funil" [disabled] [ref=f1e155]
              - generic [ref=f1e157]:
                - generic [ref=f1e158]:
                  - generic [ref=f1e160]:
                    - heading "Ao marcar como ganho" [level=2] [ref=f1e161]
                    - generic [ref=f1e162]: Campos obrigatórios para colocar um negócio como ganho, em todos os funis. A janela de ganho pede o que faltar.
                  - generic [ref=f1e164]:
                    - group "Do negócio e do cliente" [ref=f1e165]:
                      - generic [ref=f1e167]:
                        - generic [ref=f1e168]:
                          - checkbox "Valor" [checked] [ref=f1e169]
                          - text: Valor
                        - generic [ref=f1e170]:
                          - checkbox "Data de fechamento" [ref=f1e171]
                          - text: Data de fechamento
                        - generic [ref=f1e172]:
                          - checkbox "Aniversário do cliente" [ref=f1e173]
                          - text: Aniversário do cliente
                        - generic [ref=f1e174]:
                          - checkbox "Contato" [ref=f1e175]
                          - text: Contato
                        - generic [ref=f1e176]:
                          - checkbox "Organização" [ref=f1e177]
                          - text: Organização
                        - generic [ref=f1e178]:
                          - checkbox "Produtos" [ref=f1e179]
                          - text: Produtos
                        - generic [ref=f1e180]:
                          - checkbox "Previsão de fechamento" [ref=f1e181]
                          - text: Previsão de fechamento
                    - group "Campos do negócio" [ref=f1e182]:
                      - paragraph [ref=f1e184]: "Nenhum campo ainda. Crie abaixo (ex.: Administradora, Grupo e cota, Objetivo da compra)."
                    - generic [ref=f1e185]:
                      - paragraph [ref=f1e186]: Novo campo do negócio
                      - generic [ref=f1e187]:
                        - generic [ref=f1e188]:
                          - generic [ref=f1e189]: Nome do campo
                          - textbox "Nome do campo" [ref=f1e191]:
                            - /placeholder: "Ex.: Administradora"
                        - generic [ref=f1e192]:
                          - generic [ref=f1e193]: Tipo
                          - combobox "Tipo" [ref=f1e194]:
                            - option "Lista de opções (escolher uma)" [selected]
                            - option "Texto"
                            - option "Número"
                            - option "Data"
                      - generic [ref=f1e195]:
                        - text: Opções (uma por linha)
                        - textbox "Opções (uma por linha)" [ref=f1e196]:
                          - /placeholder: "Ex.:\nPorto Seguro\nEmbracon"
                      - button "Criar campo" [disabled] [ref=f1e198]
                    - button "Salvar em todos os funis" [ref=f1e201]
                - generic [ref=f1e202]:
                  - generic [ref=f1e203]:
                    - generic [ref=f1e204]:
                      - generic [ref=f1e205]:
                        - heading "Vendas" [level=2] [ref=f1e206]
                        - generic [ref=f1e207]: 5 negócio(s) neste funil
                      - button "Arquivar" [ref=f1e209]
                    - generic [ref=f1e211]:
                      - generic [ref=f1e212]:
                        - generic [ref=f1e213]:
                          - generic [ref=f1e214]: Nome
                          - textbox "Nome" [ref=f1e216]: Vendas
                        - button "Salvar nome" [disabled] [ref=f1e217]
                      - group "Quem vê este funil" [ref=f1e218]:
                        - generic [ref=f1e220]:
                          - checkbox "Restringir a equipes e pessoas escolhidas" [ref=f1e221]
                          - text: Restringir a equipes e pessoas escolhidas
                        - paragraph [ref=f1e222]: Quem administra funis sempre vê todos. Fora da lista, o funil e seus negócios somem das telas, da API e das exportações.
                        - button "Salvar acesso" [ref=f1e224]
                      - group "Negócio parado" [ref=f1e225]:
                        - paragraph [ref=f1e227]: O card ganha o aviso vermelho “Parado há N dias” quando fica sem mudar de etapa e sem atividade ou nota por mais dias que o prazo. Cada etapa pode ter um prazo próprio (em Etapas); sem ele, vale o deste funil.
                        - generic [ref=f1e228]:
                          - generic [ref=f1e229]: Prazo padrão (dias sem movimentação)
                          - spinbutton "Prazo padrão (dias sem movimentação)" [ref=f1e231]
                        - generic [ref=f1e232]:
                          - checkbox "Avisar quando um negócio ficar parado" [ref=f1e233]
                          - text: Avisar quando um negócio ficar parado
                        - button "Salvar aviso" [ref=f1e235]
                      - group "Zona de risco" [ref=f1e236]:
                        - generic [ref=f1e238]:
                          - paragraph [ref=f1e239]: Apagar de uma vez os negócios deste funil (todos ou por situação). Os contatos continuam.
                          - button "Limpar negócios" [ref=f1e240]
                        - generic [ref=f1e244]:
                          - paragraph [ref=f1e245]: Excluir o funil junto com todos os negócios dele.
                          - button "Excluir funil" [ref=f1e246]
                  - generic [ref=f1e250]:
                    - generic [ref=f1e252]:
                      - heading "Etapas" [level=2] [ref=f1e253]
                      - generic [ref=f1e254]: A ordem é a do quadro. O funil precisa de uma etapa de ganho e uma de perda.
                    - generic [ref=f1e256]:
                      - group "Etapa 1" [ref=f1e257]:
                        - generic [ref=f1e259]:
                          - textbox "Nome da etapa 1" [ref=f1e260]: Qualificação
                          - combobox "Tipo da etapa 1" [ref=f1e261]:
                            - option "Em andamento" [selected]
                            - option "Ganho"
                            - option "Perdido"
                          - generic [ref=f1e262]:
                            - generic [ref=f1e263]: Probabilidade da etapa 1
                            - spinbutton "Probabilidade da etapa 1 %" [ref=f1e264]: "10"
                            - text: "%"
                          - generic [ref=f1e265]:
                            - textbox "Cor da etapa 1" [ref=f1e266] [cursor=pointer]: "#64748b"
                            - button "Subir" [disabled] [ref=f1e267]
                            - button "Descer" [ref=f1e270]
                            - button "Remover etapa Qualificação" [ref=f1e273]
                        - generic [ref=f1e277]:
                          - generic [ref=f1e278]: "Para entrar, exige:"
                          - generic [ref=f1e279]:
                            - checkbox "Valor" [ref=f1e280]
                            - text: Valor
                          - generic [ref=f1e281]:
                            - checkbox "Previsão de fechamento" [ref=f1e282]
                            - text: Previsão de fechamento
                          - generic [ref=f1e283]:
                            - checkbox "Contato" [ref=f1e284]
                            - text: Contato
                          - generic [ref=f1e285]:
                            - checkbox "Organização" [ref=f1e286]
                            - text: Organização
                          - generic [ref=f1e287]:
                            - checkbox "Produtos" [ref=f1e288]
                            - text: Produtos
                          - generic [ref=f1e289]:
                            - checkbox "Aniversário do cliente" [ref=f1e290]
                            - text: Aniversário do cliente
                        - generic [ref=f1e291]:
                          - generic [ref=f1e292]: Marcar como parado depois de
                          - spinbutton "Dias sem atividade na etapa Qualificação" [ref=f1e293]
                          - generic [ref=f1e294]: dias sem atividade
                      - group "Etapa 2" [ref=f1e295]:
                        - generic [ref=f1e297]:
                          - textbox "Nome da etapa 2" [ref=f1e298]: Contato feito
                          - combobox "Tipo da etapa 2" [ref=f1e299]:
                            - option "Em andamento" [selected]
                            - option "Ganho"
                            - option "Perdido"
                          - generic [ref=f1e300]:
                            - generic [ref=f1e301]: Probabilidade da etapa 2
                            - spinbutton "Probabilidade da etapa 2 %" [ref=f1e302]: "25"
                            - text: "%"
                          - generic [ref=f1e303]:
                            - textbox "Cor da etapa 2" [ref=f1e304] [cursor=pointer]: "#0ea5e9"
                            - button "Subir" [ref=f1e305]
                            - button "Descer" [ref=f1e308]
                            - button "Remover etapa Contato feito" [ref=f1e311]
                        - generic [ref=f1e315]:
                          - generic [ref=f1e316]: "Para entrar, exige:"
                          - generic [ref=f1e317]:
                            - checkbox "Valor" [ref=f1e318]
                            - text: Valor
                          - generic [ref=f1e319]:
                            - checkbox "Previsão de fechamento" [ref=f1e320]
                            - text: Previsão de fechamento
                          - generic [ref=f1e321]:
                            - checkbox "Contato" [ref=f1e322]
                            - text: Contato
                          - generic [ref=f1e323]:
                            - checkbox "Organização" [ref=f1e324]
                            - text: Organização
                          - generic [ref=f1e325]:
                            - checkbox "Produtos" [ref=f1e326]
                            - text: Produtos
                          - generic [ref=f1e327]:
                            - checkbox "Aniversário do cliente" [ref=f1e328]
                            - text: Aniversário do cliente
                        - generic [ref=f1e329]:
                          - generic [ref=f1e330]: Marcar como parado depois de
                          - spinbutton "Dias sem atividade na etapa Contato feito" [ref=f1e331]
                          - generic [ref=f1e332]: dias sem atividade
                      - group "Etapa 3" [ref=f1e333]:
                        - generic [ref=f1e335]:
                          - textbox "Nome da etapa 3" [ref=f1e336]: Proposta
                          - combobox "Tipo da etapa 3" [ref=f1e337]:
                            - option "Em andamento" [selected]
                            - option "Ganho"
                            - option "Perdido"
                          - generic [ref=f1e338]:
                            - generic [ref=f1e339]: Probabilidade da etapa 3
                            - spinbutton "Probabilidade da etapa 3 %" [ref=f1e340]: "50"
                            - text: "%"
                          - generic [ref=f1e341]:
                            - textbox "Cor da etapa 3" [ref=f1e342] [cursor=pointer]: "#8b5cf6"
                            - button "Subir" [ref=f1e343]
                            - button "Descer" [ref=f1e346]
                            - button "Remover etapa Proposta" [ref=f1e349]
                        - generic [ref=f1e353]:
                          - generic [ref=f1e354]: "Para entrar, exige:"
                          - generic [ref=f1e355]:
                            - checkbox "Valor" [checked] [ref=f1e356]
                            - text: Valor
                          - generic [ref=f1e357]:
                            - checkbox "Previsão de fechamento" [ref=f1e358]
                            - text: Previsão de fechamento
                          - generic [ref=f1e359]:
                            - checkbox "Contato" [ref=f1e360]
                            - text: Contato
                          - generic [ref=f1e361]:
                            - checkbox "Organização" [ref=f1e362]
                            - text: Organização
                          - generic [ref=f1e363]:
                            - checkbox "Produtos" [ref=f1e364]
                            - text: Produtos
                          - generic [ref=f1e365]:
                            - checkbox "Aniversário do cliente" [ref=f1e366]
                            - text: Aniversário do cliente
                        - generic [ref=f1e367]:
                          - generic [ref=f1e368]: Marcar como parado depois de
                          - spinbutton "Dias sem atividade na etapa Proposta" [ref=f1e369]
                          - generic [ref=f1e370]: dias sem atividade
                      - group "Etapa 4" [ref=f1e371]:
                        - generic [ref=f1e373]:
                          - textbox "Nome da etapa 4" [ref=f1e374]: Negociação
                          - combobox "Tipo da etapa 4" [ref=f1e375]:
                            - option "Em andamento" [selected]
                            - option "Ganho"
                            - option "Perdido"
                          - generic [ref=f1e376]:
                            - generic [ref=f1e377]: Probabilidade da etapa 4
                            - spinbutton "Probabilidade da etapa 4 %" [ref=f1e378]: "75"
                            - text: "%"
                          - generic [ref=f1e379]:
                            - textbox "Cor da etapa 4" [ref=f1e380] [cursor=pointer]: "#f59e0b"
                            - button "Subir" [ref=f1e381]
                            - button "Descer" [ref=f1e384]
                            - button "Remover etapa Negociação" [ref=f1e387]
                        - generic [ref=f1e391]:
                          - generic [ref=f1e392]: "Para entrar, exige:"
                          - generic [ref=f1e393]:
                            - checkbox "Valor" [checked] [ref=f1e394]
                            - text: Valor
                          - generic [ref=f1e395]:
                            - checkbox "Previsão de fechamento" [ref=f1e396]
                            - text: Previsão de fechamento
                          - generic [ref=f1e397]:
                            - checkbox "Contato" [ref=f1e398]
                            - text: Contato
                          - generic [ref=f1e399]:
                            - checkbox "Organização" [ref=f1e400]
                            - text: Organização
                          - generic [ref=f1e401]:
                            - checkbox "Produtos" [ref=f1e402]
                            - text: Produtos
                          - generic [ref=f1e403]:
                            - checkbox "Aniversário do cliente" [ref=f1e404]
                            - text: Aniversário do cliente
                        - generic [ref=f1e405]:
                          - generic [ref=f1e406]: Marcar como parado depois de
                          - spinbutton "Dias sem atividade na etapa Negociação" [ref=f1e407]
                          - generic [ref=f1e408]: dias sem atividade
                      - group "Etapa 5" [ref=f1e409]:
                        - generic [ref=f1e411]:
                          - textbox "Nome da etapa 5" [ref=f1e412]: Ganho
                          - combobox "Tipo da etapa 5" [ref=f1e413]:
                            - option "Em andamento"
                            - option "Ganho" [selected]
                            - option "Perdido"
                          - generic [ref=f1e414]:
                            - generic [ref=f1e415]: Probabilidade da etapa 5
                            - spinbutton "Probabilidade da etapa 5 %" [ref=f1e416]: "100"
                            - text: "%"
                          - generic [ref=f1e417]:
                            - textbox "Cor da etapa 5" [ref=f1e418] [cursor=pointer]: "#16a34a"
                            - button "Subir" [ref=f1e419]
                            - button "Descer" [ref=f1e422]
                            - button "Remover etapa Ganho" [ref=f1e425]
                        - generic [ref=f1e429]:
                          - generic [ref=f1e430]: "Para entrar, exige:"
                          - generic [ref=f1e431]:
                            - checkbox "Valor" [checked] [ref=f1e432]
                            - text: Valor
                          - generic [ref=f1e433]:
                            - checkbox "Previsão de fechamento" [ref=f1e434]
                            - text: Previsão de fechamento
                          - generic [ref=f1e435]:
                            - checkbox "Contato" [ref=f1e436]
                            - text: Contato
                          - generic [ref=f1e437]:
                            - checkbox "Organização" [ref=f1e438]
                            - text: Organização
                          - generic [ref=f1e439]:
                            - checkbox "Produtos" [ref=f1e440]
                            - text: Produtos
                          - generic [ref=f1e441]:
                            - checkbox "Data de fechamento" [ref=f1e442]
                            - text: Data de fechamento
                          - generic [ref=f1e443]:
                            - checkbox "Aniversário do cliente" [ref=f1e444]
                            - text: Aniversário do cliente
                      - group "Etapa 6" [ref=f1e445]:
                        - generic [ref=f1e447]:
                          - textbox "Nome da etapa 6" [ref=f1e448]: Perdido
                          - combobox "Tipo da etapa 6" [ref=f1e449]:
                            - option "Em andamento"
                            - option "Ganho"
                            - option "Perdido" [selected]
                          - generic [ref=f1e450]:
                            - generic [ref=f1e451]: Probabilidade da etapa 6
                            - spinbutton "Probabilidade da etapa 6 %" [ref=f1e452]: "0"
                            - text: "%"
                          - generic [ref=f1e453]:
                            - textbox "Cor da etapa 6" [ref=f1e454] [cursor=pointer]: "#dc2626"
                            - button "Subir" [ref=f1e455]
                            - button "Descer" [disabled] [ref=f1e458]
                            - button "Remover etapa Perdido" [ref=f1e461]
                        - generic [ref=f1e465]:
                          - generic [ref=f1e466]: "Para entrar, exige:"
                          - generic [ref=f1e467]:
                            - checkbox "Valor" [ref=f1e468]
                            - text: Valor
                          - generic [ref=f1e469]:
                            - checkbox "Previsão de fechamento" [ref=f1e470]
                            - text: Previsão de fechamento
                          - generic [ref=f1e471]:
                            - checkbox "Contato" [ref=f1e472]
                            - text: Contato
                          - generic [ref=f1e473]:
                            - checkbox "Organização" [ref=f1e474]
                            - text: Organização
                          - generic [ref=f1e475]:
                            - checkbox "Produtos" [ref=f1e476]
                            - text: Produtos
                          - generic [ref=f1e477]:
                            - checkbox "Data de fechamento" [ref=f1e478]
                            - text: Data de fechamento
                          - generic [ref=f1e479]:
                            - checkbox "Aniversário do cliente" [ref=f1e480]
                            - text: Aniversário do cliente
                      - generic [ref=f1e481]:
                        - button "Adicionar etapa" [ref=f1e482]
                        - button "Salvar etapas" [ref=f1e484]
                  - generic [ref=f1e485]:
                    - generic [ref=f1e487]:
                      - heading "Regras de transição" [level=2] [ref=f1e488]
                      - generic [ref=f1e489]: Etapa sem nenhuma marcação pode ir para qualquer outra. Marque para limitar os destinos.
                    - generic [ref=f1e490]:
                      - table [ref=f1e492]:
                        - rowgroup [ref=f1e493]:
                          - row [ref=f1e494]:
                            - columnheader "De ↓ / Para →" [ref=f1e495]
                            - columnheader "Qualificação" [ref=f1e496]
                            - columnheader "Contato feito" [ref=f1e497]
                            - columnheader "Proposta" [ref=f1e498]
                            - columnheader "Negociação" [ref=f1e499]
                            - columnheader "Ganho" [ref=f1e500]
                            - columnheader "Perdido" [ref=f1e501]
                        - rowgroup [ref=f1e502]:
                          - row [ref=f1e503]:
                            - rowheader "Qualificação" [ref=f1e504]
                            - cell "—" [ref=f1e505]
                            - cell [ref=f1e506]:
                              - checkbox "Permitir de Qualificação para Contato feito" [ref=f1e507]
                            - cell [ref=f1e508]:
                              - checkbox "Permitir de Qualificação para Proposta" [ref=f1e509]
                            - cell [ref=f1e510]:
                              - checkbox "Permitir de Qualificação para Negociação" [ref=f1e511]
                            - cell [ref=f1e512]:
                              - checkbox "Permitir de Qualificação para Ganho" [ref=f1e513]
                            - cell [ref=f1e514]:
                              - checkbox "Permitir de Qualificação para Perdido" [ref=f1e515]
                          - row [ref=f1e516]:
                            - rowheader "Contato feito" [ref=f1e517]
                            - cell [ref=f1e518]:
                              - checkbox "Permitir de Contato feito para Qualificação" [ref=f1e519]
                            - cell "—" [ref=f1e520]
                            - cell [ref=f1e521]:
                              - checkbox "Permitir de Contato feito para Proposta" [ref=f1e522]
                            - cell [ref=f1e523]:
                              - checkbox "Permitir de Contato feito para Negociação" [ref=f1e524]
                            - cell [ref=f1e525]:
                              - checkbox "Permitir de Contato feito para Ganho" [ref=f1e526]
                            - cell [ref=f1e527]:
                              - checkbox "Permitir de Contato feito para Perdido" [ref=f1e528]
                          - row [ref=f1e529]:
                            - rowheader "Proposta" [ref=f1e530]
                            - cell [ref=f1e531]:
                              - checkbox "Permitir de Proposta para Qualificação" [ref=f1e532]
                            - cell [ref=f1e533]:
                              - checkbox "Permitir de Proposta para Contato feito" [ref=f1e534]
                            - cell "—" [ref=f1e535]
                            - cell [ref=f1e536]:
                              - checkbox "Permitir de Proposta para Negociação" [ref=f1e537]
                            - cell [ref=f1e538]:
                              - checkbox "Permitir de Proposta para Ganho" [ref=f1e539]
                            - cell [ref=f1e540]:
                              - checkbox "Permitir de Proposta para Perdido" [ref=f1e541]
                          - row [ref=f1e542]:
                            - rowheader "Negociação" [ref=f1e543]
                            - cell [ref=f1e544]:
                              - checkbox "Permitir de Negociação para Qualificação" [ref=f1e545]
                            - cell [ref=f1e546]:
                              - checkbox "Permitir de Negociação para Contato feito" [ref=f1e547]
                            - cell [ref=f1e548]:
                              - checkbox "Permitir de Negociação para Proposta" [ref=f1e549]
                            - cell "—" [ref=f1e550]
                            - cell [ref=f1e551]:
                              - checkbox "Permitir de Negociação para Ganho" [ref=f1e552]
                            - cell [ref=f1e553]:
                              - checkbox "Permitir de Negociação para Perdido" [ref=f1e554]
                      - button "Salvar regras" [ref=f1e556]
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