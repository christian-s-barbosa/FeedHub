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
- **Backend web:** Django (5.1+, server-rendered, auth + ORM; `/admin/` não montado em produção pois `/manage/` cobre o CRUD e preserva CSP estrita) servido por Gunicorn (WSGI: **2 workers** no homelab; **1 worker `--threads 2`** na EC2 demo de 1 GB RAM) atrás de nginx.
- **Frontend:** Django templates + HTMX (servido localmente de `'self'`, sem SPA JS separada, + `static/js/player.js` mínimo para erro de rede no `<audio>`).
- **Ingestão, agendamento e filas assíncronas:** **`procrastinate`** sobre PostgreSQL (`SELECT ... FOR UPDATE SKIP LOCKED`, agendamento periódico nativo `@app.periodic(queue="ingestion")` no homelab, `queueing_lock` + `lock` com savepoint interno capturando `AlreadyEnqueued` de forma idempotente, `DjangoConnector` na mesma transação do ORM via `TransactionManager.atomic()`, `django.db.close_old_connections()` nas tasks sync, retries/backoff) + tabela `source_runs` e `worker_heartbeat` no Postgres.
  - *No homelab (4 GB DDR3):* **2 processos worker** leves via entrypoint customizado em `worker/` (`--queues=ingestion --concurrency=1` e `--queues=tts_jobs --concurrency=1`, usando `app.connector.get_worker_connector()` ou `call_command("procrastinate", "worker", ...)` após iniciar a daemon thread de heartbeat a cada 60s com `try/except` + `close_old_connections()`, alerta > 5 min) para que lotes de RSS nunca travem o player TTS nem gerem pico de RAM/falso alarme.
  - *Na EC2 demo (1 GB RAM):* **sem worker residente 24/7** — management command one-shot (`python manage.py run_demo_cycle`) disparado 1x/dia via cron/systemd timer (`docker compose run --rm`) executando `IngestSourceUseCase(is_final_attempt=True)` por fonte dentro de `try/except` isolado (para uma falha nunca abortar as demais fontes nem a limpeza) + `CleanupRetentionUseCase`, liberando a RAM ao terminar.
- **Banco de dados:** PostgreSQL único (`pgvector/pgvector:pg16` — relacional + `JSONB` + `pgvector` + tabelas `procrastinate_*`; na EC2 tunado com `shared_buffers=64MB`, `work_mem=2MB`).
- **Mídia & TTS:** Piper CLI (`piper-tts` com **modelos ONNX montados em volume externo** somente no homelab, fora da imagem Docker) + **`ffmpeg`** (conversão WAV→OGG em `TemporaryDirectory(dir=output_path.parent)` no mesmo volume + `os.replace()` atômico) + **`X-Accel-Redirect`** no nginx para áudios (`/internal-media/audio/`, `Content-Type: audio/ogg`, `HTTP Range`) + `location /media/images/` dedicado para imagens WebP (`<uuid4>.webp`, `MAX_IMAGE_PIXELS = 16_000_000`, `nosniff` + `CSP sandbox`) + `/var/lib/feedhub/snapshots/` montado **apenas no worker** (nunca no nginx).
- **Infraestrutura (2 instâncias isoladas, mesma imagem Docker):**
  - **Pessoal (MVP):** homelab próprio (**notebook 4 GB RAM DDR3 + CasaOS**, Docker Compose com `mem_limit` + swap/zram, sem `network_mode: host`), **100% privado via `tailscale serve --https=443`** (nginx em `127.0.0.1` fixando `X-Forwarded-Proto https`, HTTPS válido na Tailnet, sem expor LAN/internet), backup offsite criptografado em stream (`set -euo pipefail`, `pg_dump | gzip | rclone rcat` → **Google Drive `rclone crypt`** escopo `drive.file`).
  - **Demo de Portfólio (Depois — `RF-08`/`RF-09`):** **AWS EC2** isolada (1 GB RAM + **swap 1–2 GB no EBS**, sem acesso ao homelab), rodando com `DEMO_MODE=true` obrigatório: Django (Gunicorn 1 worker `--threads 2`) + Postgres + cron one-shot 1x/dia (`run_demo_cycle`) para 2–3 fontes públicas **RSS/Bluesky** (sem Reddit na demo por bloqueio de IP da AWS; retenção 7 dias preservando itens `is_seeded=True`) + áudios pré-gerados no *seed* (sem Piper), protegida por Security Groups (`80/443`, sem porta 22 — acesso via **AWS SSM**), IMDSv2 (`HttpTokens=required`, `HttpPutResponseHopLimit=1`), IAM mínimo, `cap_drop: ALL` (inclusive no `nginx`), rate-limit e **AWS Budgets**.
- **CI/CD:** GitHub Actions (lint/test/security → build Docker → push GHCR → deploy; na EC2 via GitHub OIDC restrito à branch `main` + SSM sem chaves IAM estáticas).

