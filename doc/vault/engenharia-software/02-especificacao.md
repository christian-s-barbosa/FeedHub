---
fase: 2
titulo: Especificação
data: 2026-09-03
status: validado
milestone: Fase 2 — Especificação (#2)
---

# Fase 2 — Especificação

> **Status:** rascunho | validado
> **Fase:** 2 de 8

## Kanban

| Card | Título                                     | Status |
| ---- | ------------------------------------------ | ------ |
| #9   | Fase 2: Definir critérios de aceite dos RF | Done   |
| #10  | Fase 2: Definir medida dos RNF             | Done   |
| #11  | Fase 2: Validar doc de especificação       | Done   |
| #8   | Fase 2 — Especificação (épico)             | Done   |

> Prazo dos cards: 2026-09-02. As referências de card preenchem quando o card atinge `Done`.

## Objetivo

Transformar cada RF em **critérios de aceite mensuráveis** (formato Dado/Quando/Então) e cada RNF em uma **medida verificável**.

## O que já está definido

### RF-01 — Agregar notícias via RSS de fontes curadas

> **Propósito:** o FeedHub puxa as notícias das fontes RSS que você cura, para preencher a seção de notícias de cada tema.

Critérios de aceite (fonte já cadastrada; o foco é a **agregação** de artigos):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-01 | Dada uma fonte RSS **válida** cadastrada, **quando** o sistema agrega as fontes, **então** salva cada artigo com **título, link, data de publicação, autor e conteúdo**. |
| AC-02 | Dada uma fonte cadastrada, **quando** ela está fora do ar ou retorna erro, **então** o sistema **sinaliza a falha** e **continua processando as demais fontes**.         |

> Modelo: 1 caminho feliz + 1 caso de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-02 — Buscar discussões do Reddit relacionadas aos temas

> **Propósito:** traz as discussões dos subreddits que você associa aos temas, com filtro por upvotes/recentes, para a seção de discussões.

Critérios de aceite (a fonte é um **subreddit** associado ao tema; o foco é a **busca e extração** de posts, com **filtro por upvotes (top) e recentes**):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dado um tema com comunidades do Reddit associadas, **quando** busca pelas discussões mais recentes, **então** salva cada uma delas **vinculada ao tema**, com **título, link, data de publicação, autor e conteúdo**. |
| AC-02 | Dado um tema com comunidades associadas, **quando** a API do Reddit está fora do ar, **então** o sistema **sinaliza a falha** e registra o erro.                                                                         |
| AC-03 | Dado um tema com comunidades associadas, **quando** a API do Reddit **bloqueia o acesso temporariamente** (rate limit), **então** o sistema sinaliza a falha, espera e **tenta novamente** (retry).                 |

> Modelo: 1 caminho feliz + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-03 — Listar postagens iniciais de perfis seguidos no Bluesky (sem respostas)

> **Propósito:** lista as postagens iniciais dos perfis que você acompanha (sem as respostas do fio), para a seção de posts.

Critérios de aceite (perfis já cadastrados; o foco é a **busca e extração** das postagens iniciais no Bluesky):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dada uma lista de perfis seguidos, **quando** o sistema busca as postagens, **então** salva **a postagem inicial** de cada perfil (**sem as respostas** ao fio), com **link, data de publicação, autor e conteúdo**. |
| AC-02 | Dado uma lista de perfis, **quando** a API do Bluesky está fora do ar, **então** o sistema **sinaliza a falha** e registra o erro.                                                     |
| AC-03 | Dado uma lista de perfis, **quando** a API do Bluesky **bloqueia o acesso temporariamente** (rate limit), **então** o sistema sinaliza a falha, espera e **tenta novamente** (retry).  |

> Modelo: 1 caminho feliz + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).


### RF-04 — Organizar por temas; cada tema exibe as 3 seções filtradas (notícias / discussões / posts)

> **Propósito:** organiza tudo por tema: a página do tema mostra as 3 seções separadas, cada uma só com o seu tipo de conteúdo.

