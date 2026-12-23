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
- **Status:** Aberta
- **Impactos:** RF-06 · Design (Fase 4)
- **Decisão:** — (aguarda; abrange colunas, formatos e como vincula linha a tema.)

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
- **Decisão:** vínculo por **palavras-chave** (MVP); evoluir para **embeddings/similaridade semântica** com o RAG (RF-12). Não treinar classifier no MVP.

### PQ-08 — Interações no BlueSky (threads/fio)
- **Status:** Aberta
- **Impactos:** RF-03
- **Decisão:** — (aguarda — por limitação de caracteres e uso de threads, avaliar recuperar o **fio (thread)** principal do post.)

### PQ-09 — Interface de Cadastro (Tema e Fonte juntas?)
- **Status:** Aberta
- **Impactos:** RF-05 · Design (Fase 4)
- **Decisão:** — (aguarda — decidir se as interfaces de Tema e Fonte são uma só ou separadas.)

### PQ-10 — Proteção contra abuso na instância demo pública
- **Status:** Resolvida
- **Impactos:** RF-08, RF-10, RF-13
- **Decisão:** isolamento físico na **AWS EC2** (zero rota pro homelab) + **Security Groups** + **rate-limit** no nginx + `DEMO_MODE=true` (somente leitura, painel operacional `RF-13` desabilitado, escrita bloqueada, mini-worker restrito a 2–3 fontes públicas com retenção de 7 dias e **TTS apenas de áudios pré-gerados no *seed***, sem Piper rodando na demo).

### PQ-11 — Como servir o áudio do TTS (download vs streaming)
- **Status:** Resolvida
- **Impactos:** RF-10 · Fase 3/4 (Arquitetura/Design)
- **Decisão:** o backend **gera o áudio inteiro (TTS) uma vez** e **cacheia** (não regenera a cada play), e **serve via streaming** — o player consome em **segmentos / HTTP Range**, sem baixar o arquivo todo de uma vez e sem acoplar a geração (TTS) ao player. Padrão de streaming como Spotify/YouTube.
