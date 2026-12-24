---
fase: 4
titulo: Design de Módulos
data: 2026-12-23
status: validado
milestone: Fase 4 — Design de Módulos
---

# Fase 4 — Design de Módulos

> **Status:** rascunho | validado
> **Fase:** 4 de 8

## Objetivo

Detalhar a arquitetura da Fase 3 em **estrutura de pacotes/módulos, dependências, tipos de domínio, interfaces OOP (`Protocol`) e responsabilidades de cada camada/caso de uso** — ainda sem código de produção.

## O que já está definido

### Estrutura de pacotes e módulos (Estilo A — por camada)

Organização voltada para manter visível a regra de dependência das **4 camadas (DIP)** — nenhum arquivo em `domain/` ou `application/` pode importar `django`:

```text
src/feedhub/
├── domain/                  # Camada 3 — Python puro (zero import de Django/rede)
│   ├── models.py            # Enums (SourceType, AudioStatus, RunStatus) e @dataclass(frozen=True) de entrada e saída
│   ├── exceptions.py        # Exceções de domínio (DomainError, RateLimitError, TransientFetchError, SecurityViolationError)
│   ├── rules.py             # Regras puras (URL/identifier, extract_plain_text, filtro Bluesky, keywords com \b)
│   └── protocols.py         # Interfaces puras (typing.Protocol)
├── application/             # Camada 2 — Casos de uso (orquestração via contratos)
│   └── use_cases/
│       ├── ingest_source.py       # Coleta, dedup antecipada, mídia (ImageRewriter → nh3), regras, upsert e Circuit Breaker
│       ├── list_topics.py         # Home / lista de temas (GET /)
│       ├── get_topic_feed.py      # Tema e 3 seções paginadas (RF-04)
│       ├── get_item_detail.py     # Leitura completa do item (GET /items/<id>/)
│       ├── request_tts_audio.py   # Valida DEMO_MODE/30k chars, transição atômica com stale timeout e enfileira TTS
│       ├── generate_tts_audio.py  # Consome tts_jobs (extract_plain_text → Piper WAV → ffmpeg OGG atômico)
│       ├── get_audio_access.py    # Status polling + autorização do stream X-Accel-Redirect
│       ├── manage_catalog.py      # CRUD de temas e fontes (RF-05), FeedValidator e unquarantine_source
│       ├── get_worker_status.py   # Painel de status e heartbeat > 5 min dos 2 workers (RF-13)
│       └── cleanup_retention.py   # Limpeza de snapshots (> 7d) e retenção da demo preservando is_seeded=True
├── infrastructure/          # Camada 4 — Adapters de saída (implementam os Protocols)
│   ├── persistence/         # App Django (models.py, migrations/, repositories.py, management/commands/run_demo_cycle.py)
│   ├── fetchers/            # Conectores HTTP (rss.py, reddit.py OAuth2, bluesky.py, fulltext.py, feed_validator.py, http_guard.py)
│   ├── queue/               # Fila + agendamento periódico no Postgres (procrastinate DjangoConnector + @app.periodic)
│   └── media/               # Piper CLI + ffmpeg, ImageRewriter (WebP), HtmlSanitizer (nh3), SnapshotStore, MediaStore
├── web/                     # Camada 1 — Entrada HTTP (Django: settings, urls, views, templates/static HTMX + player.js, DemoModeMiddleware)
└── worker/                  # Camada 1 — Entrada assíncrona (workers procrastinate ingestion/tts_jobs + heartbeat paralelo; cron run_demo_cycle na EC2)
```

### Gerência de dependências e bibliotecas