Critérios de aceite (o foco é a **organização e exibição** das seções):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                                                                              |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dado um tema existente, **quando** o usuário acessa a página do tema, **então** as **3 seções são exibidas separadas**, cada uma **apenas com o seu tipo de conteúdo filtrado pelo tema** (notícias RSS / discussões Reddit / posts Bluesky). |
| AC-02 | Dado que o tema **não existe**, **quando** o usuário tenta acessá-lo, **então** o sistema **sinaliza que não há esse tema** (não encontrado).                                                                                                 |
| AC-03 | Dado um tema com uma seção **sem conteúdo**, **quando** o usuário acessa essa seção, **então** ela é exibida com **estado vazio** (sem erro).                                                                                                 |

> Modelo: 1 caminho feliz + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-05 — Cadastrar tema e fonte individualmente, pela interface

> **Propósito:** você cadastra e edita temas e fontes (RSS/site, subreddit ou perfil) pela interface, associando cada fonte a um ou mais temas.

Critérios de aceite (o foco é no **cadastro** de tema e fonte):

| ID    | Critério (Dado / Quando / Então)                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dado que o usuário acessa a interface de criação de tema, **quando** preenche o formulário corretamente, **então** o sistema cria o tema.                     |
| AC-02 | Dado que o usuário acessa a interface de criação de fonte, **quando** preenche o formulário corretamente, **então** o sistema cria a fonte e a **associa ao tema**.  |
| AC-03 | Dado que o usuário cadastra uma fonte, **quando** o link não é um feed válido (ou a fonte já existe), **então** o sistema **não cadastra** e mostra o erro. |
| AC-04 | Dado que o usuário cria um tema, **quando** o nome está vazio ou já existe, **então** o sistema **não cria** e mostra o erro. |

> Modelo: 2 caminho feliz + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-06 — Cadastrar temas/fontes em massa via CSV

> **Propósito:** permite importar vários temas/fontes de uma vez por CSV, para não fazer um a um.

Critérios de aceite (o foco é no **cadastrar** do temas/fontes):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-01 | Dado que o dono envia um CSV com temas/fontes, **quando** todas as linhas estão com os tipos de dados corretos, **então** o sistema registra todos os temas/fontes e retorna um relatório de sucesso.                      |
| AC-02 | Dado que o dono do site enviou um csv com os temas/fontes, **quando** algumas linhas têm links inválidos, **então** o sistema registra as linhas válidas e retorna um relatório com os **sucessos e erros**. |
| AC-03 | Dado que o dono do site enviou um csv com os temas/fontes, **quando** o CSV está sem o cabeçalho, **então** o sistema rejeita a importação e notifica o usuário do erro.                                                                                         |



> Modelo: 1 caminho feliz + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-07 — Login do dono (acesso + edição de temas/fontes)

> **Propósito:** protege o app — só você (dono) entra e edita; quem não está autenticado não acessa as áreas protegidas.

Critérios de aceite (o foco é no **login** do usuário):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                                                      |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dado que o usuário é **dono**, **quando** ele digita as credenciais de administrador de forma correta, **então** o site o **autentica**, redireciona para a home **e habilita o acesso de edição** de temas e fontes. |
| AC-02 | Dado que o usuário **não está autenticado**, **quando** acessa uma rota protegida (página de edição), **então** o sistema **bloqueia o acesso** e/ou redireciona para o login.                                        |
| AC-03 | Dado que a aplicação está em **modo demo (`DEMO_MODE=true`)** ou o usuário não está autenticado, **quando** tenta editar temas/fontes ou acessar o painel operacional (`RF-13`), **então** o sistema **nega a chamada (403/redireciona)** e **registra a tentativa**. |



> Modelo: 1 caminho feliz + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-08 — Modo demo público read-only em instância isolada (`DEMO_MODE=true`)

> **Propósito:** permite demonstrar o FeedHub no portfólio a partir da mesma imagem Docker rodando com `DEMO_MODE=true` em uma instância isolada (AWS EC2), com banco próprio de demonstração, somente leitura e sem risco ao homelab.

