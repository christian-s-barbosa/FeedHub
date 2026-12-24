---
titulo: Perguntas em Aberto
tipo: indeces
status: em uso
---

# Perguntas em Aberto (decidir / documentos)

> Índice central das **decisões pendentes** do FeedHub. Cada fase/doc de engenharia referencia este arquivo em vez de duplicar as perguntas.
> `Resolvida` = já decidida (com a decisão registrada). `Aberta` = aguarda decisão (com o impacto e a fase/demanda).
> Conexões com o board: cada item aberto costuma ter relação com um card da fase.

## Abaixo — todas as pendências

### PQ-01 — Frequência de atualização das fontes
- **Status:** Resolvida
- **Impactos:** RNF-01
- **Decisão:** padrão por tipo de fonte — BlueSky a cada 1h, Reddit a cada 1 dia, RSS manhã e noite (campo configurável).

### PQ-02 — Vínculo tema ↔ fonte
- **Status:** Resolvida
- **Impactos:** RF-04, RF-05
- **Decisão:** N:N — uma fonte (RSS/site, subreddit ou perfil) pode pertencer a vários temas.

### PQ-03 — Esquema/validação do CSV
- **Status:** Resolvida
- **Impactos:** RF-06 · Design (Fase 4)
- **Decisão:** 1 par `tema + fonte` por linha com cabeçalho obrigatório `topic_name,source_type,identifier,source_name,language,fetch_interval_minutes`. Cria o tema se não existir, reaproveita a fonte se já existir (idempotente, adicionando o vínculo em `topic_sources`) e devolve relatório de sucessos + erros por linha.

### PQ-04 — Onde hospedar + HTTPS/secrets
- **Status:** Resolvida (2 instâncias: Homelab CasaOS + Demo AWS EC2) · secrets em runtime na Fase 7
- **Impactos:** Fase 3 (Arquitetura) · Fase 7 (Deploy)
- **Decisão:** **duas instâncias isoladas** a partir da mesma imagem Docker: (1) **Instância Pessoal (MVP)** no **homelab próprio (notebook + CasaOS)**, 100% privada via **Tailscale Tailnet** (zero exposição pública); (2) **Instância Demo (Depois — `RF-08`/`RF-09`)** em **AWS EC2** isolada (sem acesso ao homelab), rodando leve com `DEMO_MODE=true` dentro do Free Tier + alerta de custo no AWS Budgets.

### PQ-05 — Duração/UX do token
- **Status:** Descartada
- **Impactos:** RF-08 · Fase 2/3
- **Decisão:** descartada após substituir o esquema de token temporário por uma **instância demo pública isolada (`DEMO_MODE=true`)** somente leitura na AWS.

### PQ-06 — Fonte Reddit: subreddit ou busca por palavra-chave?
- **Status:** Resolvida
- **Impactos:** RF-02, RF-05
- **Decisão:** subreddit (comunidade curada), com **filtro por upvotes (top) e recentes**.

### PQ-07 — Como identificar o tema com um perfil do BlueSky?
- **Status:** Resolvida
- **Impactos:** RF-03, RF-05
- **Decisão:** vínculo por **palavras-chave** (MVP) casando apenas contra os temas ligados àquela fonte em `topic_sources` (posts sem match são descartados); evoluir para **embeddings/similaridade semântica** com o RAG (RF-12). Não treinar classifier no MVP.

### PQ-08 — Interações no BlueSky (threads/fio)
- **Status:** Resolvida
- **Impactos:** RF-03
- **Decisão:** no MVP coleta apenas a **postagem inicial** do perfil (sem respostas, economizando chamadas na API); evolução futura opcional para concatenar auto-respostas do próprio autor (fio), mantendo respostas de terceiros descartadas.

### PQ-09 — Interface de Cadastro (Tema e Fonte juntas?)
- **Status:** Resolvida
- **Impactos:** RF-05 · Design (Fase 4)
- **Decisão:** **telas separadas** (CRUD de Temas com `keywords` e CRUD de Fontes com checkboxes de temas para refletir N:N), com botão-atalho `+ Nova fonte` dentro da página de cada tema já pré-selecionando o tema atual.

### PQ-10 — Proteção contra abuso na instância demo pública
- **Status:** Resolvida
- **Impactos:** RF-08, RF-10, RF-13
- **Decisão:** isolamento físico na **AWS EC2** (zero rota pro homelab) + **Security Groups** (`80/443`, sem porta 22 — acesso via SSM) + **rate-limit** no nginx + `DEMO_MODE=true` (allowlist *Fail-Closed* no middleware e rotas privadas não montadas, execução pontual 1x/dia via cron apenas para 2–3 fontes públicas RSS/Bluesky com retenção de 7 dias e **TTS apenas de áudios pré-gerados no *seed***, sem Piper na demo).

### PQ-11 — Como servir o áudio do TTS (download vs streaming)
- **Status:** Resolvida
- **Impactos:** RF-10 · Fase 3/4 (Arquitetura/Design)
- **Decisão:** o backend **gera o áudio inteiro (TTS) uma vez** e **cacheia** (não regenera a cada play), e **serve via streaming** — o player consome em **segmentos / HTTP Range**, sem baixar o arquivo todo de uma vez e sem acoplar a geração (TTS) ao player. Padrão de streaming como Spotify/YouTube.