- **Gerenciador de ambiente e pacotes:** **`uv`** (`pyproject.toml` + `uv.lock`) — builds determinísticos e rápidos no Docker.
- **Bibliotecas e binários principais (Infraestrutura / Entrada):**
  - **Web / Banco:** `Django` (5.1+, com `LoginRequiredMiddleware`; `/admin/` não montado em produção), `psycopg[binary]` (driver Postgres v3), `gunicorn` (WSGI: 2 workers no homelab; 1 worker `--threads 2` na EC2 demo).
  - **Fila e Agendamento:** **`procrastinate`** (fila em PostgreSQL com `DjangoConnector` na mesma transação do ORM via `TransactionManager.atomic()`, `SKIP LOCKED`, `@app.periodic(queue="ingestion")` substituindo `APScheduler`, `queueing_lock` + `lock` com savepoint interno capturando `AlreadyEnqueued` de forma idempotente, `django.db.close_old_connections()` nas tasks sync, filas separadas `ingestion`/`tts_jobs` ambas com `--concurrency=1` no homelab rodando via `app.connector.get_worker_connector()` / `call_command("procrastinate", "worker", ...)`, retries/backoff e desligamento gracioso).
  - **Coleta HTTP / Parsing:** `httpx` + `httpcore` custom `NetworkBackend` (IP pinning preservando TLS SNI/`verify=True`, `http_guard.py` compartilhado entre `fetchers/` e `media/`; usado para RSS, Reddit via **OAuth2** `oauth.reddit.com` e Bluesky), `feedparser` (parse apenas de `raw_bytes`), `trafilatura` (extração `output_format="html", include_images=True, include_links=True` apenas de `html_str` já baixado, `lxml` com `resolve_entities=False, no_network=True`).
  - **Segurança / Mídia / TTS:** `nh3` (`>= 0.3.6`, sanitização HTML anti-XSS em Rust com `url_relative="pass_through"` e `attribute_filter` em `img[src]` e `a[href]`), `Pillow` (`MAX_IMAGE_PIXELS = 16_000_000`, `Image.open(..., formats=["JPEG", "PNG", "WEBP", "GIF"])`, WebP sem EXIF), **CLI `piper` (`piper-tts`)** (TTS neural local EN + pt-BR com **modelos ONNX em volume externo** somente no homelab, fora da imagem Docker) + **`ffmpeg`** (conversão WAV→OGG em `TemporaryDirectory(dir=output_path.parent)`, `shell=False`, `-nostdin`, timeout).

### Camada de Domínio (`domain/`) — tipos, exceções e contratos (`Protocol`)

- **Enums (`StrEnum`):**
  - `SourceType`: `rss`, `reddit`, `bluesky`
  - `AudioStatus`: `none`, `pending`, `ready`, `error`
  - `RunStatus`: `idle`, `ok`, `error`, `running`, `quarantined`
- **Exceções de domínio (`domain/exceptions.py`):**
  - `DomainError` (base), `ValidationError`, `DuplicateEntityError`, `NotFoundError`, `TextTooLongError`, `DemoModeForbiddenError`, `RateLimitError(retry_after: int | None)`, `TransientFetchError`, `SecurityViolationError` *(quarentena imediata sem retry quando a URL da fonte violar `http_guard`)*.
- **Tipos imutáveis (`@dataclass(frozen=True)`):**
  - *Entrada:*
    - `SourceConfig`: `id`, `source_type`, `identifier`, `name`, `language` (`pt-BR` | `en`), `fetch_interval_minutes` *(15..10080)*, `is_active`, `quarantined_reason: str | None`
    - `FetchedItem`: `external_id`, `source_type`, `url`, `author: str` *(fallback `""` na Infra)*, `content: str` *(fallback `""` na Infra)*, `is_html: bool`, `published_at: datetime` *(fallback `fetched_at` na Infra)*, `title: str | None`, `language: str | None`, `score: int | None`, `metadata: Mapping[str, Any]` *(imutável via `MappingProxyType`)*
    - `FetchResult`: `items: tuple[FetchedItem, ...]`, `raw_snapshot: bytes | None`
    - `TopicRule`: `topic_id`, `slug`, `keywords: tuple[str, ...]`
  - *Saída (retornos tipados dos repositórios/casos de uso):*
    - `Topic`: `id`, `name`, `slug`, `keywords: tuple[str, ...]`
    - `ContentSummary`: `id`, `source_type`, `title: str | None`, `excerpt: str` *(sempre via `extract_plain_text`, nunca `|safe`)*, `url`, `author`, `published_at`, `score: int | None`, `audio_status`
    - `ContentItem`: campos de leitura completa (`id`, `source_id`, `source_type`, `title`, `url`, `author`, `content`, `is_html`, `language`, `published_at`, `score`, `is_seeded`, `metadata: Mapping[str, Any]`, `audio_status`, `audio_path`, `audio_error`, `created_at`)
    - `Page[T]`: `items: tuple[T, ...]`, `total: int`, `limit: int`, `offset: int`, `has_next: bool`
    - `SourceRunStatus` / `WorkerHeartbeatStatus` / `WorkerStatusSummary` *(para o painel `RF-13` cobrindo os 2 workers: `ingestion` e `tts_jobs`)*