### Camadas do sistema (#25)

A aplicação é dividida em **4 camadas** com dependência apontando de fora para dentro (**Inversão de Dependência — DIP**):

| Camada | Papel | Exemplos no FeedHub |
|---|---|---|
| **1. Entrada** *(Presentation / Entrypoints)* | Recebe chamadas externas (HTTP ou fila), valida acesso (`login` / `DEMO_MODE`) e devolve a resposta formatada | Django Views + Templates/HTMX; consumidor do Worker |
| **2. Aplicação** *(Services / Use Cases)* | Orquestra o roteiro de cada caso de uso recebendo conectores/repositórios por contrato (injeção de dependência), sem conhecer HTTP nem SQL | `IngestSourceUseCase`, `GetTopicFeedUseCase`, `RequestTtsAudioUseCase`, `GenerateTtsAudioUseCase`, `ManageCatalogUseCase`, `GetWorkerStatusUseCase`, `CleanupRetentionUseCase` |
| **3. Domínio** *(Domain)* | Objetos puros e regras de negócio em memória (sem Django, sem banco, sem rede) | `FetchedItem` (núcleo comum + `metadata` imutável), casar post Bluesky com tema por palavras-chave, descartar respostas de fio |
| **4. Infraestrutura** *(Adapters de Saída)* | Conversa com o mundo externo e implementa os contratos usados pela Aplicação | Repositórios (Django ORM/Postgres), conectores HTTP (**Adapter Pattern**: RSS, Reddit OAuth2, Bluesky), Piper TTS + `ffmpeg`, `nh3`, rewriter WebP, `procrastinate` no Postgres |

- **Normalização de fontes (Adapter Pattern):** cada conector (RSS, Reddit, Bluesky) traduz a resposta específica da sua API para o mesmo objeto neutro `FetchedItem` (campos comuns como `external_id`, `source_type`, `title`, `url`, `author`, `content`, `published_at` + campo `metadata` que vai para `JSONB` no Postgres).

### Fluxo do worker — ingestão, TTS e housekeeping (#28)

1. **Agendamento:** no homelab, `@app.periodic(queue="ingestion")` do `procrastinate` consulta `source_runs` (destravando `status = running` órfão cujo `started_at < now - 15 min`) e enfileira **Thin Message** `{"source_id": X}` em `ingestion` com `queueing_lock` + `lock` (capturando `AlreadyEnqueued` de forma idempotente). Na EC2 demo (sem worker residente), o cron 1x/dia executa `python manage.py run_demo_cycle` (chama `IngestSourceUseCase(is_final_attempt=True)` por fonte em `try/except` isolado + `CleanupRetentionUseCase`).
2. **Consumo (`Worker ingestion`):** entrypoint customizado consome `--queues=ingestion --concurrency=1` com `SKIP LOCKED` e `django.db.close_old_connections()` antes/depois da task. **Ambos** os processos worker (`ingestion` e `tts_jobs`) rodam daemon thread de `worker_heartbeat` a cada **60s** (`try/except` + `close_old_connections()`, alerta em `RF-13 AC-03` se qualquer um ficar **> 5 min** sem sinal).
3. **Coleta + filtro barato + dedup antecipada (`Infraestrutura`):** carrega a fonte `X` (aborta se inativa/quarentenada), marca `status = running` e `started_at = now` em `source_runs`, coleta a listagem inicial (defaults `fetch_interval_minutes`: `60` Bluesky, `720` RSS 2x/dia, `1440` Reddit), grava snapshot XML cru gzipado em `/var/lib/feedhub/snapshots/` (se RSS), aplica filtro barato de respostas no Bluesky (`is_bluesky_root_post`) e **filtra `external_id` já existentes no Postgres (`find_existing_external_ids`) ANTES** de baixar páginas completas ou imagens — limitado a **máx. 50 itens novos por execução** (teto total 3 min por fonte), evitando re-download e WebPs órfãos:
   - **RSS (`RF-01`):** baixa bytes via `http_guard.py`, faz parse com `feedparser(raw_bytes)`; só para itens novos truncados, extrai artigo completo em HTML via `trafilatura.extract(html, output_format="html", include_images=True, include_links=True)`; em itens `is_html=True`, roda **`ImageRewriter` primeiro** (via `http_guard.py`, removendo `<img>` externas não convertidas e registrando `local_images` em `metadata`) e **`HtmlSanitizer (nh3)` sempre por último** (com `url_relative="pass_through"` e `attribute_filter` exigindo `^/media/images/[0-9a-f-]{36}\.webp$` em `img[src]` e `http://`/`https://` em `a[href]`, sem `srcset` — evita mXSS).
   - **Reddit (`RF-02`, homelab):** autentica via **OAuth2** (`oauth.reddit.com`, env vars `RNF-08`), coletando `/top?t=day` e `/new` (`PQ-06`), populando `score` (upvotes).
   - **Bluesky (`RF-03`):** coleta posts públicos via `public.api.bsky.app` (via `http_guard.py`).
