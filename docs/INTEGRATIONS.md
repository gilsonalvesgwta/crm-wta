# Integrações

Nenhuma integração foi implementada nem testada contra contas reais. Este arquivo separa o que a documentação oficial confirmava em 11 de outubro de 2026 do que só a instalação e as contas reais vão dizer.

Cada integração terá um de três estados neste arquivo: **planejada**, **implementada, aguardando teste real** ou **validada com conta real em (data)**.

| Integração | Mecanismo | Fase | Estado |
| --- | --- | --- | --- |
| WhatsApp pela Evolution API | Webhook da instância para o CRM; API REST da Evolution para envio | Lote 2 | Implementada, aguardando teste real |
| WhatsApp oficial (Cloud API) | Webhooks e Graph API da Meta | 6 | Planejada |
| Coexistência | Embedded Signup v4 e sincronização de histórico | 6 | Planejada, condicionada à elegibilidade |
| Instagram Direct | Login do Instagram, webhooks, `graph.instagram.com` | 6 | Planejada |
| E-mail por SMTP (envio) | SMTP da caixa da empresa | Lote 2 | Implementada, aguardando teste real |
| E-mail por IMAP (leitura das respostas) | Sincronização por UID | 5 | Planejada |
| Gmail e Microsoft 365 | OAuth, Gmail API, Microsoft Graph | 5 | Planejada |
| n8n | Chave de API na entrada (`/api/v1/inbound`); webhook das automações na saída | Lote 3 | Implementada, aguardando teste real |
| Formulários externos (captação de leads) | Endereço exclusivo por formulário (`/api/v1/public/formularios/{id}.{assinatura}`), sem chave e sem n8n | 03/12/2026 | Implementada, aguardando teste real |
| Greenn (cobrança das empresas clientes) | Webhook da Greenn para o CRM | Lote 1 | Implementada, aguardando teste real |

## Evolution API