- **Regras puras (`domain/rules.py`):**
  - `validate_http_url(url: str) -> str` (faz `.strip()`, rejeita `\r\n\t\x00` e aceita apenas `http`/`https`) e `validate_source_identifier(source_type, identifier) -> str` (normaliza `lower()`, remove prefixo `r/`/`@`; valida Reddit `^[a-z0-9_]{2,21}$`, Bluesky handle DNS estrito ou `^did:plc:[a-z2-7]{24}$`, RSS via `validate_http_url`).
  - `extract_plain_text(title: str | None, content: str, is_html: bool) -> str` — remove tags HTML e `\x00` para `ContentSummary.excerpt`, contagem de 30.000 caracteres e envio ao `stdin` do Piper.
  - `is_bluesky_root_post(item: FetchedItem) -> bool` (`RF-03`, `PQ-08`).
  - `match_topics_by_keywords(item: FetchedItem, rules: list[TopicRule]) -> list[int]` — matching literal com normalização de acentos/caixa + `re.escape` + fronteira `\b` (evita ReDoS e falsos positivos em termos curtos como `"ia"`), casando apenas contra temas da fonte (`topic_sources`) e descartando posts sem match.
- **Interfaces (`domain/protocols.py` — todas em `typing.Protocol`, validadas por type-checker na Fase 6):**
  - `TransactionManager` — `atomic() -> AbstractContextManager[None]` *(factory stateless e thread-safe implementado com `return django.db.transaction.atomic()` na Infra; usado via `with self.tx.atomic():`, eliminando `import django` em `application/`)*
  - `SourceFetcher` — `fetch(source: SourceConfig) -> FetchResult`
  - `FullTextExtractor` — `extract_article(url: str) -> str | None` *(baixa via `http_guard` + `trafilatura.extract(..., output_format="html", include_images=True, include_links=True)`)*
  - `FeedValidator` — `validate_rss_url(url: str) -> None` *(probe leve com `http_guard`, timeout `3s`, para `RF-05 AC-03`)*
  - `SourceRepository` — `get_source(source_id)`, `list_sources()`, `create_source(...)` *(cria linha 1:1 inicial com `status=idle` em `source_runs` na mesma transação)*, `update_source(...)`, `delete_source(source_id) -> list[str]` *(retorna mídias para remoção)*, `list_topic_ids_for_source(source_id) -> list[int]`, `quarantine_source(source_id, reason)`, `unquarantine_source(source_id)` *(zera `consecutive_failures=0`, `quarantined_reason=None`, `last_error=None`, `status=idle` e recalcula `next_run_at = now`)*
  - `TopicRepository` — `list_topics() -> list[Topic]`, `get_topic_by_slug(slug) -> Topic | None`, `create_topic(...)`, `update_topic(...)`, `delete_topic(...)`, `list_topic_rules_for_source(source_id) -> list[TopicRule]`
  - `ContentRepository` — `find_existing_external_ids(source_id, external_ids) -> set[str]`, `upsert_items(source_id, items, topic_links: Mapping[str, Sequence[int]]) -> int`, `list_by_topic(slug, section, sort, limit=20, offset=0) -> Page[ContentSummary]` *(entrada validada `1 <= limit <= 50`, `offset >= 0`)*, `get_item(item_id) -> ContentItem | None`, `transition_audio_to_pending(item_id, stale_after_minutes=10) -> bool`, `set_audio_ready(item_id, path)`, `set_audio_error(item_id, error)`, `delete_older_than(cutoff, preserve_seeded=True) -> list[str]` *(retorna caminhos WebP/OGG para limpeza em disco)*
  - `SchedulerRepository` — `list_due_sources(now, stale_running_minutes=15) -> list[SourceConfig]` *(checa `started_at < now - 15 min`)*, `mark_running(source_id, started_at)`, `record_run(source_id, status, error, next_run_at: datetime | None = None, increment_failures=False)` *(limpa `started_at=None`; mantém `next_run_at` inalterado quando `None` em retries intermediários)*, `update_heartbeat(worker_name, now)`, `get_worker_status_summary(expected_workers=("ingestion", "tts_jobs"), stale_after_minutes=5) -> WorkerStatusSummary`
  - `JobQueue` — `enqueue_ingestion(source_id: int)`, `enqueue_tts(item_id: int)` *(mesma transação via `DjangoConnector`, envolvendo `.defer(queueing_lock=..., lock=...)` num **savepoint interno** `with transaction.atomic():` dentro de `try/except AlreadyEnqueued` para nunca abortar a transação externa no Postgres)*
  - `AudioGenerator` — `synthesize_ogg(text: str, language: str, output_path: Path) -> Path`
  - `ImageRewriter` — `download_and_rewrite(html: str, base_url: str) -> tuple[str, list[str]]` *(baixa **todas** as imagens via `http_guard.py`, descarta sub-recurso malicioso sem quarentenar a fonte, remove `<img>` externas não convertidas e retorna `local_images`)*
  - `HtmlSanitizer` — `sanitize(html: str) -> str` *(usa `nh3` com `url_relative="pass_through"` e `attribute_filter` em `img[src]` e `a[href]` — sempre executado **após** `ImageRewriter`)*
  - `SnapshotStore` — `save_gzip(source_id: int, timestamp: datetime, raw_bytes: bytes)`, `purge_older_than(days: int)`
  - `MediaStore` — `delete_files(paths: Sequence[str]) -> int` *(remove WebPs e OGGs órfãos do disco)*

