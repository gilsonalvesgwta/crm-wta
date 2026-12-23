# Situação do projeto

Atualizado em 9 de novembro de 2026.

## Fase atual

**Lote 3 (automações e entrada pelo n8n)**, modelo de planilha de importação e cópias de segurança dentro de cada empresa, sobre os lotes 1 e 2 e o backup já instalados.

**Instalação:** no ar em `https://crm.wtatech.com.br` desde 13 de outubro de 2026, versão `2026.10.13-40971d2`, stack `crmwta` criada pelo Portainer da VPS. Migrações aplicadas, administrador criado, `/api/readyz` respondendo.

## Concluído, com teste

- E-mail informado no Calendly ao agendar entra no contato (principal, se ele não tiver) e na resposta; e-mail do formulário também vira principal quando o contato não tem nenhum.

### Painel do cliente: um funil por objetivo (22 dez 2026)

- Funis escolhidos em "Configurar e compartilhar": Cadastro (lead) na página, Conversa no WhatsApp e Venda no site. Cada campanha entra no funil do objetivo dela (mensagem, cadastro ou venda), com custo por resultado. Tabela de campanhas com Objetivo, Resultado e Custo por resultado (faturamento/ROAS só com o funil de venda).
- Sem configuração salva: infoproduto começa com venda + WhatsApp e blocos financeiros; os demais nichos (escola, imobiliária…) com cadastro + WhatsApp e sem faturamento.

### Nicho escola particular (22 dez 2026)

- Configurações › Empresa › Tipo de negócio: "Escola particular" (migração 0064). Cria o funil "Matrículas" (Novo lead › Em atendimento › Visita agendada › Visita realizada › Matrícula em negociação › Matriculado › Perdido) e os campos do aluno no negócio (nome do aluno, série de interesse, turno, melhor dia para visita, data da visita, escola atual, ano letivo), sem mexer no que existe.
- Início abre na aba "Escola": leads, visitas agendadas/realizadas, matrículas, custo por matrícula, funil do lead à matrícula, tabela por série e leads por campanha/anúncio. GET /api/v1/school-metrics.
- Menu enxuto por nicho: escola esconde Organizações, Webinários e Pós-venda; imobiliária esconde Organizações e Webinários.
### Formulários: cada resposta no campo certo (22 dez 2026)

- Configurações › Formulários › editar: "Para onde vai cada resposta" (perguntas do último envio): só na anotação, virar etiqueta (com a resposta), campo do negócio ou campo do contato. Opção de lista pelo nome (sem acento/maiúscula), data dd/mm/aaaa, valor em reais. A resposta continua na anotação.
- Título do negócio aceita {{Nome da pergunta}} (ex.: {{nome}} – {{Série de interesse}}). Migração 0063 (lead_forms.field_map).

### Público "foi ao checkout e não pagou" (22 dez 2026)

- Campanhas › Público › "Compras e checkout (Greenn)": "Foi até o checkout e não pagou" (carrinho abandonado, PIX/boleto não pago, cartão recusado), de qual produto (ou qualquer) e nos últimos N dias; "Ainda não comprou" ganhou "Nenhum produto (nunca comprou nada)". Resumo "Quem recebe" em português. Automações ganham o "nunca comprou nada".

### Compras por produto: público "comprou X e não comprou Y" (22 dez 2026)

- Ficha do contato: quadro "Compras" (produto, papel, valor, data, reembolsado).
- Campanhas › Público: "Compras (Greenn)": comprou (algum/todos) e ainda não comprou (nenhum). Vale venda paga e não reembolsada, pelo contato, e-mail ou celular (inclui vendas importadas da planilha).
- Automações: passo "Só continuar se… (compras do contato)", conferido na hora do passo (use uma espera antes para o order bump do pedido já ter chegado).
- Importar planilha da Greenn: opção de criar como contatos os compradores que ainda não estão no CRM (sem disparar automação nem mensagem).
- API: GET /api/v1/purchases/products, GET /api/v1/contacts/:id/purchases.

### Importar vendas antigas da Greenn (20 dez 2026)

- Configurações › API e n8n › Greenn › "Importar vendas antigas": a planilha exportada da Greenn (.csv) entra nos números de vendas (Vendas, Funil, Painel do cliente). Confere antes (vendas novas, reembolsos, já existentes, linhas com problema) e só grava ao confirmar. Não cria contato, não dispara automação nem avisa a Meta; liga a contato que já existe (e-mail/celular). Venda já recebida pelo webhook (mesmo código e status) ou importada antes não entra de novo. POST /api/v1/greenn-sales/import.

### Painel do cliente (20 dez 2026)

- Início › aba "Painel do cliente": painel de resultados para o gestor de tráfego mostrar ao cliente (expert), visual escuro próprio, pensado para PC e celular. Blocos: resultado financeiro (lucro com ROI, faturamento, investimento, impostos e taxa da plataforma em %, ROAS, CPA, ticket médio, pedidos, com setas contra o período anterior), faturamento x investimento por dia, funil (impressões → cliques → página → checkout → vendas, CTR, CPC, CPM), ofertas e pagamentos (order bumps, upsell, PIX/cartão/boleto, reembolsos), quem compra (idade e gênero da Meta, dia da semana das vendas) e campanhas.
- "Configurar e compartilhar": título, % de impostos e de taxa, blocos que o cliente vê, e o link /relatorio?t=… (sem login, só leitura; gerar novo derruba o antigo; desligar a qualquer hora). Blocos desligados nem saem da API pública.
- Migração 0062: ad_audience (idade/gênero por dia, importado da Meta junto com os anúncios), client_reports, app.client_report_owner. A próxima importação busca 90 dias de novo.

### Compra aprovada: uma mensagem por pedido (19 dez 2026)

- Automação "Compra aprovada" sem produto escolhido: principal + order bump/upsell do mesmo comprador em até 30 min disparam uma vez só (migração 0061), com o produto principal (papel em Vendas; sem papel, a compra de maior valor). Espera 45 s para juntar os avisos. Com produto escolhido, nada muda.

### Nicho imobiliária (19 dez 2026)

- Configurações › Empresa › Tipo de negócio: "Imobiliária" (migração 0060). Ao escolher, cria o funil "Imobiliária" (Novo lead › Em atendimento › Visita agendada › Visita feita › Proposta › Fechado › Perdido) e os campos do negócio: compra ou locação, tipo de imóvel, bairro, faixa de valor e código do imóvel. O que já existe (mesmo nome/chave) fica como está.
- Início abre na aba "Imobiliária": leads novos (e quantos de anúncio), custo por lead, visitas agendadas/feitas, propostas, vendas, locações, VGV, custo por fechamento; funil do lead ao fechamento (pela história das etapas); leads por campanha e anúncio (clique no anúncio de WhatsApp ou UTM) com visitas, propostas, fechados e VGV. GET /api/v1/realestate-metrics.

### Funil de campanhas (19 dez 2026)

- Início › aba "Funil de campanhas" (quem vê relatórios da empresa toda): campanha › conjunto › anúncio com os nomes da Meta, períodos (hoje, ontem, 3, 7, 30 dias, este mês, mês passado, 90 dias), filtros em cascata e clique na linha para descer de nível.
- Números da Meta por anúncio e dia (migração 0059): visualizações da página, leads, carrinho, checkouts, pagamento informado, compras da Meta, conversas iniciadas, vídeo e objetivo da campanha. A próxima importação busca de novo 90 dias.
- Vendas reais (Greenn) ligadas ao anúncio pela UTM (id ou nome, padrão {{campaign.name}}|{{campaign.id}}) ou pelo clique no anúncio de WhatsApp (até 28 dias). Order bump e upsell do mesmo pedido (30 min) ficam no anúncio do pedido. Vendas sem origem aparecem à parte.
- Caminho da página (impressões → cliques → página → checkout → venda) e do WhatsApp (impressões → conversas → leads → venda); métricas da tabela escolhidas por quem usa (ficam salvas no navegador). GET /api/v1/funnel.

### Vendas: Ontem/3 dias e dados da Meta em dia (19 dez 2026)

- Painel de Vendas: períodos Ontem e 3 dias. Botão "Atualizar dados da Meta" no topo com o horário da importação; ao abrir, importa sozinho se passou de 15 min (o botão força, no máximo 1 vez por minuto). POST /api/v1/ads/refresh.
- Investimento em anúncios: "Conectar conta da Meta" (configurar) separado de atualizar.

### Nicho da empresa e painel de infoproduto (17 dez 2026)

- Configurações › Empresa › Tipo de negócio (migração 0058): consórcio (padrão, igual a antes), infoproduto ou outro. Trocar não apaga dados.
- Infoproduto: o Início abre na aba "Vendas" (vendas da Greenn): faturamento líquido/bruto, pedidos (compras do mesmo comprador em até 30 min = 1 pedido), ticket médio, taxa de order bump e upsell, reembolso/contestação, ROAS e custo por pedido (investimento de Indicadores), faturamento por dia, origem da venda (anúncio → WhatsApp, conversa no WhatsApp, página), produtos com papel (principal, order bump, upsell, downsell), conversão por forma de pagamento, carrinho abandonado recuperado e UTM da venda (quando a Greenn mandar). Comparação com o período anterior.
- API: GET /api/v1/sales-metrics, GET /api/v1/sales-metrics/products, PUT /api/v1/sales-metrics/products/:id (produtos:admin).

### Fluxo "Quando a pessoa chega por um anúncio" (17 dez 2026)

- Novo gatilho de fluxo do WhatsApp oficial (migração 0057): começa quando a primeira mensagem vem de um anúncio de clique para o WhatsApp (aviso "referral" da Meta). Qualquer anúncio ou só os IDs escolhidos (o escolhido vale antes). Recomeça a cada novo clique; {{anuncio}} traz o título do anúncio. Não vale no número por QR code.

### {{email}} e {{telefone}} em campanhas e fluxos (17 dez 2026)

- Campanhas (inclusive valores das variáveis de modelo do WhatsApp oficial), ligações e fluxos agora preenchem {{email}} (e-mail principal do contato, ex.: login de infoproduto) e {{telefone}}. Automações já tinham.
- Na conversa, cada "Valor de {{n}}" do modelo tem atalhos Nome / E-mail / Telefone com os dados do contato.
- Automações: "Enviar WhatsApp" pelo número oficial usa modelo aprovado, com o valor de cada {{n}} montado com variáveis (ex.: {{produto}} e {{email}} da compra na Greenn). Mensagem livre opcional: com modelo, vai no lugar dele se o cliente escreveu nas últimas 24 h; sem modelo, só como resposta (gatilho "mensagem recebida").

### Conversas separadas por número (16 dez 2026)

- Na conversa, quando o contato falou por mais de um número (WhatsApp por QR, oficial, coexistência…), aparecem abas por número (e "Número removido" para conexões excluídas) e "Todos". Abre no número por onde a pessoa escreveu por último (ou no escolhido no filtro da lista).
- Na aba de um número, a resposta sai por ele ("Respondendo por …", sem escolher). Em "Todos", o número vem do último contato da pessoa e, se alguém escolher outro, aparece o aviso "escreveu por último para X" com o botão "Usar X". Número desconectado: histórico para consulta e aviso para escolher outro.

### Webinários automáticos (16 dez 2026)

- Menu **Webinários**: link exclusivo por webinário (`forms.wtatech.com.br/w/{link}`), página de inscrição (título, promessa, tópicos, imagem, nome/e-mail/WhatsApp, escolha da sessão) e sala.
- **Vídeo** no YouTube (não listado; player sem controles, cortado e travado) ou no **Bunny Stream** (HLS em player próprio). Ninguém volta, avança ou acelera; quem entra atrasado entra no ponto em que a sessão está. Replay com pausa (sem avançar) por X horas.
- **Horários**: fixos (dias da semana ou datas, vários horários, tolerância para entrar atrasado), *just in time* (a cada N minutos) ou na hora do clique; fuso da empresa.
- **Sala**: formatos Clássica, Meet e Live (9:16, chat por cima no celular), selo configurável ("Transmissão agora", "Replay"…), número real de pessoas na sessão, cores, logo, idioma (PT/EN/ES), botão para ativar o som.
- **Chat**: comentários das pessoas (ou "Comentários desativados"), mensagens programadas da equipe no minuto exato (com fixar e colar várias de uma vez), mensagem da equipe na hora para as sessões passando, e comentários **reais** de turmas anteriores aprovados pela equipe voltando no mesmo minuto (com o primeiro nome e o símbolo ↺). Não há audiência nem compras inventadas.
- **Suporte** particular: a IA da empresa (OpenAI ou Claude) responde com as informações cadastradas; o resto vai para a aba Suporte do painel.
- **Oferta** no minuto escolhido (some quando quiser), preço riscado, parcelas, contador (opcional) e link do checkout com nome, e-mail, WhatsApp e UTMs; **teste A/B/C/D** com sorteio por inscrito. Avisos de **compras reais** do webinário (Greenn) na sala.
- **CRM**: cada inscrito vira contato (sem duplicar), negócio opcional no funil, etiquetas por etapa (inscreveu, entrou, clicou na oferta, comprou, não compareceu, saiu antes da oferta) e gatilhos de automação "Webinário: …" (por webinário ou todos). Compra aprovada na Greenn marca a inscrição.
- **Métricas**: inscritos, presença (ao vivo e replay), chegaram na oferta, clicaram, compraram, faturamento, retenção minuto a minuto, comparação das variantes e sessões; lista de inscritos com origem.
- **Rastreamento**: Pixel do Meta (PageView, Lead, ViewContent, InitiateCheckout), GTM e GA4.
- Migração 0055 (só cria `webinars`, `webinar_registrations`, `webinar_messages`, `webinar_minutes`, funções de busca pública e do despachante, e acrescenta os gatilhos de webinário em `app.automation_scan_events`). Sem mudança na stack: o endereço usa o roteador dos formulários.