4. **Regras (`Domínio`):** valida `item.url` (`http`/`https`, sem caracteres de controle), aplica `language=source.language` se ausente (fallbacks de `author`/`content`/`published_at` aplicados na normalização do fetcher) e casa `keywords` no Bluesky (normalizadas com `re.escape` + `\b`) **apenas contra os temas ligados àquela fonte em `topic_sources`** (descarta sem match).
5. **Persistência (`Infraestrutura`):** grava artigos com **idempotência** (`UNIQUE(source_id, external_id)` / *upsert*), grava `item_topics`, zera `consecutive_failures`, limpa `started_at`, atualiza `last_run_at`/`status = ok` e recalcula `next_run_at = now + fetch_interval_minutes` em `source_runs`.
6. **Falhas, retry e Circuit Breaker (*anti-Poison Pill*):** exceções tipadas separam erros transitórios (`RateLimitError`, `TransientFetchError` → registram erro sanitizado imediatamente em `source_runs` com `next_run_at=None` nas tentativas intermediárias e relançam para o `procrastinate` fazer retry com backoff até `max_retries = 3`; `consecutive_failures` e `next_run_at` só avançam quando `is_final_attempt=True`) de violações de segurança da URL da própria fonte (`SecurityViolationError` → **zero retry**, quarentena imediata; violação em sub-recurso/imagem de item descarta apenas o sub-recurso com aviso). Ao atingir 5 rodadas consecutivas com falha ou violação da fonte, `sources.is_active=False` + `sources.quarantined_reason` + `source_runs.status='quarantined'` na mesma transação via `TransactionManager.atomic()` (reativável pelo dono via `POST /manage/sources/<id>/unquarantine/`, zerando `consecutive_failures = 0`, `quarantined_reason = None`, `last_error = None`, `status = idle` e `next_run_at = now`).
7. **Worker dedicado de TTS (`--queues=tts_jobs --concurrency=1`, apenas homelab):** processo worker separado para que lotes de RSS nunca atrasem o player; consome `{"item_id": Y}`, executa `GenerateTtsAudioUseCase` (`extract_plain_text` → Piper CLI WAV + `ffmpeg` OGG dentro de `TemporaryDirectory(dir=output_path.parent)` no **mesmo volume** em `finally` → `os.replace()` atômico em `/internal-media/audio/<item_id>.ogg`) e grava `audio_status = ready` + `audio_path` (ou `error` + `audio_error` sanitizado).
8. **Limpeza (*housekeeping* via `@app.periodic(queue="ingestion")` no homelab e via `run_demo_cycle` na EC2):** remove snapshots XML com mtime > 7 dias em `/var/lib/feedhub/snapshots/` e, em `DEMO_MODE=true`, remove itens/arquivos WebP+OGG via `MediaStore` mais antigos que 7 dias **preservando itens `is_seeded=True`**.

### Fluxo do site — exibição, HTMX e player TTS (#29)

- **Exibição de temas (`RF-04`):**
  `Browser (HTMX local) → nginx → Gunicorn → Django View (Entrada) → Serviço (Aplicação) → Postgres (Infra) → HTML completo ou fragmento HTMX`.
  - No template, `|safe` só é permitido dentro de `{% if item.is_html %}` envolto em `<div hx-disable>…</div>`; `is_html=False` (Reddit/Bluesky), `title`, `author` e `excerpt` ficam sempre sob auto-escape. Listagem usa **paginação obrigatória (`1 <= limit <= 50`, `offset >= 0`)** e projeção de resumo (`ContentSummary`).
  - Na instância pessoal (`DEMO_MODE=false`): `LoginRequiredMiddleware` (Django 5.1+) protege todas as rotas (liberando apenas `login` e `healthz`); `DemoModeMiddleware` não é carregado.
  - Na instância demo (`DEMO_MODE=true` obrigatório no boot): `LoginRequiredMiddleware` não é carregado; rotas `/manage/`, `/login`, `/logout`, `/items/<id>/audio/` **nem são montadas** no `urls.py`; `DemoModeMiddleware` (posicionado após `CommonMiddleware`) valida no **`__call__`** `GET`/`HEAD` + **allowlist por `url_name`** (`home`, `topic_detail`, `item_detail`, `audio_status`, `audio_stream`, `healthz`), tratando `try/except Resolver404` → `403` e logando `path`/`User-Agent` sanitizados apenas em `stdout`.