### Camada de Aplicação (`application/`) — casos de uso

1. **`IngestSourceUseCase`:** recebe `fetchers: dict[SourceType, SourceFetcher]` (**Strategy Pattern**), `fulltext_extractor`, `source_repo`, `topic_repo`, `content_repo`, `scheduler_repo`, `image_rewriter`, `html_sanitizer`, `snapshot_store` e `tx: TransactionManager`. `execute(source_id, is_final_attempt: bool = True)`: carrega fonte → `mark_running` → coleta (`FetchResult`) → grava snapshot gzip → filtro barato Bluesky (`is_bluesky_root_post`) → **dedup antecipada (`find_existing_external_ids`, máx. 50 novos/rodada, teto 3 min)** → extração full-text (RSS truncado) → se `is_html`: **`ImageRewriter` primeiro → `HtmlSanitizer (nh3)` por último** → regras de domínio (Bluesky Opção B; `language` herdado) → `upsert_items` → `record_run` (recalculando `next_run_at`). Em `SecurityViolationError` na URL da fonte, quarentena imediata via `tx` sem retry; em `RateLimitError`/`TransientFetchError`, registra erro sanitizado, incrementa `consecutive_failures` só se `is_final_attempt=True` (quarentena ao bater 5) e relança (no `run_demo_cycle`, o comando captura por fonte em `try/except`).
2. **`ListTopicsUseCase` / `GetTopicFeedUseCase` / `GetItemDetailUseCase`:** cobrem `GET /`, `GET /topics/<slug>/` (`1 <= limit <= 50`, `offset >= 0`, `ContentSummary`, whitelist de `?sort=`) e `GET /items/<id>/` (`RF-04`).
3. **`RequestTtsAudioUseCase` / `GetAudioAccessUseCase`:** recebem `demo_mode: bool` e `tx: TransactionManager` injetados (zero `import django.conf.settings` em `application/`). Bloqueia geração em `demo_mode=True`; chama `extract_plain_text` e valida **sincronamente** teto de 30.000 chars (`RF-10 AC-03`); dentro de `with tx.atomic():`, chama `transition_audio_to_pending(item_id, stale_after_minutes=10)` e `job_queue.enqueue_tts(item_id)` (savepoint interno capturando `AlreadyEnqueued`). `GetAudioAccessUseCase` atende `/audio/status/` e valida acesso/basename estrito `^[0-9]+\.ogg$` para o `X-Accel-Redirect` (`Content-Type: audio/ogg`).
4. **`GenerateTtsAudioUseCase`:** consome `tts_jobs` (worker dedicado `concurrency = 1`), chama `extract_plain_text` + `AudioGenerator.synthesize_ogg` (em `TemporaryDirectory(dir=output_path.parent)` no `finally` + `os.replace()`) e grava `set_audio_ready` ou `set_audio_error` sanitizado (`RF-10`).
5. **`ManageCatalogUseCase`:** recebe `tx: TransactionManager`, `source_repo`, `topic_repo`, `feed_validator` e `media_store` (`RF-05`). Valida `identifier`/`15 <= fetch_interval_minutes <= 10080`, executa `FeedValidator` (probe `3s` via `http_guard`), remove mídias via `MediaStore` ao excluir fonte e expõe `unquarantine_source` (`POST /manage/sources/<id>/unquarantine/`).
6. **`GetWorkerStatusUseCase`:** lê `source_runs` e compara `worker_heartbeat` contra o par fixo esperado **`("ingestion", "tts_jobs")`** (disparando alerta de inativo se qualquer um estiver ausente ou > 5 min sem sinal — `RF-13`).
7. **`CleanupRetentionUseCase`:** recebe `demo_mode: bool`, `snapshot_store`, `content_repo` e `media_store`. Chama `snapshot_store.purge_older_than(7)` e, em `demo_mode=True`, remove itens antigos via `content_repo.delete_older_than(cutoff, preserve_seeded=True)` + apaga WebPs/OGGs retornados via `media_store.delete_files(...)`.

### Segurança e Modelagem de Ameaças (4 superfícies)