### Conversa com IA marca horário, palavra-chave única e aviso de vencimento da Meta (15 dez 2026)

- **Conversa com IA › Marcar horário**: Agenda do CRM (quem atende, duração, dias à frente, dias da semana, horário, antecedência, título e local) ou **Calendly** (tipo de evento da conta da empresa). A IA recebe só horários livres de verdade (até 3 por dia, em até 5 dias) e, quando a pessoa escolhe, a Agenda do CRM marca a reunião na hora (ligada ao contato e ao negócio aberto, conferindo de novo que o horário está livre); no Calendly, a pessoa recebe o link do próprio horário com nome e e-mail preenchidos. Saída **Marcou horário**, com `{{compromisso_data}}`, `{{compromisso_hora}}` e `{{compromisso_link}}`. Horário fora da lista não marca.
- Configurações › Integrações › IA dos fluxos › **Calendly para marcar horário** (token pessoal da empresa, cifrado; migração 0053).
- **Palavra-chave única por número**: a mesma palavra (sem acento e maiúscula) em dois fluxos do mesmo número ou conta é erro (não publica nem retoma) quando o outro está ativo ou pausado, e aviso quando é rascunho. Vale para "Palavra na mensagem" (WhatsApp) e "Palavra no direct" (Instagram).
- **WhatsApp pelo QR code da Meta**: o token da conexão vale 60 dias. O CRM guarda quando vence (debug_token), mostra em Canais e avisa os administradores dos canais 10 dias antes (de 3 em 3 dias). Reconectar pelo mesmo botão renova. Migração 0054 (só cria `app.meta_tokens_expiring`).
- Editor de fluxo do WhatsApp: campo **Número** para escolher/trocar o número do fluxo (PR #104).
- App "WTA Conecta" aprovado pela Meta e publicado (15/12); configuração do cadastro incorporado 2427931741327477 e domínio crm.wtatech.com.br liberados; Plataforma › Meta preenchida ("Pronto para as empresas"). Falta a primeira conexão real de um número.

### Fluxos: Conversa com IA e Claude (15 dez 2026)

- Bloco **Conversa com IA** (WhatsApp por QR code, WhatsApp oficial e Instagram): instruções da empresa, objetivo, primeira mensagem (ou escrita pela IA), máximo de respostas (1 a 30) e prazo de cada resposta. A IA conversa com as próprias palavras e decide a cada mensagem: continuar, **Objetivo atingido** ou **Pediu alguém da equipe** (também se a pessoa se irrita ou pede para parar). Saídas também para **Limite ou IA fora do ar** e **Não respondeu**. O resumo da conversa fica em `{{ia_resumo}}`. Mensagens da mesma pessoa são respondidas uma de cada vez; a equipe respondendo pelo celular para a conversa. Na prévia, escolhe-se como a conversa terminou.
- Configurações › Integrações › **IA dos fluxos**: OpenAI (a chave da transcrição) ou **Claude (Anthropic)** com a chave da empresa (conferida na Anthropic, guardada cifrada; modelos Claude Haiku ou Sonnet). Vale para o bloco novo e para "entender a resposta" das opções. As 3 versões das campanhas continuam pela OpenAI.
- Migração 0052 (só cria `ai_settings`). Variável de ambiente opcional `ANTHROPIC_BASE_URL` (padrão da Anthropic). **Teste real pendente** com a chave da empresa.

### WhatsApp oficial pelo QR code da Meta e compras de volta para a Meta (13 dez 2026)

- Plataforma › **Meta**: app da Meta da WTA (ID do app, ID da configuração do Login do Facebook para Empresas do tipo cadastro incorporado do WhatsApp, chave secreta cifrada) e o endereço/token de avisos do app. Decisão do responsável (13/12): um app da WTA para todas as empresas, aprovado como Tech Provider.
- Configurações › Canais › WhatsApp oficial › **Conectar pelo QR code da Meta**: cadastro incorporado (SDK da Meta, `featureType: whatsapp_business_app_onboarding`, coexistência). O CRM troca o código pelo token da empresa, cria a conta (sem registrar o número: ele continua no app WhatsApp Business), liga os avisos ao endereço próprio da conta (`override_callback_uri`) e pede à Meta os contatos e o histórico do app (`smb_app_data`).
- Avisos novos: `smb_message_echoes` (o que a empresa manda pelo app do celular entra na conversa como enviado), `history` (histórico do app: só guarda, sem automações nem fluxos; contato criado pelo histórico não dispara "contato criado"). Clique em anúncio que leva ao WhatsApp (`referral.ctwa_clid`) fica guardado por contato.
- **Compras devolvidas à Meta** (API de Conversões para mensagens, `action_source: business_messaging`): venda aprovada na Greenn ou negócio ganho de quem clicou no anúncio até 28 dias antes vira Compra (com valor) no conjunto de dados da conta do WhatsApp Business (criado se não houver). A mesma venda vai uma vez; negócio ganho no mesmo dia de uma venda da Greenn do mesmo contato não conta de novo. Novas tentativas (1, 5, 30, 120, 360 min). Painel "Compras devolvidas à Meta" em Canais.
- Migração 0051 (só cria: `meta_platform_app`, `whatsapp_ad_clicks`, `meta_conversions`, `app.meta_conversions_due`, `app.meta_conversions_scan`). **Teste real pendente**: depende do app da WTA aprovado pela Meta.

### Fluxos: entender a resposta (13 dez 2026)

- Opções numeradas no QR code: "ss", "s", "pode", "claro", "bora", "👍" valem pela única opção de sim; "n", "nn", "agora não", "depois", "👎" pela única opção de não (sem IA, sem custo).
- "Entender a resposta com IA" (ligado por padrão em cada bloco com opções): com a chave da OpenAI da empresa, a resposta que não bate com nenhuma opção vai para a IA (gpt-4o-mini), que diz a opção, "outra resposta" ou que não deu para saber; nesse caso a pergunta de volta é escrita por ela, curta e natural, no lugar do texto fixo. Sem chave ou com a IA fora do ar, segue como antes.

### Fluxos do WhatsApp mais humanos (13 dez 2026)

- Bloco Esperar com **segundos**; gatilho com "Esperar antes da primeira mensagem (segundos)" (0 a 300; padrão 0, fluxos existentes sem mudança). Esperas de até 5 minutos acordam na hora certa (temporizador) e continuam gravadas para o despachante. No QR code, "digitando…" (chat/sendPresence da Evolution) nos últimos segundos da espera (até 25 s), e o "digitando…" antes de cada mensagem passou de 1–4 s para 2–7 s conforme o tamanho do texto.

### Contato repetido pelo nono dígito (12 dez 2026)

- A busca de contato repetido (Greenn, formulários, n8n, cadastro, aviso de duplicado) passou a considerar o celular do Brasil com e sem o nono dígito como o mesmo número; o número sem o 9 não é acrescentado de novo no contato. Os repetidos que já existem aparecem no aviso "possível duplicado" do contato para mesclar.

### E-mail pela Brevo e variável {{email}} (12 dez 2026)

- Configurações › Canais › Adicionar e-mail: botão **Brevo** (smtp-relay.brevo.com, 587, login e chave SMTP da Brevo, remetente verificado).
- Automações: variável `{{email}}` (e-mail principal do contato).

### Greenn: vendas da empresa disparam automações (12 dez 2026)

- Configurações › API e n8n › **Greenn (suas vendas)**: endereço de webhook exclusivo de cada empresa (assinado; "Gerar novo endereço" invalida o anterior), ligar/desligar, etiquetas para quem comprou, responsável pelos compradores novos e a lista dos últimos 100 avisos com o resultado.
- Cada aviso cria ou atualiza o contato do comprador (nome, e-mail, WhatsApp; origem "greenn") e entra na linha do tempo. Aviso repetido é aplicado uma vez só.
- Gatilhos novos nas automações (de um produto, pelo código da Greenn, ou de todos): compra aprovada, aguardando pagamento, pagamento recusado, reembolso/chargeback, assinatura ativa, assinatura cancelada/atrasada, carrinho abandonado. Variáveis `{{produto}}`, `{{valor_compra}}`, `{{forma_pagamento}}`, `{{codigo_venda}}`. Modelo pronto "Entrega do produto por WhatsApp e e-mail".
- Migração 0050 (só acrescenta: `sales_webhooks`, `sales_events`, `app.sales_webhook_lookup` e a função de varredura das automações com os gatilhos novos e o filtro por produto). Nada muda na Plataforma › Greenn (cobrança do CRM).
- Em assinatura, "compra aprovada" vem a cada cobrança paga (a Greenn avisa cada venda): para entregar só uma vez, use a etiqueta de comprador como filtro inverso ou o gatilho "assinatura ativa".

### Contatos: endereço completo (11 dez 2026)

- Cadastro do contato com CEP (busca rua, bairro e cidade no ViaCEP), endereço, número, complemento, bairro, cidade e estado (lista de UFs), no campo `address` que já existia (sem migração). Detalhe mostra o endereço numa linha.
- Formulários: a pergunta de estado (e a de CEP) preenche sozinha o endereço do contato (sigla da UF; "Moro fora do Brasil" não preenche). No Destino no CRM, perguntas podem ser ligadas a Contato › CEP, Endereço, Número, Complemento, Bairro, Cidade e Estado.

### Automações: telefone e link do WhatsApp do contato (11 dez 2026)

- Novas variáveis nas mensagens das automações: `{{telefone}}` (+55 47 99999-0000) e `{{whatsapp_link}}` (https://wa.me/55…, abre a conversa com o contato com um toque). Usa o telefone principal do contato.

### Google Agenda: trocar de conta (11 dez 2026)

- Reconectar a agenda com outra conta Google tira do CRM os eventos importados da conta anterior (viram cancelados) e volta para a agenda principal da conta nova; o token guardado na memória é descartado na reconexão. A Agenda do CRM não mostra mais atividades canceladas.

### Agenda: excluir atividade (11 dez 2026)

- Editar atividade › **Excluir** (com confirmação; numa série, "só esta" ou "esta e as seguintes"). Se a atividade estiver no Google Agenda (enviada pelo CRM ou vinda do Google), o evento sai do Google também. O botão "Cancelar" do formulário da atividade passou a se chamar "Fechar".

### Formulários: apagar todas as respostas (10 dez 2026)

- Respostas › **Apagar todas** (digitar APAGAR): zera respostas, linha do tempo, envios às integrações, visitas e reuniões ligadas do formulário, para começar uma campanha do zero; formulário, links, destino, integrações e os contatos/negócios/compromissos do CRM continuam. `POST /api/v1/forms/{id}/responses/reset {confirm}`. A página pública recomeça sozinha uma resposta nova se a guardada no aparelho foi apagada.

### Google Agenda e Google Contatos (10 dez 2026)

- **Credencial do Google por empresa** (Configurações › API e n8n › Google, quem administra as integrações): cada empresa cadastra o ID do cliente e a chave secreta do próprio projeto no Google Cloud (chave cifrada, só da empresa). Sem credencial, a empresa não tem a integração; não há credencial global no servidor. Migração 0049 (só cria `google_settings`).

- **Google Agenda, por pessoa** (Minha conta › Google Agenda): conectar a conta Google (pode ser outra conta, ex. a da empresa), escolher a agenda. Reuniões, ligações e visitas do CRM vão para o Google (e mudanças e cancelamentos); eventos do Google entram na Agenda do CRM como compromisso "outro" (não contam nos KPIs) e ocupam o horário na Agenda do CRM dos formulários; mover ou cancelar no Google muda no CRM. Evento "livre" no Google não ocupa. A cada minuto pelo despachante; "Sincronizar agora".
- **Google Contatos, da empresa** (Configurações › API e n8n › Google Contatos, quem administra as integrações): uma conta recebe todos os contatos com telefone (nome, telefones, e-mails), atualizados quando mudam no CRM; na primeira vez, quem já está no Google (pelo telefone) só é ligado, sem duplicar; uns 60 por minuto. Contatos apagados no CRM ficam no Google.
- OAuth com o token de renovação cifrado, "state" cifrado, autorização recusada fica registrada ("Conecte de novo"), desconectar avisa o Google. Migração 0048 (só cria tabelas). Testes de banco e de API (Google de mentira).

### Formulários do CRM, entrega 8: forms.wtatech.com.br no CRM (10 dez 2026)

- Stack: roteador `crmwta-forms` para `forms.wtatech.com.br` (prioridade 200, na frente do WTA Forms, sem mudar a stack `wtaforms`) e `FORMS_URL` passa a ser `https://forms.wtatech.com.br`; `f.wtatech.com.br` continua. O link divulgado `/consultoria-consorcio` abre o formulário do CRM com esse link curto. Voltar atrás: tirar o roteador. Sem mudança de código nem de banco. Ver docs/DEPLOYMENT.md.

### Formulários do CRM, entrega 7: custo por anúncio da Meta (10 dez 2026)

- A importação da conta da Meta Ads passa a trazer também o gasto **por anúncio e por dia** (anúncio, conjunto, campanha, impressões e cliques no link; 90 dias na primeira vez, depois os últimos 7, a cada 6 horas). Migração 0047 (só acrescenta `ad_insights` e `ad_accounts.ads_synced_at`). O gasto da conta por dia e os KPIs que já existiam continuam iguais.
- KPIs › **Por anúncio (Meta Ads)** (`GET /api/v1/ads/by-ad?from&to`, quem vê os KPIs da empresa): investimento, cliques (CTR), leads (contatos cujo primeiro contato veio do anúncio, pelo `ad_id` ou pelo nome do anúncio no `utm_content`), custo por lead, qualificados e agendados dos formulários do CRM com o custo de cada, vendas e faturamento; ordenar por investimento, leads, qualificados ou menor custo por qualificado; total.
- Formulário › Análise › "De onde vêm os melhores leads": investimento, custo por lead e custo por qualificado por anúncio, conjunto e campanha (pelo nome).

### Formulários do CRM, entrega 6: agenda do CRM no formulário e lembrete antes do compromisso (10 dez 2026)

- Tela final de agendamento com a ferramenta **Agenda do CRM**: a pessoa escolhe dia e horário na própria página; os horários livres saem da Agenda do responsável (o mesmo do Destino no CRM; no rodízio, quem estiver livre), pelas regras de duração, intervalo entre reuniões, opções a cada X minutos, antecedência mínima, dias à frente, dias da semana e horário, no fuso da empresa. Reunião, ligação ou visita já marcadas bloqueiam o horário.
- A reserva cria o compromisso (reunião) na Agenda do responsável, ligado ao contato e ao negócio, com o lembrete do Destino no CRM; marca a resposta como agendada (etapa e etiqueta de "agendar", automações "Formulário: agendou", webhooks e evento Schedule do pixel/API de Conversões) e mostra a confirmação com dia e horário. Uma reserva de cada vez por pessoa da equipe: o mesmo horário não é marcado duas vezes (409 "escolha outro"). `POST /api/p/responses/{id}/slots` e `/book` (só com o token da resposta); `/scheduled` recusa a agenda do CRM.
- Automações: gatilho **"Antes de um compromisso da Agenda"** (X horas ou minutos antes; reunião, ligação, visita ou qualquer um), uma vez por compromisso e de novo se for remarcado; variáveis `{{compromisso_data}}`, `{{compromisso_hora}}`, `{{compromisso_titulo}}` e `{{compromisso_local}}` (do compromisso do gatilho ou do próximo do negócio/contato, também em "Formulário: agendou"); modelo pronto "Lembrete por WhatsApp 1 dia antes da reunião". Migração 0046 (só substitui a leitura dos agendamentos das automações).

### Formulários do CRM, entrega 5: respostas e análise (10 dez 2026)

- Aba **Respostas**: busca por nome, WhatsApp ou e-mail, período (no fuso da empresa), filtro pelo anúncio, contagem em cada filtro, barra de progresso e "Parou em", **Exportar planilha** (CSV com ponto e vírgula, abre no Excel, com os mesmos filtros, todas as perguntas e os dados de rastreamento; texto que começaria fórmula vai protegido).
- **Detalhe da resposta**: situação, pontos e faixa; chamar no WhatsApp, e-mail, abrir o negócio e o contato; cada pergunta com a resposta e os pontos (ou "viu, mas não respondeu" / "não chegou"); reunião; origem e rastreamento (UTMs, IDs de clique, aparelho, IP); linha do tempo; envios às integrações; **Reenviar às integrações** (webhooks e API de Conversões; não repete as automações do CRM) e **Excluir** (o contato e o negócio continuam).
- Aba **Análise** (7, 30, 90 dias ou período escolhido, até 1 ano): visitas, iniciaram, leads, qualificados, concluíram e agendaram com as taxas; gráfico por dia; de onde vêm os melhores leads (anúncio, campanha, conjunto, origem, aparelho, estado) com a melhor taxa de qualificação e "Ver leads"; funil por pergunta com a queda; como as pessoas responderam.
- `GET /api/v1/forms/{id}/responses` (q, from, to, utmContent, counts), `GET …/responses/{rid}`, `POST …/responses/{rid}/resend`, `DELETE …/responses/{rid}`, `GET …/export.csv`, `GET …/analytics`. Sem migração. Testes de API e ponta a ponta.
- Agendamento pelo Calendly só conta com a reunião marcada de verdade: o aviso do Calendly precisa trazer o evento e, com o token, o CRM confere no Calendly (reunião inexistente ou cancelada é recusada). No Destino no CRM, aviso quando a etapa de "agendar" é a mesma de "qualificar" (o negócio iria para ela antes de marcar o horário).

### Formulários do CRM, entrega 4: rastreamento, API de Conversões e webhooks (10 dez 2026)

- Editor › **Rastreamento** (vale no formulário publicado): ID do Pixel do Meta, nomes dos eventos (Lead, LeadQualificado, CompleteRegistration, Schedule, início opcional), Google Tag Manager, GA4, Google Ads (rótulos de Lead e Qualificado), TikTok e código livre no `<head>`, com a lista dos eventos do dataLayer.
- Aba **Integrações** (`GET/PUT /api/v1/forms/{id}/integrations`, salva na hora):
  - **API de Conversões do Meta**: token opcional guardado cifrado (nunca volta para a tela nem para a página), código de evento de teste. PageView com o mesmo ID do pixel (uma tentativa na hora; se falhar, vai para a fila), Lead, Lead qualificado, Concluiu e Agendou com o `event_id` igual ao do navegador (sem contar duas vezes), e-mail, telefone, nome, sobrenome, estado e país em SHA-256, IP, navegador, fbp, fbc e external_id.
  - **Webhooks** (n8n, Make, Zapier, outro), até 10: nome, endereço, eventos (`response.started`, `lead.created`, `lead.updated`, `lead.qualified`, `response.completed`, `meeting.scheduled`, `lead.abandoned`), cabeçalhos de autenticação com o valor cifrado, ativo/pausado, "Enviar teste" (última resposta real ou de exemplo). Mesmo payload do WTA Forms.
  - Fila de envios (`qual_form_deliveries`, migração 0045, só acrescenta): enviado logo depois de gravar a resposta, em ordem dentro da mesma resposta; erro tenta de novo em 1, 5, 30, 120 e 360 minutos (até 6 tentativas; erro 4xx desiste), pelo despachante; vários servidores não repetem o mesmo envio. Webhooks só para endereços públicos, sem seguir redirecionamento, 15 s de limite.
  - **Histórico de envios** com filtro, detalhes (endereço sem token, dados enviados, resposta) e **Reenviar**; exemplo dos dados enviados.
- O token do Calendly e o da API de Conversões ficam no mesmo cofre do formulário; trocar um não apaga o outro.
- Testes de banco (isolamento, fila do despachante) e de API (PageView, Lead com hash e mesmo ID, lead.updated em ordem, sem duplicar no Meta, erro 500 → nova tentativa → Reenviar, despachante, enviar teste, segredos fora da tela e da página pública, permissão e outra empresa) e ponta a ponta (abas Rastreamento e Integrações com acessibilidade).

### Formulários do CRM, entrega 3: painel de edição (10 dez 2026)

- Tela do formulário com abas **Editar formulário**, **Destino no CRM**, **Compartilhar** (nome, final do link, link curto, parâmetros do Meta, incorporação) e **Respostas**; menu Mais com duplicar, exportar a configuração (JSON, sem tokens e webhooks), descartar alterações não publicadas, tirar do ar e arquivar.
- Editor (réplica do painel do WTA Forms), com rascunho salvo sozinho e pré-visualização ao vivo (computador/celular) pela mesma página pública:
  - Perguntas: abertura (selo, título com negrito, texto, aviso de público, foto, bloco de autoridade, botão, tempo), lista com arrastar para reordenar, os 19 tipos, trocar tipo, duplicar, mover, excluir (limpando as regras que usavam a pergunta), opções com pontos e valor, colar várias de uma vez, campos de contato, campo extra, mínimo/máximo, estrelas, NPS, chave no CRM/webhook.
  - Lógica: lógica rápida por resposta, regras avançadas E/OU com grupos (pontuação e qualificado), destino padrão e "exibir somente se".
  - Qualificação: regra de lead qualificado, quando disparar, pontuação por resposta, faixas e simulador (pontuação, faixa, qualificado, tela final e caminho, com o mesmo motor).
  - Telas finais: mensagem, agendamento (Calendly, Google Agenda, outro link) e redirecionar, com condição e prioridade, botões com repasse de dados, avisos condicionais e tela de confirmação com vídeo.
  - Design: 6 estilos prontos, cores, fontes, cantos, alinhamento, imagem de fundo com escurecimento e desfoque, logotipo, progresso, auto-avanço, voltar, retomar, dica de teclado, textos padrão, compartilhamento (OG) e pausa.
- Imagens e vídeos das telas enviados ao CRM (`POST /api/v1/forms/{id}/uploads`): só JPG, PNG, WebP, GIF e MP4/WebM (sem SVG), endereço público para a página do formulário.
- O motor do formulário é o mesmo arquivo no painel (cópia conferida no CI) e na API.
- `POST /api/v1/forms/{id}/discard` e `/duplicate`. Testes de API (rascunho, descartar, duplicar, envio de imagem, SVG recusado) e ponta a ponta (editar a pergunta e ver na pré-visualização, abas, acessibilidade).

### Formulários do CRM, entrega 2: destino no CRM, automações, parou no meio e Calendly → Agenda (10 dez 2026)

- **Destino no CRM** (aba no formulário, `PUT /api/v1/forms/{id}/crm`): criar/atualizar o contato quando vira lead (achado pelo WhatsApp em E.164, depois e-mail; contato na lixeira não é reaproveitado; nome já cadastrado não é trocado), negócio no funil/etapa escolhidos (ou o em andamento do contato), responsável fixo ou rodízio, etapas automáticas ao qualificar, não qualificar e agendar (cada uma uma vez), etiquetas por regra (lead, qualificado, não qualificado, agendou, parou no meio, por faixa, com o nome do anúncio) no contato e no negócio, perguntas ligadas a campos do contato/negócio (inclusive listas de opções), nota única atualizada a cada resposta, origem (UTMs, fbclid, ad_id) no contato e no negócio.
- Sem duplicar: cada resposta guarda contato, negócio e nota; as atualizações da mesma resposta passam uma de cada vez. O CRM é atualizado logo depois de gravar a resposta; falha no CRM não perde a resposta.
- **Automações**: gatilhos novos "Formulário: lead criado / respondeu / qualificado / não qualificado / concluiu / agendou / parou no meio", de um formulário ou de todos; com negócio, dá para mover de etapa. Linha do tempo do contato e do negócio com cada um.
- **Parou no meio**: o despachante marca quem informou o contato e não terminou depois dos minutos do formulário (padrão 20), com etiqueta e gatilho, uma vez só.
- **Calendly → Agenda**: token do Calendly por formulário (conferido na API do Calendly, guardado cifrado, nunca volta para a tela). Agendou pelo formulário → compromisso (reunião) na Agenda do responsável, ligado ao contato e ao negócio, com lembrete; a nota mostra dia e horário. A cada 5 minutos o CRM confere as reuniões no Calendly: remarcação muda o horário do mesmo compromisso, cancelamento cancela, e reunião marcada direto no link do Calendly do formulário cria o compromisso (contato achado pelo e-mail/telefone ou criado). Outros tipos de evento do Calendly ficam de fora.
- Migração 0044 (só acrescenta): `qual_forms.rr_cursor`, `qual_form_responses.crm_sync`, `calendly_bookings`, `app.qual_form_abandon_due`, `app.qual_form_calendly_forms`; `app.automation_scan_events` substituída (mesma assinatura) com os gatilhos de formulário.
- Testes: banco (683) e API com Calendly de mentira (destino completo, sem duplicar, campo de lista, etapas, etiquetas, origem, automação, remarcação, cancelamento, reunião direta, contato existente, parou no meio).

### Formulários do CRM, entrega 1: motor, página pública, respostas parciais e importação do WTA Forms (10 dez 2026)

Plano aprovado em 10/12/2026 (8 entregas; documento "Formulários nativos no CRM WTA — diagnóstico e plano"). Endereço público `f.wtatech.com.br`; mais tarde `forms.wtatech.com.br`.

- Motor do WTA Forms (`shared/engine.js`, `shared/br.js`, `server/templates.js`) portado sem mudar uma linha para `apps/api/src/forms/engine/` (TypeScript sem checagem de tipos, o mesmo arquivo compilado roda na API e no navegador). Os 12 testes do motor portados; teste de equivalência contra o código original (600 respostas sorteadas em 4 configurações: evaluate, próximo passo, textos, variáveis, payload e telefones idênticos).
- Banco (migração 0043, só cria): `qual_forms` (mesmo JSON do WTA Forms, rascunho × publicado, final do link por empresa, link curto único na plataforma), `qual_form_responses` (resposta parcial a cada pergunta, token guardado como hash, ligações com contato/negócio/nota para a entrega 2), `qual_form_events`, `qual_form_daily`; funções `app.qual_form_public` e `app.qual_form_owner`. 26_formularios_nativos.sql.
- Página pública gerada no servidor (OG tags, Pixel, GTM, GA4, Google Ads, TikTok, código livre) com o script do WTA Forms sem mudança (só os rótulos ligados aos campos, para acessibilidade); pode ser incorporada (iframe). Envios do navegador com o mesmo contrato do WTA Forms (`/api/p/...`): lead ao informar nome + WhatsApp válido, atualização a cada pergunta, qualificado no momento configurado, concluído, agendado; o servidor recalcula tudo e descarta respostas fora do caminho.
- Endereço dos formulários: roteador `crmwta-formularios` no Traefik (rótulos da API) e reescrita na API (o que não começa com `/api` vira a página). Link curto `/{link}` e `/f/{link}` para manter os links já divulgados quando `forms.wtatech.com.br` apontar para o CRM.
- Menu **Formulários**: lista, "Importar do WTA Forms" (.json), novo a partir do modelo, publicar/publicar alterações, pausar, tirar do ar, arquivar, links (final, link curto, parâmetros do Meta, incorporação), pré-visualização do rascunho e respostas com os 8 filtros. Configurações › Formulários com as duas partes (do CRM e externos). Limite `max_forms` no plano (vazio = sem limite).
- Testes: API (importação sem segredos, rascunho/publicado, página, peças, respostas parciais, ordem dos eventos, link curto, pausa, limite do plano) e ponta a ponta (importar, publicar, responder no navegador com acessibilidade, resposta parcial no CRM).
- Ainda não: contato e negócio no CRM, etiquetas, automações e Calendly → Agenda (entrega 2); painel de edição (entrega 3).

### Formulário que envia a resposta aos poucos: sem contato, negócio ou nota repetidos (10 dez 2026)

- O WTA Forms passou a mandar um aviso a cada pergunta (`lead.created`, `lead.updated`, `lead.qualified`, `response.completed`…), todos com o mesmo `response_id`. O primeiro aviso cria contato, negócio e nota; os seguintes atualizam esses mesmos registros (migração 0042, `lead_form_responses`, só cria tabela).
- A nota é reescrita com tudo o que foi respondido até ali, mais classificação, pontuação, qualificado, reunião e situação ("Respondendo", "Concluiu o formulário", "Parou de responder"). E-mail que chega depois entra no contato.
- Aviso atrasado com menos respostas não volta a nota para trás; avisos simultâneos (qualificado + concluído) passam um de cada vez.
- Limite por resposta (30/min) em vez de por IP para esses envios (vêm todos do servidor do formulário); 300/min por formulário. "Recebidos" conta respostas, não avisos.
- Teste da API com o formato real do WTA Forms (6 avisos, 2 simultâneos e 1 atrasado: 1 contato, 1 negócio, 1 nota). Banco: 647 verificações.

### Formulários externos direto no CRM, sem chave e sem n8n (03 dez 2026)

- **Configurações › Formulários**: cada formulário ganha um endereço exclusivo para colar no webhook da ferramenta (Elementor, WordPress, Typeform, Tally, Jotform) ou no `action` de um formulário HTML. Funil e etapa do negócio (ou só o contato), responsável, etiquetas, título do negócio com `{{nome}}`, página de obrigado, pausar, "Novo endereço" (o anterior para de valer) e excluir.
- O envio vira contato (reaproveitado pelo e-mail/telefone) e negócio, com as respostas na nota e a origem (UTMs) no contato. Contato com negócio em andamento no funil: só acrescenta a nota (opção, marcada por padrão).
- Reconhece nome, sobrenome, e-mail, telefone/WhatsApp, UTMs; ignora campos técnicos; campo isca contra robôs; limite por IP e por formulário. A tela mostra os campos do último envio e no que cada um virou, e o último erro.
- Migração 0041 (`lead_forms`, `app.lead_form_lookup`). Testes: banco (`25_formularios.sql`), API (`formularios.test.ts`, formatos Elementor/Typeform/Tally/HTML) e ponta a ponta com acessibilidade.

### Relatório da ligação: caixa postal fora das contas e "pessoa com certeza" (03 dez 2026)

- A caixa postal grava o áudio inteiro e já ficava fora de "Atenderam", do tempo na linha, de "ouviram até o final" e de "desligaram"; agora a tela diz isso ("Atenderam (pessoa)" · sem a caixa postal) e mostra a caixa postal com quantas gravaram o áudio inteiro e o tempo médio.
- Novo **"Pessoa com certeza"**: apertou tecla ou desligou antes do fim (caixa postal não desliga antes). "Ouviram até o final" mostra quantos não apertaram tecla (pessoa ou caixa postal que a operadora não identificou), com a dica de pedir uma tecla na mensagem.
- Novo **"Atendidas pela operadora"** (pessoa + caixa postal), para comparar com o painel da Velip.
- Testes: `domain-crm.test.ts` e `voz.test.ts`.

### {{saudacao}} no WhatsApp e SMS da ligação, automações e pós-venda (03 dez 2026)

- O WhatsApp e o SMS de depois da ligação (campanhas de voz) montavam as variáveis sem `{{saudacao}}`/`{{cumprimento}}`, e a mensagem saía como "! Tudo bem?". Agora usam as mesmas variáveis do envio da campanha, com Bom dia/Boa tarde/Boa noite no fuso da empresa.
- O mesmo vale para as mensagens das automações e para a mensagem pronta do pós-venda.
- Teste: `voz.test.ts` confere a saudação no WhatsApp (tecla) e no SMS (não atendeu).

### Listas que se recolhem sozinhas (02 dez 2026)

- A lista de etiquetas (usada em contatos, negócios, campanhas, filtros) fecha ao escolher ou criar uma etiqueta, ao clicar fora e com Esc; o menu do usuário e o menu "Mais opções" do fluxo também fecham ao clicar fora/Esc (`useDismiss`). As demais listas de escolha são caixas nativas, que já se fecham.

### Voz: etiquetas pelo resultado da ligação (02 dez 2026)

- Além de "Quando atender, marcar com as etiquetas", as campanhas de voz têm etiquetas para: todos com resultado (atendeu, caixa postal ou não atendeu), caixa postal e não atendeu nenhuma tentativa. Marcadas no resultado final (não atendeu: depois da última tentativa); falha/número inexistente não recebe. Configuração em `voice.resultTags` (sem migração).

### Negócios: mover todos de uma etapa (02 dez 2026)

- Quadro de negócios: botão no cabeçalho de cada etapa ("Mover todos desta etapa para outra"): escolhe a etapa de destino (do mesmo funil, em andamento), mostra quantos vão mudar e move todos os negócios em andamento (respeita o filtro de responsável). Ganho/perdido continua em "Fechar como ganho/perdido".
- Por padrão não dispara as automações de "mudou de etapa" (o evento vai com `silent`; `app.automation_scan_events` ignora; migração 0040 só substitui a função). Opção para disparar. `POST v1/deals/bulk-move` (com `dryRun`).

### Campanhas: público conferido a cada envio e tentativas de ligação pelo CRM (01 dez 2026)

- Antes de cada envio (WhatsApp, e-mail e ligação, inclusive cada nova tentativa) o CRM confere se o contato ainda está no público: quem saiu (ex.: ganhou a etiqueta excluída porque recebeu por outra campanha) não recebe ("Saiu do público…"). Ao retomar uma campanha pausada, o público é conferido de novo (sai quem saiu, entra quem passou a fazer parte).
- Novas tentativas das ligações feitas pelo próprio CRM (sem o `repeat` da Velip): cada tentativa é uma ligação nova, no horário, ritmo e limites da campanha, só se não estiver pausada e se o contato ainda estiver no público. `campaign_recipients.call_attempts` e `call_retry_at` (migração 0039, só acrescenta).
- Relatório da ligação: "Em qual tentativa atendeu" (atenderam e caixa postal por tentativa) e, na lista, "na 2ª tentativa" / "3 tentativas" por contato; estado do WhatsApp/SMS (enviado, na fila, não enviado, falhou).
- Campanha de voz só fica "Concluída" quando não há mais resultado para chegar, tentativa agendada nem WhatsApp na fila; até lá fica "Enviando" e dá para pausar (o WhatsApp da fila espera) e editar o WhatsApp/SMS (vale para os próximos envios).

### Voz: WhatsApp pelo resultado da ligação (30 nov 2026)

- "Identificar caixa postal" vem marcado nas campanhas novas de voz. O retorno da conta Velip informa a caixa postal como `cd_amdasw` "MACHINE" (a consulta usa "MA"): os dois valem.
- WhatsApp "Pelo resultado": até 3 mensagens (cada uma opcional): quem atendeu, quem caiu na caixa postal e quem não atendeu nenhuma tentativa (só depois da última). Número inexistente/falha não recebe. Cada contato recebe uma só, pela fila (uma a cada 10 s, no horário da campanha). Caixa postal encerra na hora (o recado ficou gravado). Relatório conta as enviadas de cada tipo. Editável com a campanha pausada.

### Velip: resultados das ligações e WhatsApp de quem atendeu (30 nov 2026)

- Problema na primeira campanha real: com novas tentativas (`repeat`) a Velip não devolve o `cd_id`, guarda só 15 caracteres do `ctid` e não chamou o endereço de retorno; o CRM encerrava as ligações como falha depois do prazo, sem "atendeu" e sem o WhatsApp de quem atendeu.
- Correção: `ctid` de 15 caracteres; ligação achada pelo começo do identificador (retorno da conta e consulta); consulta da lista de ligações da Velip (`GetCallStatus` por data, uma vez a cada 5 minutos por conta, tentativas agrupadas por `ctid`: vale a atendida); leitura do formato do manual (`cd_called_status`, `cd_time_sec`, `cd_resp1`); "Buscar os resultados na operadora" no relatório reabre as encerradas sem aviso (WhatsApp/SMS atrasado só se marcado).
- A consulta da Velip devolve o `ctid` com 30 caracteres (a tela mostra 15): a ligação é achada pelos 13 primeiros dígitos do identificador.
- A resposta das operadoras era cortada em 20 mil caracteres; a lista de ligações da Velip (centenas de ligações, mais de 150 mil caracteres) virava lista vazia. Agora a resposta é lida inteira.
- "Buscar os resultados na operadora" também corrige ligações encerradas como não atendidas quando a Velip registrou uma tentativa atendida (fica sempre disponível nas campanhas da Velip); a página da campanha de voz se atualiza sozinha enquanto há ligações aguardando resultado.
- Orientação do suporte da Velip (30/11): com as URLs cadastradas no painel, não mandar o `rurl` na requisição. O CRM deixou de mandar (só manda se a conta tiver `perCallReturn = 1`); o retorno chega pela URL da conta e a ligação de teste também é reconhecida por ela.
- Cartões da campanha de voz: "Não atenderam" (não atendeu/ocupado), "Aguardando resultado" e "Falha na ligação" separados.
- WhatsApp de depois da ligação (atendeu, não atendeu, tecla) vai para uma fila: no máximo um a cada 10 segundos por WhatsApp e só dentro do horário da campanha (migração 0038, só acrescenta). "Junto da ligação" segue no ritmo das ligações.
- Recomendado: "URL de retorno" e "URL atendimento" da Velip com o endereço da conta mostrado em Configurações › Canais › Ligações.

### Relatório das campanhas de voz e SMS/WhatsApp coerentes com as tentativas (30 nov 2026)

- Página da campanha de voz › **Relatório da ligação**: atenderam, ouviram até o final (pela duração da mensagem: medida no áudio, informada pela Velip ou estimada pelo texto falado; editável), desligaram nos primeiros X segundos (X escolhido), tempo médio e mediana, quantos ainda estavam na linha a cada trecho, faixas de tempo, teclas, WhatsApp e SMS enviados. `GET v1/campaigns/:id/voice-report?early=&duration=`.
- Com novas tentativas, "não atendeu" fica provisório até a última tentativa (mais 10 min): um atendimento depois ainda vale, e o SMS/WhatsApp de "não atendeu" só sai se ninguém atendeu, uma vez só.

### Várias etiquetas nas campanhas (30 nov 2026)

- "Ao enviar com sucesso" / "Quando atender": uma ou mais etiquetas (até 10), no assistente e na página da campanha (marca também quem já recebeu). `campaigns.success_tag_ids`; `success_tag_id` segue com a primeira. Migração 0037 (só acrescenta e copia a etiqueta atual).
- Público: "Sem estas etiquetas" ganhou "Alguma delas / Todas elas" (`excludeTagMode`), como já existia na inclusão.

### Cumprimento automático e 3 versões da mensagem nas campanhas (30 nov 2026)

- Variável `{{saudacao}}` (também `{{cumprimento}}`): "Bom dia" (5h–12h), "Boa tarde" (12h–18h) ou "Boa noite", pela hora do envio no fuso da empresa; vale também nos fluxos.
- Opção "Enviar 3 versões diferentes da mensagem": a IA da empresa (chave OpenAI em Integrações) escreve 2 versões com o mesmo conteúdo e as mesmas variáveis; as versões são editáveis e precisam ser aprovadas antes de salvar. Cada contato recebe uma versão sorteada (`campaign_recipients.variant`). Migração 0036 (só acrescenta).

### Nomes do WhatsApp (30 nov 2026)

- Contato novo do WhatsApp nasce com o nome do perfil; sem nome (número, "sem nome", "Cliente", emoji) busca o nome na Evolution só no início de uma conversa (primeira mensagem ou depois de 12 horas sem conversa).
- **Contatos › Nomes do WhatsApp**: busca única por empresa, um contato a cada 20 segundos, só os que estão sem nome; cada contato é consultado uma vez (`whatsapp_name_checked_at`); pausar/continuar. Migração 0035 (só acrescenta).

### Importação segura de contatos, campos do ganho e fluxo (29 nov 2026)

- **Importação de contatos em três modos**: só novos, novos e atualizar (padrão) ou só atualizar. Quem já existe é achado pelo ID interno (coluna ID da exportação), pelo e-mail (sem diferença de maiúsculas e espaços) e pelo telefone (com e sem o nono dígito); opcionalmente pelo nome completo, só entre contatos sem e-mail e sem telefone (ex.: os criados pela importação de negócios) e só se houver um. Dois contatos possíveis, ou o e-mail de um e o telefone do outro, vão para **revisão** (escolher qual atualizar, criar novo ou ignorar).
- Ao atualizar: só valores válidos (célula vazia não apaga), "trocar" ou "só completar o que está em branco"; telefones, e-mails e etiquetas novos são acrescentados sem repetir. Nome que não parece nome ("sem nome") não troca um nome bom. Importar o mesmo arquivo de novo não cria nem repete nada ("sem alteração").
- **Prévia** antes de importar (novos, atualizados, ignorados, possíveis duplicidades, erros, etiqueta). Uma importação de contatos por vez.
- **Etiqueta exclusiva por importação** (sugerida `IMPORTACAO_AAAA_MM_DD_HHMM`), nos novos e, se marcado, nos atualizados. O identificador oficial é o da importação.
- **Histórico e "Reverter importação"**: cada importação guarda o antes e o depois de cada contato (`import_changes`). Reverter, numa transação, manda os criados para a lixeira e devolve os valores anteriores dos atualizados, tirando só o que a importação acrescentou. O que mudou depois (à mão ou outra integração), ou contato criado que já tem negócio/conversa, vira **conflito** com os valores de antes, da importação e de agora, decidido um por um. Não reverte duas vezes.
- **Contatos › Gerenciar em lote**: excluir os contatos de uma etiqueta (só os criados por uma importação, recomendado, ou todos), com contagem, prévia e o nome da etiqueta digitado. **Lixeira**: exclusão lógica (o contato some de todas as telas por regra de acesso do banco; e-mails, telefones e etiquetas ficam guardados), restauração, "Excluir definitivamente" com confirmação e prazo configurável (30 dias por padrão); depois do prazo o despachante apaga de vez.
- **Campos obrigatórios ao marcar ganho** (Configurações › Funis › "Ao marcar como ganho", em todos os funis): valor, data do fechamento, aniversário do cliente (no contato) e campos do negócio (ex.: Administradora e Objetivo da compra como listas de opções cadastradas ali mesmo; Grupo e cota como texto). A janela de ganho pede o que falta e grava tudo junto. Fechar em lote respeita os campos; o administrador pode fechar negócios antigos sem eles.
- **Fluxo do WhatsApp**: pergunta que guarda a resposta no **nome do contato** e ação "Atualizar o nome do contato" (texto que não parece nome não troca). Variável nativa `{{primeira_resposta}}` (a primeira mensagem da pessoa depois que o fluxo começou, mesmo durante um "Esperar") e regra "Variável está vazia".
- Migração 0034 (só acrescenta): lixeira em `contacts` (`deleted_at`, `deleted_snapshot`), regra de acesso que esconde os excluídos, `contact_deletions`, `contact_trash_settings`, `import_changes`, colunas de etiqueta/revisão/reversão em `imports`.

### Velip nas campanhas de voz (28 nov 2026)

- Nova operadora "Velip" (API v2 em https://vox.velip.com.br/api/v2, token `tsid` de Integrações › Tokens API, cifrado). "Testar" confere o token (GetUserID) e faz a ligação de teste.
- O que a pessoa ouve: áudio gravado da biblioteca (sobe uma vez para a Velip por CreateAudioFile e o identificador fica guardado), áudio já cadastrado na Velip (GetAudiosList) ou texto falado com as vozes da conta (GetTTSVoices), com `<NOME>` virando o primeiro nome.
- Teclas: confirmação da Velip (type 6, teclas aceitas), com as mesmas ações das outras operadoras. Transferência para atendente, fila (FI…) ou agente de IA (RT…), ao apertar a tecla ou ao atender, com gravação ("ouvir gravação" no relatório). Novas tentativas para quem não atende (`repeat`) e horário permitido por DDD (`bkddd`). SMS junto pela Velip (MakeSMS, 160 caracteres).
- Resultado: o CRM manda o endereço de retorno em cada ligação (`rurl`, JSON, formulário ou GET), com `ctid` = destinatário; "URL atendimento" da Velip (tecla e "atendeu" na hora) pode apontar para o endereço único da conta, que acha a ligação pelo `cd_id`. Sem aviso, o despachante consulta GetCallStatus.
- Migração 0033: operadora `velip`, `voice_providers.audio_cache` e `campaign_recipients.call_recording_url`.
- Testado com uma Velip de mentira no formato da documentação pública. **Falta o teste com a conta real** (a conta está "em análise": só liga para o celular de quem abriu a conta até a Velip liberar).

### Fluxos, formatação do WhatsApp e conversa completa (28 nov 2026)

- Fluxos no WhatsApp: a palavra-chave exata (ex.: "#01") começa o fluxo mesmo com outro fluxo esperando a resposta da pessoa (o que esperava é cancelado). Mensagem para si mesmo no celular conectado (conversa "Você") também testa o fluxo. Botão "Testar" no editor mostra as últimas mensagens que chegaram no número e o que os fluxos fizeram com cada uma (`GET /api/v1/instagram/accounts/:id/events`).
- Área de trabalho do fluxo: zoom no alto à direita, sempre visível (−, barra, +, 100%, "Ver tudo"), Ctrl + rolar o mouse e Ctrl +/−/0.
- Formatação do WhatsApp (negrito, itálico, tachado, monoespaçado, listas, citação) com "Prévia" em balão: campanha, campanha pausada, conversa, fluxos, respostas prontas, ações agendadas, automações, modelos, pós-venda e campanha de voz. As mensagens do WhatsApp aparecem formatadas na conversa.
- Conversa completa: mensagens com endereço privado do WhatsApp (@lid) passam a ser reconhecidas (o CRM aprende o número quando vem junto; migração 0032 `whatsapp_lids`), inclusive as mandadas pelo celular. "Sincronizar com o celular" na conversa (e automático ao abrir, no máximo 1 vez por minuto) traz da Evolution as últimas 100 mensagens da conversa que faltarem, em ordem, sem disparar fluxos (`POST /api/v1/conversations/:id/sync`).

### Data do fechamento e pós-venda (27 nov 2026)

- Ao marcar ganho ou perdido, campo "Data do fechamento" (padrão hoje, sem datas futuras): negócio antigo ou importado fecha com a data real e conta no mês certo em relatórios, metas e KPIs (`closed_at` e a passagem no funil). "Alterar data" na página do negócio fechado (`PATCH /api/v1/deals/:id/closed-at`).
- Lista de negócios: caixas de seleção e "Fechar como ganho/perdido" em lote, com data, motivo e observação; os que não dá para fechar (campo exigido pela etapa, regra do funil, sem permissão) voltam com o motivo; os que já estão fechados com o mesmo resultado só têm a data corrigida (`POST /api/v1/deals/bulk-close`).
- Pós-venda (menu "Pós-venda"): X dias depois do ganho avisa a equipe — o responsável (só os dele), pessoas fixas e números avulsos — por WhatsApp e/ou no sininho, repetindo a cada Y dias até N avisos ou até marcarem "Feito". Horário mínimo do dia, funis, "só ganhos a partir de" (para não avisar a base antiga toda), aviso e mensagem ao cliente editáveis com variáveis e prévia; salvo como padrão da empresa.
- Tela com "Para contatar", "Próximos 30 dias" e "Feitos": telefone, dias desde o fechamento, avisos enviados, mensagem pronta (editável) com "Abrir conversa com a mensagem", "Copiar" e "Abrir no WhatsApp do celular"; "Feito" com observação vai para o histórico do negócio; "Desfazer" volta a lembrar. Vendedor vê só os clientes dele.
- Migração 0031: `aftersale_settings`, `deal_aftersale` e `app.claim_aftersale` (o banco marca o aviso, sem duplicar).

### Campanha: editar a mensagem com a campanha pausada e nome estranho no cadastro (27 nov 2026)

- Pausada ou agendada (sem fluxo): botão "Editar mensagem" (texto, assunto do e-mail, variáveis do modelo oficial, ou o WhatsApp/SMS da campanha de voz). Quem ainda está na fila recebe o texto novo ao retomar; quem já recebeu não muda. `PATCH /api/v1/campaigns/:id/content`.
- Nome que não parece nome ("sem nome", números, emoji, frase ou empresa, outro alfabeto) fica em branco na mensagem, sem deixar "Olá , tudo bem"; `{{primeiro_nome|cliente}}` usa a alternativa. `{{Nome}}` em maiúscula também vale. Nomes todo em maiúsculas saem como "Reinaldo".
- A prévia do público e a campanha pausada mostram quem tem nome estranho, com link para corrigir o cadastro. `GET /api/v1/campaigns/:id/odd-names`.

### Campanhas de voz: torpedo de voz com a operadora escolhida em cada campanha (27 nov 2026)

- Novo tipo de campanha "Ligação (torpedo de voz)": liga para o público, toca um áudio (da biblioteca, gravado na hora pelo microfone ou enviado em MP3/WAV/M4A/OGG; tudo vira MP3) e, se quiser, espera uma tecla. Cada tecla pode marcar etiqueta, mandar o WhatsApp, mandar o SMS, avisar o responsável e descadastrar ("não ligar mais").
- WhatsApp (QR code ou oficial) e SMS junto, opcionais: junto com a ligação, só se atender, só se não atender ou só ao apertar uma tecla marcada. SMS sai pela mesma operadora.
- Operadoras (Configurações › Canais › Ligações): Twilio, Plivo, Telnyx (TeXML), Zenvia Voz (TotalVoice), Infobip, central própria SIP/Asterisk (pela ARI, com o roteiro `crm-voz` na tela) e "Outra operadora (API)" para qualquer empresa com API (ligueLead, Orbsofty…). Várias por empresa; a campanha escolhe qual usar. Tokens cifrados; "Testar" confere as credenciais e faz uma ligação de verdade — a operadora só fica "Testada" quando a ligação é atendida.
- Resultado por ligação (atendeu, não atendeu, ocupado, caixa postal, falha, tecla, duração, WhatsApp/SMS enviados) no relatório; a etiqueta de sucesso vai para quem atendeu. Público, filtros, ritmo, limites, pausa e "Ritmo e limites" iguais às outras campanhas; supressão e consentimento pelo canal "phone".
- Avisos das operadoras em `/api/v1/public/voz/<operadora>.<assinatura>/<destinatário>/<evento>` (endereço assinado); áudio público assinado em `/api/v1/public/voz/audio/…` (MP3 ou WAV 8 kHz). Zenvia é consultada pelo despachante; sem aviso em 30 min a ligação fecha como falha (central própria: 5 min = não atendeu).
- Migração 0030: `voice_providers`, `campaigns.voice_provider_id/voice`, resultado em `campaign_recipients.call_*`, `app.voice_provider_tenant` e `app.voice_pending_calls`.
- Testado com operadoras de mentira (formato da Twilio, Zenvia, ARI do Asterisk e API própria). **Nenhuma operadora foi validada com conta real ainda**: cada uma fica validada no primeiro teste atendido com as credenciais da empresa. A central própria precisa de um Asterisk com tronco SIP; instalar um na VPS depende de autorização (contêiner novo e portas SIP/RTP).

### Excluir campanhas e rascunhos (27 nov 2026)

- Lista de campanhas: lixeira em cada linha, seleção com "Selecionar rascunhos" e "Excluir N selecionadas". Rascunho e agendada também se excluem pela própria página. Em andamento ou pausada: cancele antes. Fica na auditoria (`campaign.delete`).
- `POST /api/v1/campaigns/bulk-delete { ids }` devolve `{ deleted, kept }`.

### Campanha: etiqueta de quem recebeu com sucesso (27 nov 2026)

- Em Configurações da campanha (e depois, na página da campanha): "Ao enviar com sucesso, marcar com a etiqueta". Cada envio com sucesso coloca a etiqueta no contato; escolher depois marca também quem já recebeu. Serve para filtrar em Contatos ou no público da próxima campanha.
- Migração 0029: `campaigns.success_tag_id`. `PATCH /api/v1/campaigns/:id/success-tag { tagId }`.

### Campanhas: filtros com inclusão e exclusão, limites e pausa programada (27 nov 2026)

- Público: "Incluir quem tem negócio em" e "Excluir quem tem negócio em", com vários funis, várias etapas por funil (nenhuma marcada = o funil todo) e a situação do negócio (em andamento, ganho, perdido ou qualquer); etiquetas com "alguma delas" ou "todas elas", além de "sem estas etiquetas". O formato antigo (um funil e uma etapa) continua valendo.
- Envio: dias da semana, máximo por hora e por dia (ao chegar no limite, espera e continua de onde parou) e pausa automática numa data e hora. "Ritmo e limites" muda tudo isso com a campanha em andamento; "Pausar" e "Retomar" continuam de onde parou.
- Migração 0028: `campaigns.window_days/max_per_hour/max_per_day/pause_at` e `app.campaign_claim` respeitando os dias.

### Telefones no público das campanhas (27 nov 2026)

- Campanha de WhatsApp usa qualquer telefone do contato (celular, WhatsApp, trabalho, casa ou fixo; o tipo nunca foi filtro). Contato sem telefone usa o da organização dele.
- A prévia do público mostra "Ver quem está sem telefone" (até 50, com link) e aponta o provável duplicado: outro contato com o mesmo nome que tem telefone (comum depois de importar pessoas e negócios separados).
- A página do contato avisa duplicado também pelo mesmo nome (quando falta e-mail ou telefone), com "Mesclar aqui".
- Contatos: filtro "Com telefone / Sem telefone".
### Fluxos no WhatsApp por QR code (27 nov 2026)

- O construtor de fluxos (arrastar e soltar) agora funciona com o número conectado por QR code (Evolution), além do oficial e do Instagram.
- Opções de resposta numeradas (1️⃣ 2️⃣ … até 10), porque fora da API oficial o WhatsApp não mostra botões; a pessoa responde com o número, o nome ou palavras extras da opção ("sim", "quero"). Links vão no fim da mensagem.
- Saídas novas no bloco de mensagem: "Outra resposta" (QR code) e "Não respondeu" (prazo configurável); resposta fora das opções pede de novo até 2 vezes.
- Bloco novo "Sorteio (teste A/B)"; ações novas "Mover negócio para uma etapa" e "Tirar das campanhas".
- Mensagens com "digitando…" proporcional ao texto; mídia da biblioteca também pelo QR code; se a equipe responder pelo celular, o fluxo daquela pessoa para.
- Campanha com fluxo pelo QR code (Campanhas › Nova › "Conversa com fluxo"), no máximo 15 envios por minuto com intervalos variados.
- Fluxo novo de QR code já vem com um exemplo pronto (promoção com "Quero saber mais", "Agora não" e "Não quero receber").

### Transcrição das notas de áudio (25 nov 2026)

- Cada nota de áudio ganha o texto logo abaixo do player ("Transcrevendo…" enquanto processa; botão "Copiar"). Notas antigas têm o botão "Transcrever"; falha mostra "Tentar de novo".
- Padrão grátis, no próprio servidor: whisper.cpp v1.8.2 compilado na imagem da API com o modelo Whisper "small" quantizado (ggml-small-q5_1, ~190 MB), em português, usando metade dos núcleos (até 4), uma nota por vez.
- Opcional: OpenAI com a chave da empresa (Configurações › Integrações › Transcrição de áudio). A chave é conferida na OpenAI ao salvar, fica cifrada (AES-256-GCM) e nunca volta para a tela; modelos gpt-4o-mini-transcribe (padrão), gpt-4o-transcribe ou whisper-1.
- Migração 0027: `notes.transcript/transcript_status/transcript_at/transcript_by` e `transcription_settings`.
- Variáveis opcionais: `WHISPER_THREADS`, `WHISPER_LANG` (padrão `pt`), `OPENAI_BASE_URL`.
- O teste da stack transcreve uma amostra real com o modelo da imagem.

### Fase 1: fundação

| Item | Evidência |
| --- | --- |
| Banco: papéis, contexto de empresa, RLS forçado, funções de autenticação | Migrações `0001` a `0003`; testes de banco no PostgreSQL 16 e 18 |
| Login, sessão no servidor, bloqueio progressivo, CSRF, nova senha, troca de senha | Integração e ponta a ponta |
| Verificação em duas etapas com códigos de recuperação, obrigatória nas áreas administrativas | Vetores das RFC 4226 e 6238; integração; ponta a ponta |
| Convites, várias empresas por pessoa, sessões abertas | Integração e ponta a ponta |
| Matriz de permissões, oito perfis padrão, perfis personalizados com alcance | Domínio e integração |
| Usuários, equipes, dados da empresa, identidade visual com contraste calculado | Integração e ponta a ponta |
| Auditoria só de inserção; plataforma para criar e suspender empresas | Integração e ponta a ponta |
| Stack de produção com Traefik, segredos, cópia diária e restauração | `deploy/teste-stack.sh` no CI |

### Ganhos e perdidos no topo do quadro (16 nov 2026)

- Os atalhos "Ganhos" e "Perdidos" (quantidade e valor dos últimos 30 dias, clique abre a lista) ficam na barra de filtros do quadro. As áreas para soltar como ganho ou perdido aparecem fixas no rodapé só enquanto se arrasta um cartão.
- Cabeçalho das etapas com fundo na cor da etapa (faixa, ponto e contador), separado dos cartões; cartões com sombra suave.

### Editar notas já inseridas (16 nov 2026)

- O lápis aparece para o autor e também para administrador e gestor, que podem corrigir notas de outras pessoas (inclusive as importadas). O autor da nota continua o mesmo e o histórico registra "Editou uma nota de outra pessoa". A lixeira segue a regra que a API já tinha (autor, ou quem pode excluir contatos em toda a empresa).

### Responsável em massa e aviso de negócio parado agrupado (16 nov 2026)

- Negócios › Trocar responsável: passa vários negócios de uma vez para outra pessoa, filtrando por funil (ou todos), responsável atual (qualquer, sem responsável ou alguém) e situação (só em andamento ou todos). Mostra quantos vão mudar antes de confirmar; o histórico de cada negócio, a auditoria (`deal.bulk_owner`) e o aviso para o novo responsável registram a troca. Precisa de "Atribuir negócios e leads"; o líder só passa para alguém da equipe.
- Aviso de negócio parado: quem recebe (quem cadastrou, o responsável, pessoas fixas ou o responsável + as fixas) e por onde (WhatsApp e/ou aviso no CRM, no sininho). Cada pessoa recebe **uma mensagem só** por rodada com o resumo dos seus negócios parados (os 10 mais antigos, "e mais N" e o link da lista de parados), em vez de uma por negócio; entre um WhatsApp e outro há uma pausa de 1,5 s.
- Lista de negócios: filtro "Só parados" e "Todos os funis".
- Migração 0026: `pipelines.stale_recipients/stale_member_ids/stale_whatsapp/stale_in_app`; `app.claim_stale_deals` também atende o aviso só no CRM e pega até 2.000 negócios por rodada. Funis existentes continuam como estavam (quem cadastrou, por WhatsApp).

### Negócio: notas de áudio, conversas no card, excluir atividade e negócio parado (16 nov 2026)

- Notas: editar o texto (quem escreveu) e gravar áudio no navegador; a equipe ouve na própria nota. O áudio não aparece em Arquivos e sai junto quando a nota é apagada.
- Painel "Conversas" no negócio: o histórico com o contato (WhatsApp, Instagram, e-mail) atualiza sozinho e dá para responder dali.
- Atividades: botão de excluir (na série, "só esta" ou "esta e as próximas").
- Negócio parado: aviso vermelho "Parado há N dias" no card, na lista e no negócio. Prazo por etapa (já existia) ou padrão do funil (Configurações › Funis › Negócio parado). Opcional: aviso por WhatsApp para quem cadastrou (ou o responsável), repetido a cada N dias, pelo número escolhido, das 8h às 20h no fuso da empresa; o histórico registra cada aviso.
- Migração 0025: `notes.file_id` (nota só de áudio), `pipelines.stale_days/stale_notify_days/stale_account_id`, `deals.stale_notified_at` e `app.claim_stale_deals`.

### Conversas: ocultar e filtrar por número/conexão (16 nov 2026)

- Administrador e gestor podem ocultar conversas (spam, contatos pessoais): botão "Ocultar" na conversa ou "Selecionar" para várias. Elas saem da lista e do contador de não lidas, ficam em "Ocultas" e podem voltar com "Mostrar de novo". Mensagem nova não traz de volta. Nada é apagado.
- Filtro "Número / conexão" (aparece com mais de uma conta): mostra só as conversas com mensagens daquele número ou caixa; a lista mostra por qual conexão veio a última mensagem.
- Migração 0024: `hidden_at`/`hidden_by` em `conversations` e índice para o filtro por conta.

### Mensagens do WhatsApp sem conteúdo e transferência de negócio entre funis (11 nov 2026)

- WhatsApp (Evolution): mensagens embrulhadas (temporárias, "ver uma vez", enviadas de outro aparelho) e tipos menos comuns (respostas a botões e listas, enquetes, pedidos) passam a mostrar o conteúdo.
- Quando o aviso chega vazio (o WhatsApp ainda está decifrando), o CRM completa a mensagem assim que o conteúdo chega com o mesmo id, tenta de novo pela Evolution depois de 20 s e mostra "Carregar mensagem" para buscar sob demanda (mensagens antigas inclusive).
- WhatsApp oficial: localização, contato, pedido e mensagens que a API não entrega passam a ter texto explicando.
- Negócio › "Transferir funil": escolhe o funil ativo e a etapa; histórico, atividades e arquivos vão junto; ganho/perdido volta a ficar em andamento; o histórico registra os dois funis.

### Transmissões e fluxos do WhatsApp oficial, estilo Manychat (11 nov 2026)

- Novo menu WhatsApp (Fluxos, Transmissões, Resultados, Modelos). O editor é o mesmo dos fluxos do Instagram, com o bloco "Modelo aprovado": escolhe um modelo aprovado do número (imagem/vídeo/documento no topo, variáveis e botões) e cada resposta rápida do modelo vira um caminho.
- Gatilhos: "Quando você envia uma transmissão" (a campanha manda o modelo para todo o público e o clique continua a conversa) e "Palavra na mensagem".
- Depois do clique: texto com até 3 botões (mensagem interativa), mídia da biblioteca, esperar, pergunta (e-mail, telefone, campo), condição e ações no CRM (etiqueta, campo, lead, negócio, aviso, passar a conversa). Escrever o nome do botão também vale como clique; a Meta mandar o número sem o nono dígito também.
- Campanhas › Nova (ou "Enviar transmissão" no fluxo): no WhatsApp oficial, escolha "Transmissão com fluxo". Público, ritmo, agendamento e aprovação continuam os mesmos; a campanha mostra quantos tocaram num botão e os resultados por botão ficam em WhatsApp › Resultados.
- Mensagens dos fluxos ficam em Conversas, com a campanha. Mensagem livre fora das 24 h é recusada pela própria regra do WhatsApp (o passo falha com o motivo).
- Migração 0023: coluna `channel` nos fluxos (os do Instagram ficam como estão), gatilhos `wa_broadcast` e `wa_keyword`, `campaign_id` na execução e `flow_id` na campanha.
- Validação real com a Meta (modelo com botões aprovado, transmissão e clique) depende do número oficial conectado; os testes usam a Cloud API simulada.

### Funis arquivados e limpeza de negócios (11 nov 2026)

- Configurações › Funis mostra os funis arquivados numa seção própria, com renomear, desarquivar, limpar e excluir. Cada funil mostra quantos negócios tem.
- O nome só precisa ser único entre os funis ativos: dá para criar um funil novo com o nome de um arquivado. Desarquivar com nome repetido pede para renomear.
- Zona de risco (quem pode excluir negócios da empresa toda): "Limpar negócios" apaga de uma vez todos os negócios do funil (ou só em andamento, ganhos ou perdidos) e "Excluir funil" apaga o funil junto com os negócios. As duas pedem o nome do funil digitado; os contatos continuam.
- Migração 0022 só troca o índice do nome do funil.

### Importar do Pipedrive (10 nov 2026)

- Contatos › Importar (e Negócios › Importar) aceitam direto as exportações do Pipedrive: pessoas ("Pessoa - …") e negócios ("Negócio - …"). O tipo é reconhecido sozinho e as colunas já vêm ligadas.
- Telefones arrumados: celular antigo sem o 9 ganha o 9, número sem o 55 vira Brasil quando tem DDD, números de fora com o código do país (EUA, Portugal, Reino Unido, Japão…), apóstrofo do Excel, vários números na célula e número colado duas vezes.
- E-mails de preenchimento ("naopossuo@gmail.com", "teste@teste.com") são ignorados e não juntam pessoas diferentes.
- Negócios: valor em qualquer formato (547812.9, 1.200.000,50), pessoa achada pelo e-mail, telefone ou nome (homônimos repartidos), funil e etapa pelo nome ou os escolhidos, situação (ganho/perdido), previsão de fechamento e próxima atividade (vira tarefa). Importar de novo não duplica.
- Conferido com os arquivos reais exportados pelo usuário (não guardados no repositório): 514 pessoas e 546 negócios, sem nenhum erro, com o total de R$ 31.514.648,89 batendo.
- Migração 0021 só amplia os tipos de importação aceitos.

### Ajustes de 10 nov 2026

- Contato do Instagram: nome do perfil (também quando a mensagem foi mandada pelo celular) no lugar de "@usuario" ou "Instagram 123456", e o e-mail e o telefone que a pessoa escreve nas mensagens entram no contato. O que foi preenchido à mão não é trocado. O Instagram não fornece e-mail nem telefone pela API.
- Negócios ganhos e perdidos: botões "Ver ganhos" e "Ver perdidos" no quadro abrem a lista; o negócio continua com histórico, anotações e "Reabrir".
- Automações: ação "Avisar a equipe" por WhatsApp e/ou e-mail, para pessoas da equipe e outros números e e-mails, com até 5 anexos (PDF, imagem, vídeo, áudio) e a variável {{link}}. O WhatsApp de cada pessoa fica em Configurações › Usuários.
- Mídia do Instagram: limite de 100 MB para o que chega, nova tentativa com e sem token e o motivo exato quando o arquivo não abre.
- Migração 0020 só acrescenta `memberships.notify_phone`.

### Mídia nas conversas e áudio gravado (9 nov 2026)

- Imagem abre ampliada numa janela; vídeo e áudio tocam no CRM; PDF abre no leitor, sem baixar.
- Instagram: áudio, vídeo, arquivo, reels e publicação compartilhados são reconhecidos; o endereço da mídia fica guardado e o arquivo pode ser buscado de novo ("Abrir documento"). Mensagens antigas que chegaram sem arquivo não têm o endereço guardado.
- Botão "Gravar áudio" no WhatsApp (Evolution e oficial, como mensagem de voz) e no Instagram; envio de imagem, vídeo e PDF pelo Instagram.
- Imagem da API ganha o ffmpeg. Migração 0019 só acrescenta `messages.media_url`.

### Instagram estilo Manychat e modelos do WhatsApp com mídia (9 nov 2026)

- Menu novo **Instagram**: Fluxos, Resultados, Mídias, Contatos e Diagnóstico. Nada do que já existia mudou.
- Gatilhos: comentário em post ou reels (qualquer um ou até 20 escolhidos), comentário em live, palavra no direct, resposta a story, menção em story e reação a mensagem; palavras-chave (contém, exata ou qualquer texto) e frequência.
- Editor em tela com blocos ligados por setas: responder no comentário (sorteia até 3), responder no privado com botão, texto com até 3 botões, imagem/vídeo/áudio/PDF, esperar, pergunta (guarda e-mail, telefone, campo ou variável), condição (etiqueta, segue a conta, variável) e ações no CRM (etiqueta, campo, lead, negócio, aviso, passar a conversa). Salva sozinho, desfazer e refazer, avisos por bloco, Visualizar (simula sem mandar nada) e Publicar.
- Contatos e Conversas são os do CRM: quem passa pelo fluxo vira contato com o @, e as mensagens aparecem na conversa.
- WhatsApp oficial: modelos com cabeçalho de imagem, vídeo ou documento, rodapé, botões de link e telefone e prévia no celular; campanhas e conversas mandam o arquivo do cabeçalho.
- Migrações 0017 e 0018 só criam tabelas e colunas novas.
- Testes: banco 520 verificações; API com os fluxos (7 cenários) e os modelos com mídia; ponta a ponta com o fluxo "eu quero" (criar, visualizar, publicar, comentário real do servidor falso, resultados, contatos, mídias, diagnóstico) e o modelo com imagem.
- Falta o teste com a Meta de verdade: assinar no app os campos `comments`, `live_comments`, `mentions`, `message_reactions`, `messaging_postbacks` e liberar a permissão `instagram_business_manage_comments`.

### Telas blindadas e versão visível (21 out 2026)

- Depois da atualização, o usuário ainda via "This page couldn't load". A versão #27 já mostrava um aviso em português nesses casos, então a interface nova não estava rodando no navegador (aba aberta antes da atualização) ou no servidor.
- Versão (data-commit) gravada nas imagens: aparece no rodapé do menu e em /api/healthz.
- Aviso "O CRM foi atualizado… Recarregar" quando a versão do servidor muda.
- Todos os formatadores de data passam a ignorar datas inválidas (sem RangeError). Campos personalizados tolerantes.
- Avisos de erro mostram a mensagem técnica, a versão e o endereço; global-error.tsx cobre erros fora das telas internas.
- Testes: API 261; ponta a ponta 41.

### Correção: negócio com previsão de fechamento (21 out 2026)

- Sintoma: "This page couldn't load" ao abrir ou mover um negócio com previsão de fechamento.
- Causa: o driver do banco devolvia a coluna `date` como data com hora ("2026-11-15T00:00:00.000Z"). A interface esperava "2026-11-15", a data virava inválida e a página quebrava.
- Correção: colunas `date` voltam como texto AAAA-MM-DD; a formatação de datas não quebra mais com valor inesperado; o formulário mantém a data ao editar.
- Telas internas ganharam um aviso de erro (error.tsx), em vez de a página inteira cair.
- A agenda de hoje no Início não faz mais o pedido antes de saber quem é a pessoa (o pedido devolvia 422).
- Testes: API 261; ponta a ponta 40, com o caminho editar → previsão → mudar de etapa → abrir pelo quadro.

### KPIs por funil (20 out 2026)

- Um painel de KPIs para cada funil (ex.: Tráfego pago, Prospecção ativa), para não misturar os números. Contato com a etiqueta do funil é dele; reuniões e vendas dessa pessoa entram só nesse painel (decisão do usuário: etiqueta por funil).
- Só o funil marcado recebe o investimento em anúncios (decisão do usuário). A etiqueta de lead já escolhida virou o funil "Tráfego pago" (migração 0016).
- Prospecção: o que o CRM registra mais o número lançado pelo vendedor no Início ("Prospecção do dia", até 7 dias para trás); o gestor lança ou corrige qualquer um no painel.
- Áudio do WhatsApp toca até o fim (PR #25): a atualização da conversa não recria mais o player; download com Range.
- Testes: banco 491; API 260; ponta a ponta 40.

### KPIs fiéis (20 out 2026)

- Lead = contato com a etiqueta escolhida em KPIs › Etiqueta de lead, contado na data em que recebeu a etiqueta (decisão do usuário). Sem etiqueta, aviso na tela e regra antiga.
- "Conferir" em cada número: lista do que foi contado, link para o registro e "Não contar" (sai só dos KPIs, reversível). Ticket = valor do negócio ganho (decisão do usuário: corrigir no negócio).
- Etiqueta guarda a data em que foi colocada; editar o contato não muda a data. Migração 0015.
- Testes: banco 478; API 260; ponta a ponta 40.

### KPIs com investimento em anúncios (20 out 2026)

- Início › KPIs (só para quem vê relatórios da empresa toda): custo por reunião realizada, conversão na reunião e reuniões por venda, ticket médio, no-show com meta de até 20%, investimento, leads e custo por lead, custo por venda, ROAS, funil e calculadora do fator de escala (meta → vendas → reuniões → investimento, por dia).
- Planilha por período (diário, 3 dias, semanal de segunda a domingo, quinzenal, 30 dias), com total, "Copiar para planilha" e CSV.
- Investimento: lançado à mão (Meta, Google, TikTok, outro; valor e período, dividido pelos dias) ou importado da Meta Ads (Marketing API, insights diários, token ads_read cifrado, a cada 6 h). Google Ads: só manual (a API exige token de desenvolvedor aprovado).
- Migração 0014 (ad_accounts, ad_spend, app.ad_sync_due). Meta Ads validada só contra a Graph API falsa.
- Testes: banco 467 verificações; API 259; ponta a ponta 40.

### Indicadores comerciais (20 out 2026)

- Início › Indicadores comerciais: leads contatados, calls agendadas e realizadas (com comparecimento), vendas na call e no follow-up, conversão, tempo médio até a venda, valores, comparação com o período anterior, dia a dia e tabela por vendedor. Filtros: hoje, 7, 14, 30, 90 dias ou personalizado; vendedor; equipe.
- Ao concluir uma ligação ou reunião, o CRM pergunta o resultado (realizada, não compareceu, remarcada). Migração 0013.
- Venda na call = ganho no mesmo dia da call realizada (decisão do usuário); follow-up = depois. Áudio do WhatsApp com player (PR #21).
- Testes: banco 452 verificações; API 255; ponta a ponta 39.

### Instagram e WhatsApp oficial (bloco 4 dos ajustes de 14 out 2026)

| Item | Evidência |
| --- | --- |
| WhatsApp pela API oficial da Meta (Cloud API): cadastrar com token permanente e chave do app, conferir na Meta, avisos assinados num endereço próprio, receber texto e mídia, responder, status de entrega e leitura | Integração e ponta a ponta contra uma Graph API falsa |
| Regra das 24 h: fora da janela, só modelo aprovado (a tela abre os modelos) | Integração; ponta a ponta |
| Modelos: criar (título, variáveis com exemplos, rodapé, botões), aprovação pelo aviso ou sincronizando, excluir; usar na conversa e nas campanhas | Banco; integração; ponta a ponta |
| Instagram: cadastrar, receber mensagens diretas (contato com o @), responder em até 24 h | Integração; ponta a ponta |
| Passo a passo da conexão (WhatsApp oficial e Instagram) ao lado do canal, no formulário e em página própria para imprimir; registro do número com o PIN e renovação automática do token do Instagram | Banco; integração; ponta a ponta |
| Teste com a Meta de verdade | **Pendente** (precisa do app e do número da empresa) |

### Operação e ações agendadas (bloco 3 dos ajustes de 14 out 2026)

| Item | Evidência |
| --- | --- |
| Início › Operação de atendimento: mensagens, tempo médio de resposta, encerradas, follow-ups, conversas ativas e sem responsável, com filtros de período, canal, atendente e equipe | Integração; ponta a ponta |
| Tendências por dia (conversas e tempo de 1ª resposta), mapa de calor por dia e hora, resumo do funil, desempenho por canal e por atendente, funil por etapa | Integração; ponta a ponta |
| Contatos › Ações agendadas: mensagens agendadas, passos de automação, campanhas e tarefas numa lista por dia, com filtros | Integração; ponta a ponta |
| Agendar mensagem de WhatsApp ou e-mail (pela lista ou pela caixa da conversa), mudar e cancelar; envio no horário pelo despachante | Banco; integração; ponta a ponta |
| CSAT (nota de satisfação): não incluído; depende de uma pesquisa de satisfação | — |

### Campanhas (bloco 2 dos ajustes de 14 out 2026)

| Item | Evidência |
| --- | --- |
| Campanhas de WhatsApp e e-mail em 5 passos (Geral, Audiência, Conteúdo, Configurações, Revisão), com rascunho salvo a cada passo | Ponta a ponta |
| Público por etiquetas (incluir e excluir), responsável, equipe, funil e etapa, origem e data de cadastro; prévia de quantos recebem e por que alguns ficam de fora | Integração; ponta a ponta |
| Supressão e consentimento respeitados; "responda SAIR" no WhatsApp e link de descadastro (com List-Unsubscribe) no e-mail | Integração |
| Envio no ritmo (mensagens por minuto) e na janela de horário; agendamento; pausar, retomar, cancelar; pausa sozinha se o WhatsApp desconectar | Banco; integração |
| Relatório: enviadas, entregues, lidas, respostas, falhas, não enviadas e lista de destinatários | Integração; ponta a ponta |
| Aprovação: quem edita campanhas (marketing) monta; quem aprova (administrador, gestor) inicia | Integração |

### Conversas (bloco 1 dos ajustes de 14 out 2026)

| Item | Evidência |
| --- | --- |
| Automações no menu principal, entre Organizações e Agenda | Ponta a ponta |
| Iniciar conversa de WhatsApp ou e-mail com quem nunca escreveu (contato cadastrado ou novo, pela tela de Conversas ou pelo contato) | Integração; ponta a ponta |
| Conversas separadas por canal (WhatsApp e e-mail), com estado (aberta, aguardando cliente, encerrada), responsável e equipe; reabre quando o cliente escreve | Banco; integração; ponta a ponta |
| Filtros por estado, canal, responsável, equipe, etiqueta, negócio (aberto, sem negócio, funil) e não lidas | Integração; ponta a ponta |
| Assumir conversa sem responsável (`conversations:take`); atribuir e trocar equipe (`conversations:assign`) | Integração |
| Respostas prontas de WhatsApp e e-mail (da empresa e pessoais), com variáveis e atalho "/" na caixa de mensagem | Banco; integração; ponta a ponta |

### Lote 3: automações e n8n

| Item | Evidência |
| --- | --- |
| Automações com gatilho (contato, lead e negócio novos, mudança de etapa, ganho, perda, mensagem recebida, aniversário, negócio parado), filtros (funil, etapa, etiqueta, origem) e ações em sequência (WhatsApp, e-mail, tarefa, etiqueta, mover etapa, webhook, esperar) | Banco; integração contra Evolution e SMTP falsos; ponta a ponta |
| Variáveis nos textos ({{primeiro_nome}}, {{empresa}}, {{negocio}}…); modelos prontos na tela | Integração; ponta a ponta |
| Registro de cada execução com o que cada ação fez, ou por que não se aplicou | Integração; ponta a ponta |
| Lista de supressão respeitada; resposta automática no máximo a cada 12 h por contato; limite de automações do plano | Integração |
| Chaves de API e entrada do n8n: contato achado ou criado, organização e etiquetas pelo nome, negócio no funil e etapa escolhidos (pelo nome), lead | Integração; ponta a ponta |

### Backup e restauração pela Plataforma

| Item | Evidência |
| --- | --- |
| Cópia com banco, arquivos e manifesto (empresas e migrações); automática diária com retenção; "Fazer cópia agora" | Agente com PostgreSQL real; integração; ponta a ponta; stack amd64 e arm64 |
| Baixar a cópia (cópia externa manual) e enviar uma cópia guardada fora, conferida antes de aparecer | Integração |
| Restaurar uma empresa (volta a existir se foi excluída; as outras não mudam; arquivos voltam) | Agente; integração; ponta a ponta; stack |
| Restaurar o banco inteiro, com o anterior guardado e cópia de segurança automática antes | Agente; stack |
| Cópias antigas (.dump sem donos) restauram com os donos certos | Agente |
| Configurações › Cópias de segurança: o administrador da empresa faz, baixa, restaura e exclui cópias só da própria empresa (dados e arquivos, sem senhas); outra empresa não vê nem usa; cópias apagadas sozinhas depois de 7 dias (`DIAS_COPIAS_EMPRESA`) | Agente; integração; ponta a ponta |

### Lote 2: canais e mensagens

| Item | Evidência |
| --- | --- |
| Configurações › Canais: conectar número de WhatsApp pelo CRM (instância `crmwta-*` criada na Evolution existente, QR code renovado, fecha sozinho ao conectar), desconectar, refazer o webhook, remover | Integração e ponta a ponta, contra uma Evolution falsa |
| Receber WhatsApp: contato criado para número novo, número sem o nono dígito casa com o cadastrado, mídia guardada, grupos e reações fora, aviso repetido entra uma vez | Integração; domínio |
| Enviar WhatsApp: texto e arquivo, estados enviada, entregue e lida (sem regredir), mensagem do celular no histórico, falha com o motivo | Integração; ponta a ponta |
| E-mail da empresa por SMTP: cadastro com senha cifrada, teste com envio real, envio com assunto e anexo, erro de senha explicado; proteção contra servidor interno | Integração contra um SMTP falso; domínio |
| Conversas: lista no alcance de quem atende, não lidas no menu, resposta pelo canal escolhido | Integração; ponta a ponta |
| Histórico completo no contato: painel Mensagens e linha do tempo (recebida, enviada, não enviada) | Ponta a ponta |
| Limites do plano para números de WhatsApp e caixas de e-mail; privacidade (exportar e anonimizar incluem as mensagens); mesclagem leva as mensagens | Integração; banco |

### Lote 1: plataforma comercial e marca das empresas

| Item | Evidência |
| --- | --- |
| Plataforma: editar empresa (nome, responsável, e-mail, telefone, documento, observações), reenviar convite de administrador, excluir com o identificador digitado (WTA protegida), apagando também os arquivos | Banco; integração; ponta a ponta |
| Planos com preço, período, dias de acesso e limites (usuários, WhatsApp, e-mail, automações, domínio próprio, API); assinatura por empresa com situação e vigência; vencida, a empresa é suspensa sozinha | Banco; integração; ponta a ponta |
| Limite de usuários aplicado no convite e na reativação | Integração |
| Greenn: webhook com segredo, compra paga cria ou renova, reembolso suspende, cancelamento vale até o fim do período, avisos repetidos uma vez só, registro de cada aviso | Integração (avisos no formato da documentação; compra real pendente) |
| Identidade visual: 4 modelos de cores, cor do menu com contraste conferido, logotipo e ícone | Integração; ponta a ponta |
| Domínio próprio: cadastro, instruções de DNS, verificação de DNS e rota; tela de login com o logotipo e as cores da empresa pelo endereço; empresa escolhida sozinha no login | Banco; integração; ponta a ponta |
| Plano, vigência e uso dos limites em Configurações › Empresa | Ponta a ponta |

### Fase 2: CRM comercial

| Item | Evidência |
| --- | --- |
| Contatos e organizações: vários e-mails e telefones normalizados (E.164), etiquetas, campos personalizados, responsável e equipe, aniversário com ano opcional | Integração; ponta a ponta |
| Busca sem acento por nome, e-mail, telefone e documento; filtros, ordenação e paginação | Integração |
| Duplicados por e-mail e telefone, sem revelar o nome de cadastro fora do alcance; mesclagem que preserva negócios, notas, histórico, origem e consentimento, auditada | Integração; ponta a ponta |
| Alcance: comercial vê os próprios (e os contatos dos seus negócios e leads), líder vê a equipe, gestor vê a empresa; fora do alcance responde 404 | Integração, por perfil |
| Funis configuráveis: etapas, ordem, cores, probabilidade, campos exigidos, prazo de inatividade, regras de transição | Integração; ponta a ponta |
| Negócios em quadro com arrastar (também pelo teclado), totais e valor ponderado por etapa; ganho e perda com motivo; itens de produto | Integração; ponta a ponta |
| Histórico de etapas gravado pelo banco, com tempo em cada etapa | Banco; integração |
| Funil restrito: some da lista, da API, do quadro e da exportação para quem não está na lista | Integração |
| Leads: contato existente reaproveitado, rodízio por origem e equipe (30 entradas simultâneas, 10 para cada um), atribuição auditada com aviso, qualificar em negócio, descartar e reabrir | Integração; ponta a ponta |
| Tarefas e agenda: tipos, prioridade, recorrência que mantém o horário local, editar ou excluir "esta e as seguintes", lembrete que vira aviso uma única vez, visões de dia, semana, mês e lista | Integração; ponta a ponta |
| Linha do tempo de cada registro, com nomes dos campos alterados e nunca os valores pessoais | Integração |
| Origem: primeira e última, UTMs e identificadores de clique; a primeira nunca é sobrescrita; campo ausente fica vazio | Banco; integração |
| Arquivos: tipo conferido pelo conteúdo (HTML, SVG e executáveis recusados), limite de tamanho, download só por endereço assinado de 5 minutos, 404 fora do alcance | Integração; ponta a ponta |
| Importação de CSV: 10 mil linhas em lotes, sugestão de colunas, duplicados pulados ou completados, aviso por linha, retomada sem repetir depois de queda | Integração; ponta a ponta |
| Exportação em CSV para o Excel em português, no alcance de quem exporta, registrada | Integração |
| Consentimento por canal e finalidade com origem e evidência; opt-out vai para a lista de supressão | Banco; integração |
| Direitos do titular: exportar tudo e anonimizar, com 2FA e auditoria | Integração |
| Painel inicial: negócios em aberto, ganhos, taxa de ganho, perdas por motivo, leads por origem, agenda do dia; números conferidos contra consulta direta e no alcance de quem vê | Integração; ponta a ponta |
| Imagens para amd64 e arm64 (a VPS é ARM), com o teste da stack nas duas | CI |

## Testes executados

Lote 2, ramo `claude/lote2-canais`, ambiente de desenvolvimento (o CI repete tudo, nas duas arquiteturas): banco 367 verificações; API 185 de 185; ponta a ponta 24 de 24, com axe em cada tela nova.

Lote 1, ramo `claude/lote1-plataforma`: banco 352 verificações; API 160 de 160; ponta a ponta 22 de 22.

Fase 2, ramo `claude/fase2-crm`, 13 de outubro de 2026, no GitHub Actions (os mesmos conjuntos também rodam no ambiente de desenvolvimento).

| Conjunto | Onde | Resultado |
| --- | --- | --- |
| Banco | PostgreSQL 16 e 18 | 330 verificações aprovadas em cada |
| API (domínio e integração) | Node 24, PostgreSQL 18 | 137 de 137 |
| Ponta a ponta | Chromium, API e interface compiladas | 19 de 19, com axe em cada tela |
| Stack | Docker Swarm com Traefik 3.5 configurado como o da VPS, em amd64 e em arm64 | Todas as conferências aprovadas nas duas, incluindo arquivo gravado no volume e baixado pelo endereço assinado |
| Dependências | `pnpm audit --prod` | Nenhuma vulnerabilidade conhecida |

## Pendências

- **Limite de requisições geral** por IP e por usuário: entra com o Redis, na Fase 3. O login já tem bloqueio.
- **Certificado dos domínios próprios**: decidir entre Cloudflare for SaaS e a lista no Traefik (DEPLOYMENT.md).
- **Greenn**: teste com uma compra real.
- **WhatsApp e e-mail com servidores reais**: conectar um número de teste na Evolution da VPS e cadastrar uma caixa da Hostinger.
- **Leitura das respostas de e-mail (IMAP)**: Fase 5. Hoje as respostas chegam na caixa de sempre.
- **Automações e n8n com servidores reais**: criar uma chave, ligar um fluxo do n8n à entrada e uma automação ao webhook do n8n.
- **Visões salvas**: a API existe; falta a tela para salvar e escolher filtros.
- **Lembretes só dentro do CRM.** Lembrete por e-mail ou WhatsApp entra com os canais (Fases 4 e 5).
- **Metas comerciais**: Fase 7, junto com os dashboards avançados.
- **Lint** no CI.

## Bugs conhecidos

Nenhum aberto. Corrigidos em 13 out 2026 (acesso):

- Administrador geral sem empresa ativa ficava preso em "Escolha a empresa"; agora vai para a Plataforma. A plataforma recusa excluir a empresa em uso e a última empresa.
- Conta que ficou sem empresa (empresa excluída) não conseguia entrar nem aceitar um convite novo. Agora entra sem empresa (só alcança a própria conta e os convites), e o convite de quem já tem conta pede a senha na própria página e já entra na empresa.

## Dependências externas

| Item | De quem |
| --- | --- |
| Registro DNS `crm` (tipo A) para o IP da VPS, no Cloudflare | Responsável pelo produto |
| Revisão da matriz de permissões | Responsável pelo produto |
| Caixa de e-mail na Hostinger para os e-mails do sistema | Responsável pelo produto (endereço e senha só na instalação) |
| Endereço e chave da Evolution API (variáveis da stack) e um número de teste | Responsável pelo produto, lote 2 |
| Aplicativo na Meta e verificação da empresa | Fase 6 |

## Mudanças de infraestrutura

13 de outubro de 2026, com aprovação do responsável, na VPS `Wtatechor3`:

- Registro DNS `crm.wtatech.com.br` (Cloudflare).
- Segredos `crmwta_db_password`, `crmwta_api_db_password`, `crmwta_master_keys`, `crmwta_smtp_pass`, `crmwta_bootstrap_password`.
- Stack `crmwta` (serviços `db`, `migrate`, `api`, `web`, `backup`; volumes `crmwta_db`, `crmwta_backup`, `crmwta_arquivos`), ligada à rede existente `Wtatechor3Net` só pelos serviços `api` e `web`.
- Nenhum serviço, rede, volume ou configuração existente foi alterado.

## Riscos

- **Verificação em duas etapas desligada nas áreas administrativas** durante os testes (`EXIGIR_2FA=false`). Religar antes de receber clientes.

- **Repositório público.** Recomendação: torná-lo privado. Nenhum segredo foi gravado nele.
- **Cópias do banco e arquivos só na VPS** até haver destino externo.
- **VPS sem swap** e com muitos serviços em imagens `latest`, que podem mudar sozinhas numa reinicialização. Não é do CRM, mas afeta a máquina toda.

## Próximas ações

1. Colar a stack nova (backup ligado à API) no editor web do Portainer e atualizar com "Re-pull image and redeploy"; conferir a aba Backups e baixar uma cópia.
2. Conectar um número de teste e cadastrar uma caixa de e-mail; conferir receber, responder e enviar arquivo.
3. Cadastrar o endereço do webhook na Greenn e ligar os produtos aos planos.
4. Cópias dentro de cada empresa: prontas (Configurações › Cópias de segurança).
5. Planilha modelo de importação: pronta (contatos e organizações, com exemplo ilustrado na tela).

## Aprovações pendentes

- ADR 021: consultas em SQL, sem ORM.
- Usar o MinIO da VPS para os arquivos, ou manter o volume da stack (ADR 023).
- Matriz de permissões.
- Tornar o repositório privado.