- **Player de áudio TTS (`RF-10` + `PQ-11`):**
  - **Cache hit:** `GET /items/<id>/audio/stream/` valida auth (homelab) ou `DEMO_MODE` + `audio_status == 'ready'` (demo), deriva basename estrito `f"{item.id}.ogg"` (`^[0-9]+\.ogg$`) e responde **`X-Accel-Redirect: /internal-media/audio/<id>.ogg`** com **`Content-Type: audio/ogg`** explícito para o nginx interno (`HTTP Range` compatível com `nosniff`). `static/js/player.js` (`'self'`) trata queda de conexão (`RF-10 AC-02`).
  - **Cache miss (homelab, dono autenticado):** `RequestTtsAudioUseCase` extrai texto plano (`extract_plain_text`) e valida **sincronamente** o teto de 30.000 chars (`RF-10 AC-03`); dentro de `with tx.atomic():` (mesma transação do `DjangoConnector` do `procrastinate`), executa `transition_audio_to_pending(item_id, stale_after_minutes=10)` (destrava `pending` obsoleto > 10 min via `audio_requested_at`) e enfileira `{"item_id": Y}` em `tts_jobs` (usando **savepoint interno** para capturar `AlreadyEnqueued` sem abortar a transação); o **HTMX faz polling** em `/audio/status/` até `ready` (ou exibir `audio_error` sanitizado).
  - **Cache miss (instância demo, `DEMO_MODE=true`):** rota de geração não montada / bloqueada (`403`) e interface informa indisponibilidade.

### Modelagem de dados (#26)