#### 1. Conteúdo externo hostil (RSS / Reddit / Bluesky → Worker e Browser)
- **Anti-XSS e anti-mXSS (`ImageRewriter` → `nh3` + `item.url` + `<div hx-disable>`):**
  - Ordem obrigatória em itens `is_html=True`: **`ImageRewriter` roda primeiro** (removendo qualquer `<img>` externa não convertida) e **`HtmlSanitizer (nh3)` é sempre a última etapa** antes de salvar no Postgres (evita mXSS).
  - `nh3` (`>= 0.3.6`) configurado com **allowlist mínima explícita** (sem `style`, `data-*`, `hx-*`, `srcset`, `<form>`, `<svg>`, `<math>`; `url_schemes={"http", "https"}`; `url_relative="pass_through"`; `attribute_filter` restringindo `img[src]` estritamente a `^/media/images/[0-9a-f-]{36}\.webp$` e exigindo `http://`/`https://` em `a[href]`; `link_rel="noopener noreferrer"`).
  - `content_items.is_html` (default `False`): no template Django, `|safe` só é aplicado dentro de `{% if item.is_html %}` envolto em **`<div hx-disable>...</div>`**; `is_html=False` (Reddit/Bluesky), `title` e `author` ficam sempre sob auto-escape.
  - `validate_http_url` normaliza (`.strip()`), rejeita caracteres de controle (`\r\n\t\x00`) e aceita **exclusivamente `http`/`https`** em `FetchedItem.url`.
- **Anti-SSRF endurecido (`http_guard.py`):**
  - Resolve DNS **uma única vez** (`socket.getaddrinfo`, IPv4 + IPv6) e faz **IP pinning via `httpcore.NetworkBackend` customizado** (preservando TLS SNI e `verify=True` — evita *DNS Rebinding / TOCTOU*).
  - Rejeita se **qualquer** IP retornado falhar `ip.is_global and not (is_private | is_loopback | is_link_local | is_multicast | is_reserved | is_unspecified)`, desembrulhando `ipv4_mapped`, `sixtofour` e `teredo`, além de denylist explícito para **`100.64.0.0/10` (CGNAT do Tailscale)**, `0.0.0.0/8`, `64:ff9b::/96`, `64:ff9b:1::/48`, `fc00::/7` e `fe80::/10`.
  - Restringe portas a `{80, 443}`, rejeita `userinfo@host`, `trust_env=False` no `httpx`, redirect manual (máx. 3 saltos) revalidando IP e removendo `Authorization`/`Cookie` ao trocar origem.
  - **Regra obrigatória de biblioteca:** **nunca** passar URL para `feedparser.parse()` ou `trafilatura.fetch_url()`; baixar bytes exclusivamente via `http_guard.py` e chamar apenas `feedparser.parse(raw_bytes)` e `trafilatura.extract(html_str)` (`lxml` com `resolve_entities=False, no_network=True`).
- **Anti-*Decompression Bomb*, anti-amplificação e limites concretos:**
  - Contar bytes **já descomprimidos** durante streaming (`iter_bytes()`, sem confiar em `Content-Length`), com teto de `5 MB` (feed/HTML/imagem), **máx. 50 itens novos por execução**, teto total de `3 min` por fonte, máx. `10` imagens por artigo e timeouts curtos (`connect=5s`, `read=10s`).
  - Fixar **`Image.MAX_IMAGE_PIXELS = 16_000_000`** (~64 MB RGBA) no `Pillow`, passar `formats=["JPEG", "PNG", "WEBP", "GIF"]` direto em `Image.open(..., formats=...)` (1º frame no GIF) e re-encode para WebP removendo EXIF.
- **Anti-*Path Traversal*, isolamento de snapshots, `/media/images/` e `X-Accel-Redirect`:**
  - Nomes gerados internamente: imagens em `/media/images/<uuid4>.webp` (servidas por `location /media/images/` com barra final em `location` e `alias` — evitando *off-by-slash traversal* — nunca `/media/` raiz, com `nosniff` e `CSP: default-src 'none'; sandbox`), áudios em `/internal-media/audio/<item_id>.ogg` (`internal;` no nginx, servidos só por `GET /items/<id>/audio/stream/` via **`X-Accel-Redirect`** com **`Content-Type: audio/ogg`** explícito, validando auth/`DEMO_MODE`, `audio_status == 'ready'` e basename estrito `^[0-9]+\.ogg$`).
  - Snapshots XML crus gravados em `/var/lib/feedhub/snapshots/` e **montados somente no container `worker`** (nunca no `nginx`).