Conferido na documentação ([repositório](https://github.com/EvolutionAPI/evolution-api), [webhooks da v2](https://doc.evolution-api.com/v2/en/configuration/webhooks)):

- Dois tipos de conexão: Baileys, baseada no WhatsApp Web, e a Cloud API oficial.
- Última versão estável publicada: 2.3.7. A 2.4.0 estava em versão candidata.
- Webhook por instância, com `enabled`, `url`, `webhook_by_events` e `events`; consulta em `GET /webhook/find/{instância}`.
- Vinte eventos, entre eles `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, `MESSAGES_DELETE`, `SEND_MESSAGE`, `CONNECTION_UPDATE` e `QRCODE_UPDATED`.
- A página não descreve retentativas nem proteção contra entrega duplicada. O CRM assume que os dois casos acontecem.

Estratégia:

1. Diagnóstico só de leitura: versão, instâncias e webhook atual de cada uma. Nada é alterado.
2. Cada conta conectada corresponde a uma instância e pertence a uma empresa. A chave fica cifrada.
3. Para o CRM, uma instância nova. **Webhook de instância existente não é alterado sem aprovação**, porque pode estar alimentando fluxos do n8n.
4. Mensagens deduplicadas pelo identificador do WhatsApp mais a instância.
5. Envio pela fila da instância, com intervalo mínimo e teto diário configuráveis.
6. Mídia copiada para o armazenamento do CRM assim que chega.

**Implementado (lote 2):**

- Configurações › Canais › Conectar número: o CRM cria a instância `crmwta-<empresa>-<código>` (`POST /instance/create`, integração `WHATSAPP-BAILEYS`, webhook com `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, `SEND_MESSAGE`, `CONNECTION_UPDATE` e mídia em base64) e mostra o QR code (`GET /instance/connect`), renovado a cada 30 s. A tela confere o estado a cada 4 s (`connectionState`, `fetchInstances` para o número).
- Mídia recebida: o arquivo vem em base64 no aviso. Áudio de voz chega como `audio/ogg; codecs=opus` e é guardado como `audio/ogg` (toca no navegador). Se o aviso vier sem o arquivo, o CRM busca em seguida com `POST /chat/getBase64FromMediaMessage/{instância}`; mensagens antigas sem arquivo mostram "Ouvir áudio" / "Ver imagem", que faz a mesma busca na hora.
- Recebimento: mensagem de número desconhecido cria o contato (nome do perfil do WhatsApp, origem "whatsapp"); número sem o nono dígito encontra o contato cadastrado com ele. Grupos, status, canais e reações ficam fora. Mídia é guardada no armazenamento do CRM.
- Envio: texto (`sendText`) e arquivo (`sendMedia`), com estado enviado, entregue e lido pelos avisos `MESSAGES_UPDATE`. Mensagem mandada pelo celular também entra no histórico.
- Desconectar (`logout`), remover (`delete`) e refazer o webhook (`webhook/set`) só nas instâncias do CRM.
- Variáveis da stack: `EVOLUTION_URL` e `EVOLUTION_CHAVE`; opcional `ENDERECO_DO_CRM_PARA_EVOLUTION`, se a Evolution não alcançar o endereço público do CRM.

Testado contra uma Evolution falsa que segue a documentação (`apps/api/test/fakes.ts`). **Falta o teste com a Evolution da VPS:** conectar um número de teste, receber, responder, mandar arquivo.

Limitações declaradas no produto: em modo Baileys o canal não é oficial e há risco de bloqueio do número; grupos ficam fora do escopo inicial; confirmação de leitura depende da privacidade do contato.

A confirmar na instalação: versão, tipo de conexão de cada instância, forma de autenticação, se o webhook aceita cabeçalho próprio, e o formato real dos corpos.

## WhatsApp oficial e coexistência

Conferido na documentação da Meta ([coexistência](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users), [preços](https://developers.facebook.com/docs/whatsapp/pricing)):

- A coexistência usa o mesmo número no aplicativo WhatsApp Business e na Cloud API. Quem integra precisa ser Solution Partner ou Tech Provider e usar o Embedded Signup.
- O Embedded Signup v2 seria descontinuado em 15 de outubro de 2026; o conector nasce na v4.
- O aplicativo do cliente precisa da versão 2.24.17 ou superior.
- Sincronizam contatos e seis meses de conversas individuais; mídia, só dos últimos 14 dias. Há 24 horas para sincronizar depois da entrada.
- Grupos não sincronizam. Listas de transmissão, mensagens temporárias e de visualização única ficam desativadas.
- Vazão fixa de 20 mensagens por segundo.
- O número é desconectado se o celular principal ficar cerca de 14 dias inativo.
- Cobrança por mensagem desde 1º de julho de 2025. Dentro da janela de 24 horas, mensagens de serviço e modelos de utilidade são gratuitos. Fora dela, só modelo aprovado.

Estratégia: conector `whatsapp_cloud` próprio, sem passar pela Evolution. Janela calculada por conversa, modelos sincronizados com o estado de aprovação, opt-out registrado. A decidir na Fase 6: a WTA se torna Tech Provider ou usa um parceiro.

### Como está implementado (bloco 4, 14 out 2026)

Cada empresa liga o próprio app da Meta (sem Embedded Signup, que fica para quando a WTA for Tech Provider):

1. Em developers.facebook.com, um app do tipo Empresa com o produto **WhatsApp**, o número já registrado na Cloud API.
2. No Gerenciador de Negócios, um **usuário do sistema** com token permanente e as permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
3. Em Configurações › Canais › **Adicionar número oficial**: ID do número de telefone, ID da conta do WhatsApp Business (WABA), token e chave secreta do app (Configurações do app › Básico). O CRM confere o número na Meta.
4. Em "Configurar os avisos na Meta", copiar a URL de retorno e o token de verificação para o Webhook do app e assinar `messages` e `message_template_status_update`.

Comportamento:
- Avisos conferidos pela assinatura `X-Hub-Signature-256` com a chave secreta do app; endereço próprio por conta (derivado da chave mestra, sempre o mesmo).
- Texto e arquivos livres só até 24 h depois da última mensagem do cliente naquele número; fora disso, a API responde 409 `outside-window` e a tela abre os modelos.
- Modelos (Configurações › Canais › Modelos): criar com título, texto com `{{1}}`…, exemplos, rodapé e até 3 botões de resposta rápida; a aprovação chega pelo aviso ou por "Sincronizar com a Meta"; excluir apaga na Meta.
- Campanhas por número oficial saem só com modelo aprovado; cada variável aceita `{{primeiro_nome}}` e as demais.
- Mídia recebida é baixada da Meta (só de domínios da Meta) e guardada nos arquivos do contato.
- Token e chave ficam cifrados e não voltam para a tela.

Variáveis da instalação (opcionais, só para testes): `META_GRAPH_URL`, `META_INSTAGRAM_URL`, `META_GRAPH_VERSION` (padrão `v25.0`).

Passo a passo para o cliente (16 out 2026): em Configurações › Canais, o botão **Passo a passo** abre o guia num painel ao lado da tela (e ao lado do formulário de cadastro); também há a página `/configuracoes/canais/guia?canal=whatsapp|instagram`, para abrir em outra aba ou imprimir. Conferido com a documentação da Meta em outubro de 2026 (`apps/web/src/components/crm/meta-guide.tsx`, com a data em `GUIDE_UPDATED`). Ao salvar a conta, o CRM também liga o app à WABA (`subscribed_apps`) e, com o PIN de 6 dígitos, registra o número (`/register`, até 10 tentativas em 72 h).

Validado só contra um servidor falso da Graph API (`apps/api/test/fakes.ts`). **Falta o teste real** com um número da empresa.

## Instagram Direct

Conferido na documentação da Meta ([mensagens](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api), [visão geral](https://developers.facebook.com/docs/instagram-platform/overview)):

- A API com login do Instagram atende contas profissionais sem exigir Página do Facebook.
- Permissões: `instagram_business_basic` e `instagram_business_manage_messages`.
- Acesso padrão cobre contas que a WTA possui ou administra. Contas de clientes exigem acesso avançado, com revisão do aplicativo e verificação da empresa.
- A conversa só começa quando o usuário escreve. Resposta em 24 horas, ou 7 dias com a marcação de agente humano.
- Texto até 1.000 bytes; imagem até 8 MB; áudio, vídeo e PDF até 25 MB.
- Sem grupos e sem as pastas da caixa do Instagram.

Sem raspagem e sem automação fora da API.

### Como está implementado (bloco 4, 14 out 2026)

Em Configurações › Canais › **Adicionar Instagram**: ID da conta profissional, tipo de acesso (API com login do Instagram, padrão, ou pela Página do Facebook), token e chave secreta do app. Os avisos usam o mesmo esquema do WhatsApp oficial (endereço próprio, assinatura conferida), assinando `messages`.

- A pessoa que escreve vira contato (nome e @ buscados no perfil), com o IGSID guardado em `contact_handles`; a conversa aparece em Conversas › Instagram.
- Resposta em texto até 24 h depois da última mensagem (a marcação de agente humano de 7 dias não está implementada). Desde 9 nov 2026, também imagem, vídeo, PDF e áudio gravado no CRM (anexo por link assinado de 1 hora; áudio convertido para M4A).
- Mídia recebida: imagem, vídeo, áudio, arquivo, reels e publicação compartilhados. O endereço fica em `messages.media_url` para buscar o arquivo de novo se o download na hora falhar.
- Sem campanhas pelo Instagram (a Meta não permite mensagens em massa).

Ao salvar, o CRM ativa os avisos da conta (`/me/subscribed_apps?subscribed_fields=messages`). O token de longa duração (60 dias) é renovado pelo despachante a cada 7 dias (`app.meta_token_refresh_due`). A assinatura dos avisos é conferida com a chave do app e, se informada, com a chave do app do Instagram.

Validado só contra o servidor falso. **Falta o teste real**, que depende de acesso avançado da Meta para contas de clientes.

### Fluxos automáticos do Instagram (9 nov 2026)

Menu **Instagram** (Fluxos, Resultados, Mídias, Contatos, Diagnóstico), no estilo do Manychat. Conferido na documentação da Meta ([webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks), [respostas privadas](https://developers.facebook.com/docs/instagram-platform/private-replies), [comentários](https://developers.facebook.com/docs/instagram-platform/comment-moderation)):

- Avisos usados: `messages` (direct, resposta e menção em story, respostas rápidas), `messaging_postbacks` (clique em botão), `message_reactions`, `comments`, `live_comments`, `mentions`. O CRM assina todos ao salvar a conta e pelo Diagnóstico; no app da Meta, os campos precisam estar assinados no webhook.
- Permissão nova: `instagram_business_manage_comments` (responder comentários e a resposta privada).
- Comentário: resposta pública (`POST /{comment-id}/replies`) e **uma** resposta privada (`recipient: {comment_id}`). A conversa continua quando a pessoa toca no botão (postback) ou responde; antes disso, mensagens comuns falham com o motivo no resultado.
- Botões: modelo de botões (postback e link); se a Meta recusar, respostas rápidas; por fim, texto com os links.
- Mídia: o arquivo da biblioteca vai por link assinado de 1 hora, que a Meta busca.
- Tudo o que o fluxo manda aparece em Conversas, marcado com o fluxo. Execuções, eventos e avisos ficam em `ig_flow_runs`, `ig_flow_events` e `ig_webhook_log`.

Validado só contra o servidor falso. **Falta o teste real** com o app publicado e os campos assinados.

### Áudio gravado no CRM (9 nov 2026)

Botão **Gravar áudio** nas conversas de WhatsApp e Instagram. O navegador grava (WebM/Opus ou MP4) e a API converte com o ffmpeg da imagem: Ogg/Opus para o WhatsApp (Evolution: `sendWhatsAppAudio`, como mensagem de voz; oficial: mídia `audio/ogg`) e M4A/AAC para o Instagram. Imagem abre ampliada, vídeo e áudio tocam no player e PDF abre no leitor do navegador, sem baixar.

### Modelos do WhatsApp oficial com mídia (9 nov 2026)

Cabeçalho de imagem (JPG/PNG), vídeo (MP4) ou documento (PDF) escolhido na biblioteca de mídia, rodapé de 60 caracteres e botões de resposta rápida, link (até 2) e telefone (1), com prévia no celular. A Meta pede um arquivo de exemplo: o CRM descobre o app do token (`GET /app`), abre o envio retomável (`POST /{app}/uploads`), manda o arquivo e cria o modelo com o `header_handle`. No envio (conversa ou campanha), o cabeçalho leva o link assinado do arquivo (3 dias); modelos trazidos da Meta usam o exemplo guardado lá. Validado só contra o servidor falso.

## E-mail

Conferido:

- No Gmail, `gmail.readonly`, `gmail.modify` e `gmail.compose` são escopos restritos. Aplicativo público que guarda esses dados em servidor passa por verificação e avaliação de segurança ([Google](https://developers.google.com/workspace/gmail/api/auth/scopes)).
- No Exchange Online, a autenticação básica foi removida de IMAP e POP, e a de SMTP está em retirada ([Microsoft](https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/deprecation-of-basic-authentication-exchange-online)).

| Conector | Atende | Limite |
| --- | --- | --- |
| IMAP/SMTP | Provedores com senha de aplicativo | Sem confirmação de entrega; não serve ao Microsoft 365 |
| Gmail API | Google Workspace e Gmail | Aplicativo interno atende só o Workspace da WTA; clientes exigem a verificação do Google |
| Microsoft Graph | Microsoft 365 | Consentimento do administrador de cada cliente |

O primeiro a ser construído é o IMAP/SMTP.

**Implementado (lote 2), envio por SMTP:** cada empresa cadastra caixas em Configurações › Canais (atalhos para Hostinger, Gmail com senha de app e Microsoft 365). Ao salvar, o CRM confere a conexão e manda um e-mail de teste para quem cadastrou. O envio sai do histórico do contato ou das Conversas, com assunto, texto e anexo; o Message-ID fica guardado. As respostas continuam chegando na caixa de sempre; a leitura delas (IMAP) fica para a Fase 5. Testado contra um SMTP falso; **falta o teste com uma caixa real** (na Hostinger, a porta 587 costuma passar onde a 465 é bloqueada).

## n8n

Conferido ([nó Webhook](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/)): o nó aceita autenticação básica, por cabeçalho ou JWT; o corpo vai até 16 MB por padrão; os endereços de teste e de produção são diferentes.

O contrato dos eventos e da API de entrada está em [`API.md`](API.md). O n8n não acessa o banco do CRM.

**Implementado (lote 3):**

- **Do n8n para o CRM:** chave de API (Configurações › API e n8n, mostrada uma vez, revogável) e `POST /api/v1/inbound` com `Authorization: Bearer <chave>`. Acha ou cria o contato pelo e-mail ou telefone, cria organização e etiquetas pelo nome, e põe o negócio no funil e na etapa pedidos (pelo nome ou identificador), ou cria um lead. A chave também abre o resto da API, com as permissões de quem a criou. Exige o recurso "API" no plano.
- **Do CRM para o n8n:** ação "Avisar o n8n (webhook)" nas automações: `POST` em JSON com o evento, a automação, o contato e o negócio. Endereço interno da VPS é recusado; resposta diferente de 2xx conta como falha da execução.

Testado com um servidor local no lugar do n8n. **Falta o teste com o n8n da VPS.**

## Formulários externos

Configurações › Formulários (permissão `integrations:admin`). Cada formulário tem um endereço exclusivo assinado pela aplicação (identificador + versão; "Novo endereço" invalida o anterior), que vai no webhook da ferramenta (Elementor, WordPress, Typeform, Tally, Jotform) ou no `action` de um formulário HTML. Não usa chave de API nem n8n e não depende do recurso "API" do plano.

- Aceita JSON e `application/x-www-form-urlencoded`. Lê os formatos simples (nome do campo = pergunta), Elementor (dados avançados), Typeform (`form_response`), Tally (`data.fields`) e WTA Forms (`answers_list`, com classificação, pontuação, qualificado, reunião e situação na nota).
- **Resposta enviada aos poucos** (WTA Forms: `lead.created`, `lead.updated` a cada pergunta, `lead.qualified`, `response.completed`…): os avisos com o mesmo identificador da resposta (`response_id`, `submission_id`, `form_response.token`…) atualizam o mesmo contato, negócio e nota (`lead_form_responses`, migração 0042). O primeiro cria; os seguintes acrescentam e-mail/telefone novos e etiquetas e reescrevem a nota com tudo o que foi respondido até ali. Aviso atrasado com menos campos não volta a nota para trás; avisos simultâneos da mesma resposta são processados um de cada vez. "Recebidos" conta respostas, não avisos.
- Reconhece nome, sobrenome, e-mail, telefone/WhatsApp e UTMs (`utm_*`, página); campos técnicos (form_id, recaptcha, fbclid…) ficam de fora; o resto vai para a nota com o nome da pergunta.
- Contato pelo e-mail ou telefone (reaproveitado e completado), negócio no funil/etapa, responsável e etiquetas escolhidos; contato com negócio em andamento no funil recebe só a nota (opção). Sem funil: só o contato.
- Formulário HTML enviado pelo navegador recebe a página de obrigado (ou vai para a página escolhida, 303). CORS liberado para o endereço.
- Proteções: campo isca (`_gotcha`, `honeypot`…) descarta robôs sem avisar; até 10 envios por minuto por IP (ou 30 por resposta, quando o envio traz o identificador da resposta) e 300 por formulário; corpo até 64 KB (formulário) ou 1 MB (JSON); formulário pausado responde 410.
- A tela mostra os campos do último envio e como cada um foi usado, e o último erro.

## Greenn

Cobrança das empresas que compram o CRM. Mesma regra da plataforma Português com João Paulo, que já está em produção com a Greenn.

**Endereço:** `https://crm.wtatech.com.br/api/v1/webhooks/greenn/<SEGREDO_DA_GREENN>`. O segredo é a variável `SEGREDO_DA_GREENN` da stack (16 a 200 letras, números, hífen ou sublinhado). Fora desse formato o webhook fica desligado, e a aba Greenn da Plataforma avisa. A aba mostra o endereço completo para copiar.

**O que cada aviso faz:**

| Aviso | Efeito |
| --- | --- |
| Venda avulsa paga | Ativa ou renova: soma os dias da oferta (ou do plano) à vigência em dia |
| Assinatura (`contract`) paga ou em teste | Ativa até `contract.current_period_end` |
| Assinatura não paga ou cancelada | Vale até o fim do período já pago; depois o despachante suspende |
| Venda reembolsada ou contestada | Encerra e suspende na hora |
| Aguardando pagamento, recusada, carrinho abandonado, lead | Só registrado |

- O produto é ligado ao plano pelo código da Greenn (aba Planos). Produto sem plano fica registrado como "Produto sem plano" e não muda nada.
- A empresa é achada pelo contrato da Greenn ou pelo e-mail do comprador. Compra paga de quem ainda não tem empresa cria a empresa (nome do comprador), coloca no plano e manda o convite de administrador para o e-mail do comprador.
- Aviso repetido é aplicado uma vez só (impressão digital do aviso). Segredo errado responde 404.
- Todos os avisos aparecem na aba Greenn, com o resultado.

**Teste real pendente:** uma compra de teste com o produto ligado a um plano, conferindo a empresa criada, o convite e a vigência.

## Greenn (vendas das empresas clientes)

Diferente da cobrança acima: cada empresa recebe os avisos das vendas dos próprios produtos. Endereço em Configurações › API e n8n › Greenn (suas vendas): `APP_URL/api/v1/public/greenn/<id>.<assinatura>`. O aviso é lido pelo mesmo leitor (`readGreennEvent`); valor em `sale.total`/`amount`, forma em `sale.method`, telefone em `client.cellphone`. Situações: venda `paid`, `waiting_payment`, `refused`, `refunded`/`chargedback`; contrato `paid`/`trialing` e `unpaid`/`canceled`/`ended`; `lead` = carrinho abandonado. **Teste real pendente** com uma compra de teste da empresa.

## Operadoras de voz (campanhas de ligação)

Campanha "Ligação (torpedo de voz)": o CRM pede a ligação à operadora escolhida, a operadora busca o áudio num endereço público assinado e avisa o resultado num endereço assinado por operadora. Cadastro em Configurações › Canais › Ligações (só administrador). Nada fica validado sem uma ligação de teste atendida com a conta da empresa.

| Operadora | Como liga | Tecla | Resultado | SMS |
|---|---|---|---|---|
| Twilio | `POST /2010-04-01/Accounts/{sid}/Calls.json` (Url = `…/atender`, StatusCallback = `…/status`) | TwiML `<Gather>` → `…/tecla` | `CallStatus`, `CallDuration`, `AnsweredBy` | `Messages.json` |
| Telnyx | `POST /v2/texml/calls/{aplicativo TeXML}` (mesma resposta TwiML) | `<Gather>` | igual à Twilio | `POST /v2/messages` |
| Plivo | `POST /v1/Account/{id}/Call/` (answer_url, hangup_url) | `<GetInput>` | `CallStatus`, `Duration` | `/Message/` |
| Zenvia Voz (TotalVoice) | `POST {api2.totalvoice.com.br}/audio` (`url_audio`, `resposta_usuario`) | gravada pela Zenvia | o despachante consulta `GET /audio/{id}` | `POST /sms` |
| Infobip | `POST {conta}/tts/3/advanced` (`audioFileUrl`, `notifyUrl`) | `dtmfTimeout` | aviso em `…/infobip` | `/sms/2/text/advanced` |
| Central própria (Asterisk) | ARI `POST /ari/channels` → contexto `crm-voz` (roteiro na tela) | `Read()` + `CURL` em `…/sip?evento=tecla` | `…/sip?evento=fim&status=ANSWER&duracao=` | — |
| Velip | `POST {vox.velip.com.br}/api/v2/MakeTTSCall.php` (`content` ou `text`+`voice`, `type` 0/6/2/3, `ctid`, `rurl`, `repeat`, `bkddd`) | confirmação `type=6` (`dtmfini`) ou transferência `dtmfconf` | `rurl` com `cd_status`, `dur`, `resp_1`, `cdr_url`; consulta `GetCallStatus` | `MakeSMS` (160) |
| Outra operadora (API) | `POST` no endereço informado com `to`, `audioUrl`, `callbackUrl`… | — | `POST callbackUrl { status, digits, duration }` | endereço opcional |

- Endereços: `APP_URL/api/v1/public/voz/<id da operadora>.<assinatura>/<destinatário>/<evento>`; áudio em `/api/v1/public/voz/audio/<assinado>.mp3|.wav` (vale 2 dias). Sem login; endereço adulterado devolve 404.
- Endereços informados pela empresa (ARI, API própria, Infobip) só podem ser públicos, salvo `CHANNEL_ALLOW_PRIVATE_HOSTS=true` (central na mesma rede).
- Instalar um Asterisk na VPS é contêiner novo com portas SIP/RTP abertas: só com autorização explícita (mudança, motivo, impacto, backup e retorno).
- Brasil/Anatel: ligações de oferta seguem o "Não Me Perturbe"; use a tecla de descadastro e o horário comercial.

## Credenciais necessárias

| Fase | O que |
| --- | --- |
| 3 | Endereço do n8n e um fluxo de teste |
| 4 | Endereço e chave da Evolution; uma instância com número de teste |
| 5 | Caixa de e-mail de teste: servidor, porta, usuário e senha de aplicativo |
| 6 | Conta Meta for Developers, aplicativo, verificação da empresa, conta profissional do Instagram |
| 7 | Acesso aos formulários do WordPress e do Typebot |
| 8 | DNS, destino do backup, janela de implantação |

Chaves e senhas entram como segredos no GitHub ou no Portainer. Nunca em arquivo do repositório nem em conversa.