| Tabela | Papel | Campos-chave / Restrições / Índices / `ON DELETE` |
|---|---|---|
| `auth_user` *(Django Auth)* | Login e permissões do dono (`RF-07`) | Nativo do Django (`auth_user`, `auth_group`, `auth_permission`) |
| `topics` | Temas curados (`RF-04`, `RF-05`) | `id`, `name` *(UNIQUE)*, `slug` *(UNIQUE)*, `keywords` *(JSONB — máx. 50 termos, 64 chars)* |
| `sources` | Fontes cadastradas (`RF-01`..`03`, `RF-05`) | `id`, `source_type` (`rss\|reddit\|bluesky`), `identifier` *(URL / subreddit / handle normalizado)*, `name`, `language` (`pt-BR\|en`), `fetch_interval_minutes` *(15..10080; defaults 60/720/1440)*, `is_active`, `quarantined_reason` *(nullable)* · **`UNIQUE(source_type, identifier)`** |
| `topic_sources` | Relação N:N `topics ↔ sources` (`PQ-02`) | `topic_id (FK ON DELETE CASCADE)`, `source_id (FK ON DELETE CASCADE)` · **PK composta** |
| `content_items` | Conteúdo unificado (RSS / Reddit / Bluesky) | `id`, `source_id (FK ON DELETE CASCADE)`, `source_type`, `external_id`, `title` *(nullable — Bluesky)*, `url`, `author` *(default `""`)*, `content` *(default `""`)*, `is_html` *(bool, default `False`)*, `language` *(herda `source.language` se ausente)*, `published_at` *(fallback `fetched_at`)*, `score` *(int, nullable)*, `is_seeded` *(bool, default `False` — protegido da purga da demo)*, `metadata (JSONB — inclui `local_images` para limpeza em disco)*, `audio_status` (`none\|pending\|ready\|error`), `audio_requested_at` *(nullable — stale timeout 10 min)*, `audio_path` *(nullable)*, `audio_error` *(nullable, sanitizado)*, `created_at` · **`UNIQUE(source_id, external_id)`** · **Índices:** `(source_type, published_at DESC)`, parcial `(source_type, score DESC) WHERE score IS NOT NULL` |
| `item_topics` | Relação N:N `content_items ↔ topics` | `item_id (FK ON DELETE CASCADE)`, `topic_id (FK ON DELETE CASCADE)` · **PK composta** · **Índice:** `(topic_id, item_id)` |
| `source_runs` + `worker_heartbeat` | Estado atual (1:1 por fonte, criado em `idle` junto com `create_source`) e saúde dos 2 workers (`RF-13`) | `source_id (PK/UNIQUE FK ON DELETE CASCADE)`, `started_at` *(nullable — destrava `running > 15 min`)*, `last_run_at`, `next_run_at`, `status` (`idle\|ok\|error\|running\|quarantined`), `consecutive_failures` *(int)*, `last_error` *(sanitizado/truncado)*; `worker_heartbeat` (`worker_name` PK comparado contra `("ingestion", "tts_jobs")`, `last_seen_at` — inativo > 5 min ou ausente) |
| `procrastinate_*` | Fila de tarefas e agendamento periódico (`ingestion` / `tts_jobs`) | Tabelas nativas gerenciadas pela lib **`procrastinate`** no PostgreSQL (`DjangoConnector`, `SKIP LOCKED`, `queueing_lock` + `lock`, `@app.periodic(queue="ingestion")`, retries/backoff) |

> **Extensão futura (`RF-12` — RAG):** entra apenas uma tabela `content_chunks` com `FK → content_items.id ON DELETE CASCADE` + coluna `embedding vector` (`pgvector`), sem alterar o modelo do MVP.

### Contratos — rotas HTTP/HTMX e fronteiras internas (#26)

#### Rotas HTTP / HTMX (camada de Entrada)

| Grupo | Rotas (`url_name`) | Acesso (Homelab — `LoginRequiredMiddleware`) | Acesso (`DEMO_MODE=true` — allowlist `DemoModeMiddleware`) |
|---|---|---|---|
| **Saúde (`RNF-05`)** | `GET /healthz` (`healthz`, sem expor versão/stack) | Aberto (`@login_not_required`) | Permitido (UptimeRobot) |
| **Auth (`RF-07`)** | `GET/POST /login` (`login`), `POST /logout` (`logout`) | `login` aberto → autentica dono | **Não montado** (`403`) |
| **Leitura (`RF-04`)** | `GET /` (`home`), `GET /topics/<slug>/` (`topic_detail` — `1<=limit<=50` + HTMX), `GET /items/<id>/` (`item_detail`) | Dono autenticado | Permitido (*read-only*) |
| **Imagens WebP** | `GET /media/images/<uuid4>.webp` *(location dedicada no nginx com barra final, `nosniff` + `CSP sandbox`)* | Servido via Tailnet | Servido via HTTPS |
| **TTS (`RF-10`)** | `POST /items/<id>/audio/` (`audio_request` — enfileira `tts_jobs`) | Dono autenticado | **Não montado** (`403`) |
| **TTS Polling / Stream** | `GET /items/<id>/audio/status/` (`audio_status`) · `GET /items/<id>/audio/stream/` (`audio_stream` → `X-Accel-Redirect` `/internal-media/audio/<id>.ogg` + `Content-Type: audio/ogg`) | Dono autenticado | Permitido *(só áudios `ready` do *seed*)* |
| **Curadoria (`RF-05`)** | `GET/POST /manage/topics/...`, `GET/POST /manage/sources/...`, `POST /manage/sources/<id>/unquarantine/` (`source_unquarantine`) *(futuro `RF-06`: `POST /manage/import-csv/`)* | Dono autenticado | **Não montado** (`403`) |
| **Painel Worker (`RF-13`)** | `GET /manage/worker/` *(status das fontes, quarentena/reativar e heartbeat dos 2 workers)* | Dono autenticado | **Não montado** (`403`) |

#### Contratos internos entre camadas (detalhados na Fase 4)
- **`TransactionManager` (`Protocol`):** método factory stateless `atomic() -> AbstractContextManager[None]` injetado na camada de Aplicação (implementado na Infra com `return django.db.transaction.atomic()`, thread-safe e reentrante, mantendo `application/` livre de `import django`).
- **`SourceFetcher` (Adapter de coleta):** recebe `SourceConfig` e devolve `FetchResult` (`items` + `raw_snapshot`). RSS, Reddit (OAuth2) e Bluesky implementam o mesmo contrato; **`FullTextExtractor`** (`trafilatura` em `output_format="html"`) e **`FeedValidator`** isolam extração HTML e validação leve de feed (`RF-05 AC-03`).
- **`SourceRepository` / `TopicRepository` / `ContentRepository` / `SchedulerRepository`:** CRUD de curadoria (`RF-05`), `find_existing_external_ids` (dedup antes de baixar mídia), persistência idempotente, paginação (`1<=limit<=50`) com `ContentSummary`, transição atômica de TTS com stale timeout, quarentena/desquarentena (`next_run_at`, `consecutive_failures=0`, `status=idle`) e status dos 2 workers (`RF-13`).
- **`JobQueue`:** enfileira (`enqueue_ingestion`, `enqueue_tts`) na fila `procrastinate` (`DjangoConnector`, mesma transação + **savepoint interno** capturando `AlreadyEnqueued` de forma idempotente).
- **`AudioGenerator` (TTS):** `synthesize_ogg` via Piper CLI (WAV) + `ffmpeg` (OGG) em `TemporaryDirectory(dir=output_path.parent)` no mesmo volume + `os.replace()` atômico.
- **`ImageRewriter` / `HtmlSanitizer` / `SnapshotStore` / `MediaStore`:** `ImageRewriter` via `http_guard.py` → **`HtmlSanitizer (nh3)`** com `url_relative="pass_through"` + `attribute_filter` em `img[src]` e `a[href]` (anti-mXSS), snapshots fora do container nginx e remoção de arquivos WebP/OGG do disco na purga/exclusão.

## Decisões e racional

| Decisão | Descartou | Motivo |
|---------|-----------|--------|
| Topologia: **App + Worker separados** (web e worker independentes) | Monólito único / serverless | Base de conhecimento vasta (muitas fontes); os jobs de fetch e TTS não podem travar os workers WSGI do site |
| **Arquitetura em 4 camadas** (Entrada → Aplicação → Domínio ← Infraestrutura) + **Adapter Pattern** (`FetchedItem` + `metadata` JSONB) + **DIP** | Lógica/HTTP/ORM misturados em `views.py` ou `models.py` | Isola regras puras e conectores de APIs externas; permite testar parsers e casos de uso sem subir Postgres ou internet e adicionar novas fontes sem mexer na persistência (OCP/DIP) |
| **Agendamento + Fila: `procrastinate` sobre PostgreSQL** (`@app.periodic` + `SKIP LOCKED` + `queueing_lock` + retries/backoff; 2 workers no homelab para isolar `ingestion` e `tts_jobs`) | RabbitMQ (~350–450 MB RAM); Redis; `APScheduler` separado; tabela manual `jobs` | Notebook tem **4 GB RAM DDR3** e volume baixo; `procrastinate` cobre fila **e** agendamento periódico no mesmo Postgres (0 MB de broker extra, remove `APScheduler` redundante), oferece durabilidade ACID e isola `tts_jobs` (`concurrency=1`) de lotes RSS |
| **Mensagem magra (*Thin Message*:** `{"source_id": X}`) + **proteção anti-*Poison Pill*** (retry com backoff até `max_retries` + registro imediato em falhas 429) | Payload gordo com cópia da fonte/XML; `requeue` infinito imediato | Worker sempre lê a fonte atualizada no Postgres (sem *stale data*); limitar tentativas evita loop infinito e registra erros/quarentena para o painel `RF-13` |
| Estado/integridade: **`source_runs` (1:1 por fonte)** + **`worker_heartbeat` (60s; alerta > 5 min)** | Contar só com logs de worker | Permite auditar status, contar `consecutive_failures` para auto-quarentena, recuperar jobs atrasados e alertar worker inativo no painel `RF-13` |
| **Idempotência** no processamento (`UNIQUE(source_id, external_id)` / *upsert*) | Inserção cega | Reprocessamento após queda (*at-least-once*) nunca gera artigos duplicados |
| **Banco único: PostgreSQL** (colunas relacionais + `JSONB` + `pgvector` + tabelas `procrastinate_*`) | MongoDB; broker separado | Domínio relacional (conteúdo→fonte→tema N:N); RAG (`pgvector`) ao lado do texto; custo/backup/RAM enxutos; `score` (int indexado) garante ordenação `top` < 1s (`RNF-09`) e `JSONB` guarda metadados extras |
| **Imagem Postgres:** `pgvector/pgvector:pg16` (embute a extensão `pgvector`) | Imagem oficial `postgres` + instalar extensão à mão | A oficial não traz o `pgvector`; a `pgvector/pgvector` é mantida pelo autor da extensão e acompanha o Postgres — menos setup no deploy |
| **Hosting (`PQ-04`): 2 instâncias isoladas** — **Homelab próprio (notebook 4 GB DDR3 + CasaOS)** para uso pessoal (MVP) + **AWS EC2** para instância demo pública (`RF-08`/`RF-09`, *Depois*) | Hetzner VPS; expor o homelab (CasaOS) diretamente à internet; VM com DMZ no notebook | Uso diário 24/7 a custo zero no CasaOS com zero risco à rede doméstica; AWS EC2 (Free Tier + AWS Budgets) entrega aprendizado prático de AWS e vitrine de portfólio totalmente isolada (*blast radius* = 0 para casa), reaproveitando a mesma imagem Docker (`DEMO_MODE=true`) |
| **Alimentação da instância Demo (AWS): Opção B enxuta** — execução pontual 1x/dia via cron/timer (`docker compose run --rm`, sem worker residente 24/7) para 2–3 fontes públicas **RSS/Bluesky** (sem Reddit na demo por bloqueio de IP da AWS; retenção 7 dias) + áudios pré-gerados no *seed* (sem Piper) | Worker residente 24/7 em 1 GB RAM (risco de OOM); *seed* congelado; exportar do homelab via S3 | Cabe com folga em 1 GB RAM da EC2 (com swap 1–2 GB no EBS + Gunicorn 1 worker `--threads 2`); mantém notícias frescas no portfólio, evita bloqueio 403 do Reddit na AWS e preserva isolamento total do homelab |
| **Restrições de RAM (4 GB DDR3 no CasaOS / 1 GB na EC2):** Gunicorn 2 workers no homelab e 1 worker `--threads 2` na EC2, Piper `concurrency = 1` com modelos ONNX em volume externo, `mem_limit` + swap/zram (em ambos) | Defaults sem limite; embutir modelos ONNX (~200 MB) na imagem Docker compartilhada | Evita *OOM Killer* nos 4 GB DDR3 e na EC2 de 1 GB e mantém a imagem Docker enxuta para a demo |
| **Exposição de rede e HTTPS:** no homelab pessoal, nginx publicado apenas em `127.0.0.1` atrás de **`tailscale serve --https=443`** fixando `X-Forwarded-Proto https` (HTTPS automático `*.ts.net` só na Tailnet, sem expor na LAN); na **EC2 da AWS** (demo), **HTTPS público via nginx + Let's Encrypt** com `X-Forwarded-Proto $scheme` + `SECURE_PROXY_SSL_HEADER` no Django | Abrir portas `80/443` no roteador residencial; HTTP puro no homelab; `$scheme` no homelab (sobrescreve `https` com `http`); `0.0.0.0:80` expondo na LAN | Garante HTTPS/TLS válido e `request.is_secure() == True` em **ambos** os ambientes (`RNF-10`), mantém `SESSION_COOKIE_SECURE=True` uniforme e impede spoofing de header na EC2 |
| **Reverse proxy: nginx** (interno no Docker Compose, com `cap_drop: ALL` e `no-new-privileges`) | Caddy / Traefik | Skill transferível; serve áudio via **`X-Accel-Redirect` + `HTTP Range`** (`/internal-media/audio/`), imagens WebP via `location /media/images/` dedicado (`nosniff` + `CSP sandbox`), sem montar `snapshots/`, e aplica **rate-limit** (`$binary_remote_addr` na EC2; folgado no `127.0.0.1` do homelab) |
| **Firewall/segurança da rede:** no **homelab**, nenhuma porta pública aberta no roteador e nginx restrito a `127.0.0.1` via `tailscale serve` (sem `network_mode: host`, `5432` Postgres sem `ports:` em prod); na **AWS (demo)**, **Security Groups** expondo apenas `80/443` (sem porta 22 — acesso via **AWS SSM**), **IMDSv2 (`HttpTokens=required`, `HopLimit=1`)**, **IAM** mínimo e zero rota de rede para o homelab | Expor portas no roteador; SSH `22` aberto; `network_mode: host` (anula `HopLimit=1`); usar conta root da AWS | Minimiza superfície de ataque nos dois ambientes; isola completamente a rede doméstica da vitrine pública — `RNF-02` |
| **RSS completo + Imagens WebP:** fallback de extração HTML quando o RSS vier truncado; baixar/redimensionar imagens do corpo para **WebP** com **timeout curto e limite de tamanho** e reescrever `src` | Hotlink / só a capa; baixar imagens sem limite de tamanho/tempo | Atende `RF-01` (artigos completos); imagens carregam informação e hotlink quebra; timeout/limite impede que um arquivo gigante trave o worker |
| **Snapshot do feed + *Housekeeping*:** XML cru **gzipado** fora de `/media/` (`/var/lib/feedhub/snapshots/`) com retenção de 7 dias por mtime; tarefa `@app.periodic` no `procrastinate` limpa snapshots expirados (e mantém retenção de 7 dias na demo) | Guardar XML dentro de `/media/`; guardar eternamente; sem rotina de limpeza | Evita exposição acidental de XML cru pelo nginx, comprime ~5–10x e controla uso de disco no homelab e EBS da EC2 |
| **CI/CD: GitHub Actions** — push → lint/test → build Docker → push **GHCR** → homelab (e EC2 demo quando ativa) puxam a mesma imagem (`docker compose pull && up -d`); segredos no **Actions Secrets** | Deploy manual sem build/test automatizado | Automatiza build/qualidade; grátis no GitHub; mesma imagem Docker nos dois ambientes (*12-Factor App*), mudando só variáveis de ambiente (`DEMO_MODE`) |
| **Backend: Django** (server-rendered; auth + ORM + migrations; `/admin/` não montado em produção) — cadeia: `Tailscale (homelab) ou internet/SG (AWS demo) → nginx (reverse proxy) → Gunicorn (WSGI: 2 workers no homelab; 1 worker --threads 2 na EC2) → Django` | FastAPI | Web é CRUD (o I/O pesado já está no worker); auth/ORM/migrations aceleram login+cadastro (`RF-05`/`RF-07`) mantendo CSP estrita `'self'`; deploy Django+nginx+Gunicorn é trilha batida; FastAPI fica para API pura/ML futura |
| **Frontend: monolito — Django templates + HTMX** (sem framework JS separado) | SPA em React/Vue/Next | Coerente com o Django (server-rendered); HTMX cobre interatividade (filtro por tema, polling/player de áudio, painel); evita aprender um segundo framework JS agora |
| **Backup (`RNF-11`):** script com `set -euo pipefail` e `.pgpass` (`chmod 600`) fazendo streaming `pg_dump \| gzip \| rclone rcat` → **Google Drive via `rclone crypt`** (escopo restrito **`drive.file`**, arquivos datados + retenção, sem `/tmp` em claro) | Backup no mesmo disco do homelab; escopo amplo `drive`; dump sem `pipefail` (falha silenciosa); `rclone sync` | `rclone crypt` com `rcat` + `pipefail` + `drive.file` é gratuito (`RNF-07`), evita backups vazios silenciosos, limita impacto se o homelab vazar e garante durabilidade offsite |
| **Observabilidade/logs:** Docker log rotation (`json-file` + `max-size`) + logrotate no nginx; **uptime externo** via **UptimeRobot free** na EC2 demo (quando ativa); **AWS Budgets** (alerta de gasto); **sem Sentry** | Sentry self-host; Uptime Kuma no mesmo host | Monitor **externo** grátis avisa se a demo cair; AWS Budgets protege contra custos inesperados (`RNF-07`); log rotation evita disco cheio; erro/status do worker aparece no painel (`RF-13`, só na instância pessoal) |
| **TTS: Piper + `ffmpeg`** (self-hosted, grátis, leve em CPU, EN + pt-BR; modelos ONNX em volume externo; WAV → OGG atômico via `os.replace()`) — geração **assíncrona em worker dedicado (`--queues=tts_jobs --concurrency=1`)** com validação síncrona de 30k chars, transição atômica `none\|error → pending`, `audio_error` e polling HTMX; na demo (`DEMO_MODE=true`), **não gera sob demanda** | TTS cloud pago; rodar Piper síncrono na View Django; salvar WAV cru (1–2 MB/min); embutir modelos ONNX na imagem | Sem custo (`RNF-07`) e sem chave externa (`RNF-08`); worker dedicado evita que RSS atrase o áudio; OGG via `ffmpeg` economiza ~10x em disco; modelos em volume mantêm imagem leve |
| **Reddit OAuth2 (homelab):** `oauth.reddit.com` (credenciais em env vars `RNF-08`) coletando `/top?t=day` + `/new` (`PQ-06`); **Bluesky:** casa `keywords` apenas contra temas ligados à fonte em `topic_sources` e descarta posts sem match | Chamadas anônimas no Reddit (bloqueadas em IPs da AWS); salvar posts órfãos no Bluesky | OAuth2 evita bloqueios 403/429 no Reddit; restringir Bluesky aos temas da fonte mantém curadoria limpa e previsível |
| **Tabela unificada `content_items` + `metadata (JSONB)`** | 3 tabelas separadas (`rss_articles`, `reddit_discussions`, `bluesky_posts`) | Garante `FOREIGN KEY` única para TTS, Temas e futuro RAG (`pgvector`), mantém idempotência em uma só constraint (`UNIQUE(source_id, external_id)`) e facilita adicionar novas fontes (ex.: YouTube) sem criar tabelas/queries novas (OCP) |
| **Tabela `item_topics` além de `topic_sources`** | Apenas `topic_sources` (vínculo só por fonte) | No Bluesky (`PQ-07`) um mesmo perfil posta sobre vários temas; vincular por item permite casar cada post por palavras-chave na ingestão e fazer 1 query uniforme e rápida na tela do tema (`RNF-09`) |
| **Autenticação nativa do Django (`django.contrib.auth`)** | Criar tabelas de usuário/permissão do zero | Acelera entrega com segurança já auditada (hash de senha, sessões, permissões) |
| **Ações mutáveis/custosas apenas via `POST` (com proteção CSRF do Django)** | Usar `GET` para exclusão ou geração de TTS | `GET` deve ser somente leitura/seguro; `POST` + CSRF protege contra *prefetch*, histórico do navegador e ataques CSRF |

## Perguntas em aberto

Perguntas desta fase — detalhes em [[00-perguntas-em-aberto]]:
- [[00-perguntas-em-aberto|PQ-04]] Onde hospedar + HTTPS/secrets — *Resolvida (Homelab CasaOS + Demo AWS EC2) · secrets em runtime na Fase 7*

Lacunas de infra/DevOps identificadas na revisão (a detalhar na Fase 7):

- **Secrets em runtime (homelab e AWS)** — variáveis de ambiente / arquivo protegido fora do git (ou SSM Parameter Store na AWS).
- **Volumes Docker** — persistência explícita de Postgres, modelos ONNX do Piper (somente homelab), mídia (`/media/` via `X-Accel-Redirect`) e snapshots (`/var/lib/feedhub/snapshots/`).
- **Orçamento de memória (4 GB DDR3 / 1 GB EC2)** — `mem_limit` por container no Docker Compose + swap/zram configurados no homelab **e** swap de 1–2 GB no EBS da EC2 demo.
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
