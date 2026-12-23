---
fase: 3
titulo: Arquitetura
data: 2026-12-23
status: validado
milestone: Fase 3 — Arquitetura (#4)
---

# Fase 3 — Arquitetura

> **Status:** rascunho | validado
> **Fase:** 3 de 8

## Kanban

| Card | Título                                        | Status      |
| ---- | --------------------------------------------- | ----------- |
| #21  | Fase 3: Definir stack do backend              | Done        |
| #22  | Fase 3: Definir stack do frontend             | Done        |
| #23  | Fase 3: Definir banco de dados                | Done        |
| #24  | Fase 3: Definir infraestrutura                | Done        |
| #25  | Fase 3: Definir camadas e fluxos              | Todo        |
| #28  | ↳ Fluxo do worker (ingestão)                  | Todo        |
| #29  | ↳ Fluxo do site (exibição)                    | Todo        |
| #26  | Fase 3: Modelagem de dados e contratos de API | Todo        |
| #27  | Fase 3: Validar doc de arquitetura            | Todo        |
| #20  | Fase 3 — Arquitetura (épico)                  | In Progress |

> Prazo dos cards: 2026-09-04. As referências de card preenchem quando o card atinge `Done`.

## Objetivo

Decisões técnicas de alto nível: stack, camadas (dados/serviço/apresentação), como RSS e busca se conectam, modelagem de dados e contratos de API. Cada decisão registra o **porquê**.

## O que já está definido

### Stack fechada (resumo)
- **Backend web:** Django (server-rendered, admin + auth + ORM) servido por Gunicorn (WSGI, 2 workers) atrás de nginx.
- **Frontend:** Django templates + HTMX (sem SPA JS separada).
- **Ingestão e filas assíncronas:** Worker separado + `APScheduler` (agendamento e *housekeeping*) + **fila de jobs no próprio PostgreSQL** (`SELECT ... FOR UPDATE SKIP LOCKED` / tabela de jobs, `manual ack`, backoff e `max_retries`) + tabela de scheduler/heartbeat no Postgres.
- **Banco de dados:** PostgreSQL único (`pgvector/pgvector:pg16` — relacional + `JSONB` + `pgvector` + fila de jobs).
- **Mídia & TTS:** Piper (self-hosted, EN + pt-BR, `concurrency = 1`, áudio cacheado e servido via nginx com `HTTP Range`; na demo, só reproduz áudios pré-gerados no *seed*) + image fetcher/rewriter (WebP local com timeout e limite de tamanho).
- **Infraestrutura (2 instâncias isoladas, mesma imagem Docker):**
  - **Pessoal (MVP):** homelab próprio (**notebook 4 GB RAM DDR3 + CasaOS**, Docker Compose com `mem_limit` + swap/zram), **100% privado via Tailscale Tailnet** (sem portas abertas na internet), backup offsite via `pg_dump` → **Google Drive (`rclone`)**.
  - **Demo de Portfólio (Depois — `RF-08`/`RF-09`):** **AWS EC2** isolada (sem acesso ao homelab), rodando com `DEMO_MODE=true`: Django + Postgres + mini-worker enxuto atualizando apenas 2–3 fontes públicas (1x/dia, retenção de 7 dias) + áudios pré-gerados no *seed* (sem Piper rodando lá), protegida por Security Groups + IAM + rate-limit no nginx + alerta de custo no **AWS Budgets**.
- **CI/CD:** GitHub Actions (lint/test → build Docker → push GHCR → deploy).

### Camadas do sistema (#25)

A aplicação é dividida em **4 camadas** com dependência apontando de fora para dentro (**Inversão de Dependência — DIP**):

| Camada | Papel | Exemplos no FeedHub |
|---|---|---|
| **1. Entrada** *(Presentation / Entrypoints)* | Recebe chamadas externas (HTTP ou fila), valida acesso (`login` / `DEMO_MODE`) e devolve a resposta formatada | Django Views + Templates/HTMX; consumidor do Worker |
| **2. Aplicação** *(Services / Use Cases)* | Orquestra o roteiro de cada caso de uso recebendo conectores/repositórios por contrato (injeção de dependência), sem conhecer HTTP nem SQL | `ingest_source`, `get_topic_feed`, `request_tts_audio`, `cleanup_retention` |
| **3. Domínio** *(Domain)* | Objetos puros e regras de negócio em memória (sem Django, sem banco, sem rede) | `FetchedItem` (núcleo comum + `metadata: dict`), casar post Bluesky com tema por palavras-chave, descartar respostas de fio |
| **4. Infraestrutura** *(Adapters de Saída)* | Conversa com o mundo externo e implementa os contratos usados pela Aplicação | Repositórios (Django ORM/Postgres), conectores HTTP (**Adapter Pattern**: RSS, Reddit, Bluesky), Piper TTS, rewriter WebP, fila de jobs no Postgres |

- **Normalização de fontes (Adapter Pattern):** cada conector (RSS, Reddit, Bluesky) traduz a resposta específica da sua API para o mesmo objeto neutro `FetchedItem` (campos comuns como `external_id`, `source_type`, `title`, `url`, `author`, `content`, `published_at` + campo `metadata` que vai para `JSONB` no Postgres).

### Fluxo do worker — ingestão, TTS e housekeeping (#28)

1. **Agendamento (`APScheduler`):** acorda periodicamente, consulta a **tabela de scheduler** no Postgres (quem venceu o prazo ou atrasou) e grava um job leve (**Thin Message:** `{"source_id": X}`) na fila `ingestion` (tabela de jobs no Postgres).
2. **Consumo (`Worker`):** lê o próximo job disponível com trava segura (`SKIP LOCKED`) e **`manual ack`** (só marca `done` ao concluir). Atualiza seu **heartbeat** periodicamente para o painel `RF-13`.
3. **Coleta (`Infraestrutura`):** carrega os dados atuais da fonte `X` no Postgres e chama o conector correspondente (RSS/Reddit/Bluesky).
   - No **RSS (`RF-01`)**: se o feed vier truncado (apenas resumo), tenta extrair o artigo completo da página; imagens do corpo são baixadas/convertidas para **WebP** com **timeout curto e limite de tamanho** para não travar o worker; snapshot XML cru é salvo **gzipado**.
4. **Regras (`Domínio`):** filtra respostas de fio no Bluesky e associa posts aos temas via palavras-chave.
5. **Persistência (`Infraestrutura`):** grava artigos no Postgres com **idempotência** (`UNIQUE(source_id, external_id)` / *upsert*), atualiza `last_run` e `status = ok` na tabela de scheduler e conclui o job (`done`).
6. **Falhas e proteção (*anti-Poison Pill*):** em erro de rede, 500 ou 429 (rate limit), aplica **retry com *backoff* crescente** até `max_retries` (ex.: 3). Ao estourar o limite, registra `status = error` + detalhe no Postgres (visível no painel `RF-13`), encerra o job para não travar a fila e aguarda a próxima janela do agendador.
7. **Fila dedicada de TTS (`tts_jobs`):** separada da fila `ingestion` para lotes de RSS não atrasarem o player; roda com **`concurrency = 1`** no Piper (proteção de RAM/CPU nos 4 GB DDR3).
8. **Limpeza (*housekeeping*):** job periódico no `APScheduler` apaga snapshots XML gzipados com mais de 7 dias (e, na instância demo, mantém retenção curta de 7 dias de artigos/mídia para não estourar o disco).

### Fluxo do site — exibição, HTMX e player TTS (#29)

- **Exibição de temas (`RF-04`):**
  `Browser (HTMX) → nginx → Gunicorn (2 workers) → Django View (Entrada) → Serviço (Aplicação) → Postgres (Infra) → HTML completo ou fragmento HTMX`.
  - Na instância pessoal (homelab): exige login do dono; libera leitura, edição e painel `RF-13`.
  - Na instância demo (`DEMO_MODE=true`): libera leitura sem login dos temas de demonstração e bloqueia rotas de escrita, login administrativo e painel `RF-13` (`403`/`404`).
- **Player de áudio TTS (`RF-10` + `PQ-11`):**
  - **Cache hit (áudio já gerado):** nginx entrega o arquivo diretamente com suporte a **`HTTP Range`** (streaming no player, sem acordar o Piper). Funciona igual no homelab e na demo (para áudios pré-gerados no *seed*).
  - **Cache miss (homelab, dono autenticado):** o artigo possui campo de estado de áudio (`none | pending | ready | error`) contra clique duplo. Se `none` (ou `error`), a View marca `pending`, enfileira `{"article_id": Y}` na fila `tts_jobs` e responde rápido *"Gerando áudio..."*; o **HTMX faz polling** até ficar `ready` e carregar o player.
  - **Cache miss (instância demo, `DEMO_MODE=true`):** **não enfileira** e informa indisponibilidade (evita DoS de CPU e mantém a EC2 sem Piper).

### Modelagem de dados (#26)

| Tabela | Papel | Campos-chave / Restrições |
|---|---|---|
| `auth_user` *(Django Auth)* | Login e permissões do dono (`RF-07`) | Nativo do Django (`auth_user`, `auth_group`, `auth_permission`) |
| `topics` | Temas curados (`RF-04`, `RF-05`) | `id`, `name` *(UNIQUE)*, `slug` *(UNIQUE)*, `keywords` *(JSONB — para casamento do Bluesky `PQ-07`)* |
| `sources` | Fontes cadastradas (`RF-01`..`03`, `RF-05`) | `id`, `source_type` (`rss\|reddit\|bluesky`), `identifier` *(URL / subreddit / handle)*, `name`, `language` (`pt-BR\|en`), `fetch_interval_minutes`, `is_active` · **`UNIQUE(source_type, identifier)`** |
| `topic_sources` | Relação N:N `topics ↔ sources` (`PQ-02`) | `topic_id (FK)`, `source_id (FK)` · **PK composta** |
| `content_items` | Conteúdo unificado (RSS / Reddit / Bluesky) | `id`, `source_id (FK)`, `source_type`, `external_id`, `title` *(nullable — Bluesky)*, `url`, `author`, `content`, `language` *(opcional, herda da fonte ou detectado para TTS)*, `published_at`, `metadata (JSONB)`, `audio_status` (`none\|pending\|ready\|error`), `audio_path` *(nullable)*, `created_at` · **`UNIQUE(source_id, external_id)`** *(idempotência)* |
| `item_topics` | Relação N:N `content_items ↔ topics` | `item_id (FK)`, `topic_id (FK)` · **PK composta** (RSS/Reddit herdam de `topic_sources`; Bluesky recebe por palavras-chave `PQ-07`) |
| `source_runs` + `worker_heartbeat` | Scheduler, erros e saúde do worker (`RF-13`) | `source_id (FK)`, `last_run_at`, `next_run_at`, `status` (`ok\|error\|running`), `last_error`, `snapshot_path` *(nullable)*; `worker_heartbeat` (`worker_name`, `last_seen_at`) |
| `jobs` | Fila de tarefas no Postgres (`ingestion` / `tts_jobs`) | `id`, `queue_name`, `payload (JSONB)`, `status` (`pending\|running\|done\|failed`), `attempts`, `max_retries`, `next_retry_at` |

> **Extensão futura (`RF-12` — RAG):** entra apenas uma tabela `content_chunks` com `FK → content_items.id` + coluna `embedding vector` (`pgvector`), sem alterar o modelo do MVP.

### Contratos — rotas HTTP/HTMX e fronteiras internas (#26)

#### Rotas HTTP / HTMX (camada de Entrada)

| Grupo | Rotas | Acesso (Homelab) | Acesso (`DEMO_MODE=true`) |
|---|---|---|---|
| **Auth (`RF-07`)** | `GET/POST /login`, `POST /logout` | Público → autentica dono | Desabilitado (`403`/`404`) |
| **Leitura (`RF-04`)** | `GET /`, `GET /topics/<slug>/` *(HTMX: filtros de seção/ordenação)*, `GET /items/<id>/` | Dono autenticado | Visitante (*read-only*) |
| **TTS (`RF-10`)** | `POST /items/<id>/audio/` *(enfileira em `tts_jobs`)* | Dono autenticado | Bloqueado (`403`) |
| **TTS Polling / Stream** | `GET /items/<id>/audio/status/` *(polling HTMX)* · `GET /media/audio/<file>` *(nginx `HTTP Range`)* | Dono autenticado | Visitante *(só áudios pré-gerados)* |
| **Curadoria (`RF-05`)** | `GET/POST /manage/topics/...`, `GET/POST /manage/sources/...` *(futuro `RF-06`: `POST /manage/import-csv/`)* | Dono autenticado | Bloqueado (`403`) |
| **Painel Worker (`RF-13`)** | `GET /manage/worker/` *(status das fontes, erros e heartbeat)* | Dono autenticado | Bloqueado (`403`/`404`) |

#### Contratos internos entre camadas (detalhados na Fase 4)
- **`SourceFetcher` (Adapter de coleta):** recebe a configuração da fonte e devolve `list[FetchedItem]` (núcleo comum + `metadata: dict`). RSS, Reddit e Bluesky implementam o mesmo contrato.
- **`ContentRepository` / `SchedulerRepository`:** grava artigos de forma idempotente (`UNIQUE(source_id, external_id)`), atualiza `source_runs`/`worker_heartbeat` e consulta por tema/seção.
- **`JobQueue`:** enfileira (`enqueue`) e consome (`claim` / `ack` / `fail_with_backoff`) jobs no PostgreSQL (`ingestion` e `tts_jobs`).
- **`AudioGenerator` (TTS):** recebe texto + idioma (`pt-BR`/`en`) e grava o arquivo no cache local (implementado pelo Piper no homelab).

## Decisões e racional

| Decisão | Descartou | Motivo |
|---------|-----------|--------|
| Topologia: **App + Worker separados** (web e worker independentes) | Monólito único / serverless | Base de conhecimento vasta (muitas fontes); os jobs de fetch e TTS não podem travar os workers WSGI do site |
| **Arquitetura em 4 camadas** (Entrada → Aplicação → Domínio ← Infraestrutura) + **Adapter Pattern** (`FetchedItem` + `metadata` JSONB) + **DIP** | Lógica/HTTP/ORM misturados em `views.py` ou `models.py` | Isola regras puras e conectores de APIs externas; permite testar parsers e casos de uso sem subir Postgres ou internet e adicionar novas fontes sem mexer na persistência (OCP/DIP) |
| **Agendamento + Fila: `APScheduler` + fila de jobs no próprio PostgreSQL** (`SKIP LOCKED`, `manual ack`, backoff e `max_retries`) | RabbitMQ (~350–450 MB RAM); Redis (container extra); agendador sem fila | Notebook do homelab tem **4 GB RAM DDR3** e volume baixo (dezenas/centenas de jobs/dia); fila no Postgres custa **0 MB extra**, remove 1 container, garante durabilidade ACID em queda de luz e mantém `manual ack`/retry/backoff; isolada na Infra (DIP), pode migrar depois se necessário |
| **Mensagem magra (*Thin Message*:** `{"source_id": X}`) + **proteção anti-*Poison Pill*** (retry com backoff até `max_retries`) | Payload gordo com cópia da fonte/XML; `requeue` infinito imediato | Worker sempre lê a fonte atualizada no Postgres (sem *stale data*) e não estoura memória; limitar tentativas evita que uma fonte quebrada trave a fila eternamente e registra o erro para o painel `RF-13` |
| Estado/integridade: **tabela de scheduler** no banco (last run, status) + **heartbeat do worker** | Contar só com o agendador em memória | Permite auditar e **recuperar jobs atrasados** ("deveria ter rodado e não rodou") e alimenta o painel `RF-13` no mesmo banco |
| **Idempotência** no processamento (`UNIQUE(source_id, external_id)` / *upsert*) | Inserção cega | Reprocessamento após queda antes do `ack` (*at-least-once*) nunca gera artigos duplicados |
| **Banco único: PostgreSQL** (colunas relacionais + `JSONB` pro documento + `pgvector` pro RAG + fila de jobs) | MongoDB (documento em banco separado); broker separado | Domínio relacional (conteúdo→fonte→tema N:N); RAG (`pgvector`) ao lado do texto; custo/backup/RAM enxutos (um banco só); `JSONB` dá flexibilidade para metadados específicos de cada fonte |
| **Imagem Postgres:** `pgvector/pgvector:pg16` (embute a extensão `pgvector`) | Imagem oficial `postgres` + instalar extensão à mão | A oficial não traz o `pgvector`; a `pgvector/pgvector` é mantida pelo autor da extensão e acompanha o Postgres — menos setup no deploy |
| **Hosting (`PQ-04`): 2 instâncias isoladas** — **Homelab próprio (notebook 4 GB DDR3 + CasaOS)** para uso pessoal (MVP) + **AWS EC2** para instância demo pública (`RF-08`/`RF-09`, *Depois*) | Hetzner VPS; expor o homelab (CasaOS) diretamente à internet; VM com DMZ no notebook | Uso diário 24/7 a custo zero no CasaOS com zero risco à rede doméstica; AWS EC2 (Free Tier + AWS Budgets) entrega aprendizado prático de AWS e vitrine de portfólio totalmente isolada (*blast radius* = 0 para casa), reaproveitando a mesma imagem Docker (`DEMO_MODE=true`) |
| **Alimentação da instância Demo (AWS): Opção B** — mini-worker na própria EC2 buscando 2–3 fontes públicas (1x/dia, retenção 7 dias) + áudios pré-gerados no *seed* (sem Piper) | *Seed* congelado; exportar do homelab via S3 | Sem RabbitMQ, o mini-worker + Postgres cabe em 1 GB RAM da EC2; mantém notícias sempre frescas no portfólio, preserva isolamento total do homelab (zero risco de vazar tema privado) e exercita segurança real na AWS |
| **Restrições de RAM (4 GB DDR3 no CasaOS):** Gunicorn com 2 workers, Piper com `concurrency = 1`, `mem_limit` no Docker Compose + swap/zram | Defaults sem limite / múltiplos workers Piper simultâneos | Garante estabilidade em 4 GB DDR3 junto com o CasaOS e evita *OOM Killer* durante picos de TTS ou conversão de imagens |
| **Exposição de rede e HTTPS:** **Tailscale Tailnet** (privado, WireGuard) no homelab pessoal; **HTTPS público via nginx + Let's Encrypt** (ou proxy/certificado na borda) apenas na **EC2 da AWS** quando a demo subir | Abrir portas `80/443` no roteador residencial; expor CasaOS na internet | Homelab nunca recebe tráfego público (evita CGNAT e riscos na rede local); na AWS aprende-se TLS/HTTPS e Security Groups em ambiente descartável e isolado (`RNF-10`) |
| **Reverse proxy: nginx** (interno no Docker Compose) | Caddy / Traefik | Skill transferível; serve áudio cacheado com `HTTP Range` (`PQ-11`), arquivos estáticos/WebP e aplica **rate-limit** na instância demo (`PQ-10`) |
| **Firewall/segurança da rede:** no **homelab**, nenhuma porta pública aberta no roteador + acesso somente via LAN/Tailnet (`5432` Postgres interno ao Docker); na **AWS (demo)**, **Security Groups** expondo apenas `80/443`, **IAM** com menor privilégio (sem root) e zero rota de rede para o homelab | Expor portas no roteador; usar conta root da AWS | Minimiza superfície de ataque nos dois ambientes; isola completamente a rede doméstica da vitrine pública — `RNF-02` |
| **RSS completo + Imagens WebP:** fallback de extração HTML quando o RSS vier truncado; baixar/redimensionar imagens do corpo para **WebP** com **timeout curto e limite de tamanho** e reescrever `src` | Hotlink / só a capa; baixar imagens sem limite de tamanho/tempo | Atende `RF-01` (artigos completos); imagens carregam informação e hotlink quebra; timeout/limite impede que um arquivo gigante trave o worker |
| **Snapshot do feed + *Housekeeping*:** XML cru **gzipado** com retenção de 7 dias; job periódico no `APScheduler` limpa snapshots expirados (e mantém retenção de 7 dias na demo) | Guardar XML cru sem compressão/eternamente; sem rotina de limpeza | XML comprime ~5–10x e o *housekeeping* evita encher o disco do notebook e o volume EBS da EC2 |
| **CI/CD: GitHub Actions** — push → lint/test → build Docker → push **GHCR** → homelab (e EC2 demo quando ativa) puxam a mesma imagem (`docker compose pull && up -d`); segredos no **Actions Secrets** | Deploy manual sem build/test automatizado | Automatiza build/qualidade; grátis no GitHub; mesma imagem Docker nos dois ambientes (*12-Factor App*), mudando só variáveis de ambiente (`DEMO_MODE`) |
| **Backend: Django** (server-rendered; admin + auth + ORM) — cadeia: `Tailscale (homelab) ou internet/SG (AWS demo) → nginx (reverse proxy) → Gunicorn (WSGI, 2 workers) → Django` | FastAPI | Web é CRUD (o I/O pesado já está no worker); admin/auth aceleram login+cadastro (`RF-05`/`RF-07`); deploy Django+nginx+Gunicorn é trilha batida; FastAPI fica para API pura/ML futura |
| **Frontend: monolito — Django templates + HTMX** (sem framework JS separado) | SPA em React/Vue/Next | Coerente com o Django (server-rendered); HTMX cobre interatividade (filtro por tema, polling/player de áudio, painel); evita aprender um segundo framework JS agora |
| **Backup (`RNF-11`):** `pg_dump` agendado (compactado) → **Google Drive via `rclone`** (fora do homelab) | Backup no mesmo disco do homelab; Hetzner Storage Box pago | Backup na mesma máquina morre junto; Google Drive via `rclone` é gratuito (`RNF-07`), automatizável e garante durabilidade offsite |
| **Observabilidade/logs:** Docker log rotation (`json-file` + `max-size`) + logrotate no nginx; **uptime externo** via **UptimeRobot free** na EC2 demo (quando ativa); **AWS Budgets** (alerta de gasto); **sem Sentry** | Sentry self-host; Uptime Kuma no mesmo host | Monitor **externo** grátis avisa se a demo cair; AWS Budgets protege contra custos inesperados (`RNF-07`); log rotation evita disco cheio; erro/status do worker aparece no painel (`RF-13`, só na instância pessoal) |
| **TTS: Piper** (self-hosted, grátis, leve em CPU, EN + pt-BR) — geração **assíncrona em fila dedicada (`tts_jobs`, `concurrency = 1`)** com estado `none \| pending \| ready \| error` (anti-clique duplo) e polling HTMX; na demo (`DEMO_MODE=true`), **não gera sob demanda** (reproduz apenas áudios pré-gerados no *seed*) | TTS cloud pago (OpenAI/ElevenLabs); rodar Piper síncrono na View Django (risco de 504 timeout); liberar geração na demo | Sem custo (`RNF-07`) e sem chave externa (`RNF-08`); fila dedicada evita travar Gunicorn/504 e impede lotes de RSS de atrasarem o áudio; estado evita duplicidade; travar na demo evita DoS de CPU (`PQ-10`) |
| **Tabela unificada `content_items` + `metadata (JSONB)`** | 3 tabelas separadas (`rss_articles`, `reddit_discussions`, `bluesky_posts`) | Garante `FOREIGN KEY` única para TTS, Temas e futuro RAG (`pgvector`), mantém idempotência em uma só constraint (`UNIQUE(source_id, external_id)`) e facilita adicionar novas fontes (ex.: YouTube) sem criar tabelas/queries novas (OCP) |
| **Tabela `item_topics` além de `topic_sources`** | Apenas `topic_sources` (vínculo só por fonte) | No Bluesky (`PQ-07`) um mesmo perfil posta sobre vários temas; vincular por item permite casar cada post por palavras-chave na ingestão e fazer 1 query uniforme e rápida na tela do tema (`RNF-09`) |
| **Autenticação nativa do Django (`django.contrib.auth`)** | Criar tabelas de usuário/permissão do zero | Acelera entrega com segurança já auditada (hash de senha, sessões, permissões) |
| **Ações mutáveis/custosas apenas via `POST` (com proteção CSRF do Django)** | Usar `GET` para exclusão ou geração de TTS | `GET` deve ser somente leitura/seguro; `POST` + CSRF protege contra *prefetch*, histórico do navegador e ataques CSRF |

## Perguntas em aberto

Perguntas desta fase — detalhes em [[00-perguntas-em-aberto]]:
- [[00-perguntas-em-aberto|PQ-04]] Onde hospedar + HTTPS/secrets — *Resolvida (Homelab CasaOS + Demo AWS EC2) · secrets em runtime na Fase 7*

Lacunas de infra/DevOps identificadas na revisão (a detalhar na Fase 7):

- **Secrets em runtime (homelab e AWS)** — variáveis de ambiente / arquivo protegido fora do git (ou SSM Parameter Store na AWS).
- **Volumes Docker** — persistência explícita de Postgres e mídia (áudio TTS + imagens WebP + snapshots gzip).
- **Orçamento de memória (4 GB DDR3)** — `mem_limit` por container no Docker Compose + swap/zram configurados no host do homelab.
- **Política de reinício** — `restart: unless-stopped` nos containers (resiliência a queda de energia no homelab).
- **Migrations no deploy** — entrypoint roda `migrate` antes de subir o web.
- **AWS Budgets + IAM** — criar usuário IAM não-root e alerta de billing (ex.: US$ 1) antes de subir a EC2 demo.

## Definição de pronto (fase concluída)

- [x] Stack definida e justificada
- [x] Camadas e fluxos desenhados
- [x] Modelo de dados e contratos esboçados

## Próximos passos

Design de módulos (Fase 4): detalhar tipos, responsabilidades e interfaces.

## Navegação

← Anterior: [[02-especificacao|Fase 2 — Especificação]] | Próxima: [[04-design-de-modulos|Fase 4 — Design de Módulos]] →