Critérios de aceite (o foco é no **comportamento e travas** do `DEMO_MODE=true`):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dado o sistema rodando com `DEMO_MODE=true`, **quando** um visitante acessa o site sem login, **então** visualiza os temas e conteúdos do **banco de demonstração** em modo somente leitura.                        |
| AC-02 | Dado o sistema rodando com `DEMO_MODE=true`, **quando** um visitante tenta acionar qualquer rota de **escrita** (criar/editar/excluir tema ou fonte) ou login administrativo, **então** o sistema **bloqueia a ação (403)** e registra a tentativa. |
| AC-03 | Dado o sistema rodando com `DEMO_MODE=true`, **quando** um visitante tenta acessar o **painel do worker (`RF-13`)**, **então** o sistema **nega o acesso (403/404)**.                                                |
| AC-04 | Dado o sistema rodando com `DEMO_MODE=true` em um artigo de demonstração, **quando** o áudio TTS **não está pré-gerado/cacheado**, **então** o sistema **não dispara nova geração de TTS** (reproduz apenas áudios já cacheados). |

### RF-09 — Publicar a instância demo em acesso público na AWS (EC2)

> **Propósito:** publica a instância demo (`DEMO_MODE=true`) na AWS (EC2) para demonstração no portfólio via HTTPS, mantendo a instância pessoal 100% privada no homelab (CasaOS + Tailscale) e sem comunicação de rede entre os dois ambientes.

Critérios de aceite (o foco é na **publicação e isolamento dos ambientes**):

| ID    | Critério (Dado / Quando / Então)                                                                                                                                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dada a instância demo publicada na AWS (EC2), **quando** qualquer pessoa acessa a URL pública, **então** o site responde via HTTPS e exibe o ambiente de demonstração somente leitura.                                    |
| AC-02 | Dada a instância pessoal no homelab (CasaOS), **quando** o dono acessa via **Tailscale Tailnet** autenticado, **então** tem acesso pleno (ver/editar temas e fontes, gerar TTS e ver o painel `RF-13`).                   |
| AC-03 | Dada a instância pessoal no homelab, **quando** alguém tenta acessá-la pela internet pública (fora da Tailnet), **então** o servidor **não está exposto** (nenhuma porta pública aberta no roteador).                    |
| AC-04 | Dada a instância demo na AWS, **quando** ocorre qualquer requisição nela, **então** não há nenhuma conexão ou dependência de rede com o homelab nem acesso aos dados pessoais do dono.                                    |


> Modelo: 2 caminhos felizes + 2 cenários de isolamento. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-10 — Ouvir os textos como áudio: TTS gerado no backend + player próprio

> **Propósito:** permite ouvir qualquer texto (artigo, discussão ou post) como **áudio** gerado no backend (TTS), reproduzido num **player próprio** e servido **via streaming** (áudio gerado inteiro uma vez e cacheado — PQ-11).

Critérios de aceite (o foco é na **geração e reprodução** do áudio via streaming):

| ID    | Critério (Dado / Quando / Então)                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Dado o usuário em um **conteúdo** (artigo, discussão ou post), **quando** clica para escutar, **então** o áudio é **reproduzido via streaming** (começa a tocar sem baixar o arquivo todo). |
| AC-02 | Dado o usuário escutando, **quando** a conexão cai, **então** o sistema mostra uma mensagem de erro de conexão (sem quebrar a página).  |
| AC-03 | Dado que o dono aciona "ouvir", **quando** a geração do TTS falha (texto muito longo ou erro no backend), **então** o sistema informa o erro e **não** reproduz o áudio. |
| AC-04 | Dado um **visitante** na instância demo (`DEMO_MODE=true`), **quando** acessa um artigo com áudio já pré-gerado/cacheado, **então** consegue reproduzir via streaming; **quando** o áudio não está cacheado, **não** dispara geração no backend. |

> Modelo: 2 caminhos felizes (homelab + demo cache) + 2 casos de erro. Um AC por comportamento; variação de quantidade vai para os testes (fase 6).

### RF-13 — Painel de status do agendador/worker

> **Propósito:** dar visibilidade ao dono sobre o que o worker está fazendo — fontes processadas, última execução, erros e heartbeat — lendo a tabela de scheduler no Postgres (web e worker desacoplados, se falam pelo banco).

Critérios de aceite:

| ID    | Critério (Dado / Quando / Então) |
| ----- | -------------------------------- |
| AC-01 | Dado que o dono está logado, **quando** acessa o painel de status, **então** vê cada fonte com a **última execução** (sucesso/erro) e a data/hora. |
| AC-02 | Dado que um job de fetch falhou, **quando** o dono abre o painel, **então** vê o **erro registrado** daquela fonte. |
| AC-03 | Dado que o worker parou de responder (sem heartbeat), **quando** o dono abre o painel, **então** vê um **alerta** de worker inativo. |

### Medidas dos RNF (verificáveis)

| RNF | Medida (como verifico) |
|-----|------------------------|
| RNF-01 Frescura | fonte atualiza no intervalo padrão: Bluesky ≤ 1h; Reddit ≤ 24h; RSS manhã+noite (2x/dia). Verifico pelo timestamp da última atualização. |
| RNF-02 Controle de acesso e isolamento | instância pessoal inacessível fora da Tailnet e protegida por login do dono; instância demo (`DEMO_MODE=true`) bloqueia escrita/painel/geração TTS (403) e não possui rota de rede para o homelab. |
| RNF-03 Responsiva | mobile-first: adapta de 320px até desktop, sem scroll horizontal; usável em 360×640. |
| RNF-04 *(Descartado)* | substituído pelo isolamento da instância demo read-only (`RF-08` / `RNF-02`). |
| RNF-05 Disponibilidade | homelab com `restart: unless-stopped` (*best-effort* conforme energia/internet local); instância demo na AWS monitorada via UptimeRobot free quando ativa. |
| RNF-07 Custo (free tier / homelab) | homelab + Google Drive = R$ 0; instância demo na AWS dentro das cotas do Free Tier com alerta configurado no AWS Budgets (ex.: US$ 1). |
| RNF-08 Segredos | nenhum token/chave em git/front/logs (varredura = 0); secrets só em variáveis de ambiente/secrets do hosting. |
| RNF-09 Desempenho | página/tema < 2s; busca/consulta < 1s. |
| RNF-10 HTTPS | toda requisição via HTTPS/TLS (certificado válido; nunca HTTP puro). |
| RNF-11 Durabilidade | backup/export da curadoria periódico (ex.: diário) e restauração testada. |

## Decisões e racional

| Decisão | Descartou | Motivo |
|---------|-----------|--------|
| Vínculo perfil Bluesky → tema por **palavras-chave** (MVP), evoluindo para **embeddings** (RAG) | Classifier ML treinado (não-LLM) | Regras determinísticas são baratas e explicáveis; embeddings reusam o vetorial/RF-12 sem dados rotulados; classifier exige rotulagem + treino + manutenção (alto custo p/ app pessoal) |
| Fonte Reddit = **subreddit** com filtro **upvotes (top) e recentes** | Busca por palavra-chave; subreddit sem filtro | Subreddit permite curar as melhores comunidades; filtro por relevância/recência |

## Perguntas em aberto

Perguntas desta fase — detalhes em [[00-perguntas-em-aberto]]:
- [[00-perguntas-em-aberto|PQ-06]] Fonte Reddit (subreddit vs busca) — *Resolvida*
- [[00-perguntas-em-aberto|PQ-07]] Perfil Bluesky → tema — *Resolvida*
- [[00-perguntas-em-aberto|PQ-08]] Interações no BlueSky (thread/fio) — *Resolvida*
- [[00-perguntas-em-aberto|PQ-09]] Interface de Cadastro (Tema/Fonte) — *Resolvida*
- [[00-perguntas-em-aberto|PQ-10]] Proteção contra abuso no modo demo — *Resolvida*


## Definição de pronto (fase concluída)

- [x] Todos os RF com critérios de aceite (Dado/Quando/Então)
- [x] Todos os RNF com medida verificável

## Próximos passos

Arquitetura (Fase 3): transformar os requisitos em decisões de stack, camadas e modelagem.

## Navegação

← Anterior: [[01-levantamento-de-requisitos|Fase 1 — Levantamento de Requisitos]] | Próxima: [[03-arquitetura|Fase 3 — Arquitetura]] →