- **Circuit Breaker / Auto-quarentena de fontes:** `SecurityViolationError` na **URL da própria fonte** coloca a fonte em quarentena imediata (sem retry); violação em sub-recurso/imagem de um item descarta apenas o sub-recurso com aviso; erros transitórios só incrementam `consecutive_failures` 1x por rodada esgotada (`is_final_attempt=True`), entrando em quarentena após 5 rodadas seguidas (`sources.is_active=False` + `quarantined_reason` + `source_runs.status='quarantined'` na mesma transação). `source_runs.last_error` é sanitizado e truncado (máx. ~400 chars, sem query strings, tokens ou tracebacks).
- **Headers HTTP & HTMX seguro:** servir `htmx.min.js` e `player.js` localmente (`'self'`, sem CDN), configurar `<meta name="htmx-config" content='{"allowEval": false, "allowScriptTags": false, "includeIndicatorStyles": false}'>` e aplicar CSP estrita (`default-src 'self'; media-src 'self'; img-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: strict-origin-when-cross-origin`.

#### 2. Aplicação Web, Django e `DEMO_MODE`
- **`DEMO_MODE` estritamente *Fail-Closed* (obrigatório no boot + Allowlist):**
  - `os.environ["DEMO_MODE"]` e `os.environ["SECRET_KEY"]` são **obrigatórios sem default** (`DEMO_MODE` aceita apenas `"true"`/`"false"` case-insensitive; levanta `ImproperlyConfigured` no boot se ausente ou inválido).
  - Quando `DEMO_MODE=true`: `LoginRequiredMiddleware` **não** é incluído; `/manage/`, `/login`, `/logout`, `/items/<id>/audio/` **nem são montados** no `urls.py`; `DemoModeMiddleware` (posicionado **após** `CommonMiddleware` para respeitar `APPEND_SLASH`) rejeita métodos fora de `GET`/`HEAD` imediatamente (`403`) e valida dentro do **`__call__`** a **allowlist de `url_name`** via `try: match = resolve(request.path_info)` / `except Resolver404:` → `403` (logando `path`/`User-Agent` sanitizados apenas em `stdout`, nunca `INSERT` no Postgres); EC2 demo executa apenas `run_demo_cycle` (sem fila `tts_jobs`).
  - Quando `DEMO_MODE=false` (homelab): `DemoModeMiddleware` **não** é incluído; **`LoginRequiredMiddleware`** (Django 5.1+) protege todas as rotas, liberando apenas `login` e `healthz` com `@login_not_required`.
  - `/admin/` **não é montado em produção** (nem no homelab nem na demo), mantendo CSP estrita `'self'` e menor superfície.
- **Hardening Django & HTTPS nos dois ambientes (`RNF-10`):** `DEBUG = False`, `ALLOWED_HOSTS` estrito, `CSRF_TRUSTED_ORIGINS` explícito, **`SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`**, `POST` + CSRF, cookies `HttpOnly`, `SameSite='Lax'` e `Secure=True` sempre ativos. No nginx: **EC2** redireciona porta `80 → 301 https` (exceto `/.well-known/acme-challenge/`), fixa `proxy_set_header X-Forwarded-Proto $scheme;` + `Strict-Transport-Security` (pós-TLS) + rate-limit por `$binary_remote_addr`; **homelab** (`127.0.0.1` atrás de `tailscale serve --https=443`) fixa `proxy_set_header X-Forwarded-Proto https;` (sem rate-limit restritivo no `127.0.0.1`).
- **Validação de `identifier`, paginação, ordenação e CSV (`RF-04`/`RF-05`/`RF-06`):** `validate_source_identifier` (normalizado `lower()` + strip `r/`/`@`; Reddit `^[a-z0-9_]{2,21}$`, Bluesky handle DNS ou `^did:plc:[a-z2-7]{24}$`, RSS via `validate_http_url`), `15 <= fetch_interval_minutes <= 10080` tanto no CRUD `RF-05` quanto no CSV `RF-06`, `params={}` no `httpx`, paginação travada em **`1 <= limit <= 50`** e `offset >= 0`, ordenação (`?sort=`) por **whitelist fixa**; no CSV: apenas validação sintática de URL no upload (sem DNS/HTTP síncrono em 500 linhas), teto `1 MB` / 500 linhas, `csv.field_size_limit(4096)` e neutralização de fórmulas (`=`, `+`, `-`, `@`, `\t`, `\r`) em exports futuros.
- **Anti-*Command Injection* e robustez no Piper TTS (`AudioGenerator`):** `extract_plain_text` antes do envio; `subprocess` com `shell=False`, texto via **`stdin`**, teto de 30.000 chars (`RF-10 AC-03`), **`timeout=120s`**, modelo por **dicionário fixo `MODEL_BY_LANG`**, execução dentro de **`tempfile.TemporaryDirectory(dir=output_path.parent)` em `finally`** (mesmo volume Docker → evita `EXDEV` e WAVs órfãos) + **`os.replace()` atômico**, `audio_error` sanitizado, `ffmpeg` com `shell=False`, `-nostdin`, `timeout` e transição atômica com `audio_requested_at` (stale timeout 10 min) na mesma transação via `TransactionManager`.

#### 3. Container & AWS EC2 (Instância Demo Pública)
- **Zero porta SSH (`22`) aberta:** Security Group da EC2 expõe **apenas `80` e `443`**; acesso administrativo exclusivamente via **AWS Systems Manager (SSM Session Manager)** (e deploy CI via **GitHub OIDC** restrito a `repo:christian-s-barbosa/FeedHub:ref:refs/heads/main` + ARN da EC2 demo, sem chaves IAM estáticas).
- **IMDSv2 travado + IAM mínimo:** exigir **`HttpTokens=required` e `HttpPutResponseHopLimit=1`** na EC2 e **proibir explicitamente `network_mode: host`** (garante que containers em rede bridge fiquem bloqueados para `169.254.169.254`) + IAM Role mínimo (apenas SSM).
- **Hardening de containers Docker:** `USER appuser` no `Dockerfile`; **`security_opt: ["no-new-privileges:true"]`** e **`cap_drop: ["ALL"]`** em `web`, `worker` **e `nginx`** (`nginx-unprivileged` ou `cap_add` mínimo); `postgres` sem `ports:` em produção; nunca montar `/var/run/docker.sock` nem `/var/lib/feedhub/snapshots/` no `nginx`.

#### 4. Backups, Dependências e Segredos (`RNF-08` / `RNF-11`)
- **Backup criptografado em streaming (`rclone crypt`):** script com **`set -euo pipefail`** e `.pgpass` (`chmod 600`), pipeline direto sem `/tmp` (`pg_dump | gzip | rclone rcat crypt:backups/feedhub_YYYY-MM-DD.sql.gz`), escopo OAuth restrito **`drive.file`** no Google Drive, verificação de erro/tamanho, retenção por data (nunca `rclone sync`), `chmod 600` no `rclone.conf`, chave/salt guardados fora do Drive/Git e restauração testada na Fase 7.
- **Auditoria de dependências e segredos no CI (Fase 6):** `uv.lock` versionado + **`pip-audit`** (em PRs e agendamento semanal contra CVEs) + **`gitleaks`** (no `pre-commit` local e no GitHub Actions) + nunca logar `SECRET_KEY`, senhas ou tokens.

### Decisões de design fechadas (`PQ-03`, `PQ-08`, `PQ-09`)

- **Esquema do CSV (`PQ-03`, `RF-06` — *Depois*):** 1 par `tema + fonte` por linha com cabeçalho obrigatório `topic_name,source_type,identifier,source_name,language,fetch_interval_minutes`. Cria o tema se não existir, reaproveita a fonte se já existir (idempotente, apenas adiciona vínculo em `topic_sources`) e devolve relatório de sucessos + erros por linha.
- **Threads no Bluesky (`PQ-08`, `RF-03`):** no MVP coleta apenas a postagem inicial (sem respostas); evolução futura opcional para concatenar auto-respostas do próprio autor mantendo respostas de terceiros descartadas.
- **Interface de cadastro (`PQ-09`, `RF-05`):** telas separadas para **Temas** (`/manage/topics/`, nome + keywords) e **Fontes** (`/manage/sources/`, dados da fonte + checkboxes de temas para refletir N:N), com botão-atalho `+ Nova fonte` dentro da página de cada tema já pré-selecionando o tema atual.

## Decisões e racional

| Decisão | Descartou | Motivo |
|---|---|---|
| **Estrutura de pacotes Estilo A (por camada)** com `infrastructure/persistence/` como app Django | Apps Django misturando views/models/lógica | Deixa visível a regra de 4 camadas (DIP): zero `import django` em `domain/` e `application/` (inclusive transações via `TransactionManager` e `demo_mode` injetado); mantém `manage.py migrate` 100% nativo |
| **Gerenciador `uv`** (`pyproject.toml` + `uv.lock`) | `pip + requirements.txt`; `poetry` | Padrão moderno de Python, lock determinístico e build Docker muito mais rápido |
| **Fila e agendamento no Postgres com `procrastinate`** (`@app.periodic`, 2 workers no homelab, cron pontual na EC2) | `APScheduler` separado; tabela manual `jobs`; worker residente 24/7 na EC2 de 1 GB RAM | Elimina biblioteca e processo redundantes (`APScheduler`), evita OOM na EC2 de 1 GB (com swap + Gunicorn 1 worker `--threads 2`), isola `tts_jobs` (`concurrency = 1`) de lotes RSS e traz `queueing_lock` + desligamento gracioso |
| **Separação de `HtmlSanitizer`, `ImageRewriter` e `SnapshotStore` + `FetchedItem` com `Mapping` imutável e `is_html`** | `MediaProcessor` acumulando sanitização + download; `metadata: dict` mutável | Mantém responsabilidade única (SRP), evita aplicar HTML sanitizer em texto puro (Reddit/Bluesky) e preserva imutabilidade real no domínio |
| **Bluesky (`PQ-07`): casar `keywords` contra temas da fonte (`topic_sources`) e descartar sem match; Reddit OAuth2 no homelab (sem Reddit na demo AWS)** | Casar contra todos os temas; chamadas anônimas no Reddit na AWS | Mantém curadoria previsível no Bluesky sem posts órfãos e evita bloqueio 403/429 do Reddit nos IPs da AWS EC2 |
| **Interfaces com `typing.Protocol`** + `@dataclass(frozen=True)` | `abc.ABC` em todos os contratos; `dict` solto | Contratos puros sem acoplamento por herança (ideal para DIP e fakes em testes), checados estaticamente por type-checker na Fase 6; dataclasses imutáveis evitam mutações acidentais |
| **Strategy Pattern** (`dict[SourceType, SourceFetcher]`) no `IngestSourceUseCase` | `if/elif` por tipo de fonte dentro do caso de uso | Elimina *if-hell* e aplica OCP: adicionar nova fonte (ex.: YouTube) não altera o caso de uso |
| **Modelagem de ameaças em 4 superfícies** (`nh3` + `item.url` + `<div hx-disable>`, `http_guard` com DNS/IP pinning + bloqueio `100.64.0.0/10`, `MAX_IMAGE_PIXELS=16M`, snapshots fora de `/media/` + `X-Accel-Redirect`, Circuit Breaker, `DemoModeMiddleware` em **allowlist** + `LoginRequiredMiddleware`, `tailscale serve --https=443`, Piper `shell=False`/`stdin`/timeout/`os.replace`, SSM + IMDSv2 `HopLimit=1` + `cap_drop: ALL`, `rclone rcat` crypt, `pip-audit` + `gitleaks`) | Blocklist (*Fail-Open*); `follow_redirects=True` cego; nginx servindo `/media/` sem auth; HTTP puro no homelab; `shell=True`; SSH aberto; dump em `/tmp` sem criptografia | Aplica **Defesa em Profundidade** e **Fail-Closed** fechando os vetores críticos levantados na auditoria adversarial AppSec sem over-engineering corporativo |
| **CSV com 1 par `tema + fonte` por linha (`PQ-03`)** | 2 CSVs separados; temas concatenados com `;` numa célula | Mais simples de editar/validar linha a linha e gerar relatório de erros (`RF-06 AC-02`), mantendo importação idempotente para N:N |
| **Cadastro separado de Temas e Fontes + atalho contextual (`PQ-09`)** | Tela única de Tema + Fontes acopladas | Reflete naturalmente a relação N:N (`PQ-02`) e facilita editar uma fonte sem mexer nos temas, sem perder praticidade |

## Perguntas em aberto

Perguntas desta fase — detalhes em [[00-perguntas-em-aberto]]:
- [[00-perguntas-em-aberto|PQ-03]] Esquema/validação do CSV — *Resolvida*
- [[00-perguntas-em-aberto|PQ-08]] Interações no BlueSky (threads/fio) — *Resolvida*
- [[00-perguntas-em-aberto|PQ-09]] Interface de Cadastro (Tema e Fonte) — *Resolvida*

## Definição de pronto (fase concluída)

- [x] Estrutura de pacotes/módulos e gerência de dependências definidas
- [x] Tipos de domínio, regras puras e interfaces (`Protocol`) detalhados
- [x] Responsabilidades dos casos de uso e defesas de segurança definidas
- [x] Perguntas de design (`PQ-03`, `PQ-08`, `PQ-09`) resolvidas

## Próximos passos

Desenvolvimento (Fase 5): inicializar o projeto com `uv` + estrutura `src/feedhub/` e implementar cada feature seguindo o *Fluxo por Feature (spec-first)*.

## Navegação

← Anterior: [[03-arquitetura|Fase 3 — Arquitetura]] | Próxima: [[05-desenvolvimento|Fase 5 — Desenvolvimento]] →
