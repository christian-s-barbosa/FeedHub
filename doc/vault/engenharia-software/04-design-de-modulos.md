---
fase: 4
titulo: Design de Módulos
data: 2026-12-23
status: rascunho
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
│   ├── models.py            # Enums (SourceType, AudioStatus) e @dataclass(frozen=True)
│   ├── rules.py             # Regras puras (filtro de respostas Bluesky, casamento por keywords)
│   └── protocols.py         # Interfaces puras (typing.Protocol)
├── application/             # Camada 2 — Casos de uso (orquestração via contratos)
│   └── use_cases/
│       ├── ingest_source.py
│       ├── get_topic_feed.py
│       ├── request_tts_audio.py
│       └── cleanup_retention.py
├── infrastructure/          # Camada 4 — Adapters de saída (implementam os Protocols)
│   ├── persistence/         # App Django (models.py, migrations/, admin.py, repositories.py)
│   ├── fetchers/            # Conectores HTTP (rss.py, reddit.py, bluesky.py, http_guard.py)
│   ├── queue/               # Fila de jobs no Postgres (procrastinate)
│   └── media/               # Piper TTS, sanitização HTML (nh3), rewriter WebP, snapshots gzip
├── web/                     # Camada 1 — Entrada HTTP (projeto Django: settings, urls, views, templates HTMX, middleware DEMO_MODE)
└── worker/                  # Camada 1 — Entrada assíncrona (worker procrastinate + APScheduler)
```

### Gerência de dependências e bibliotecas

- **Gerenciador de ambiente e pacotes:** **`uv`** (`pyproject.toml` + `uv.lock`) — builds determinísticos e rápidos no Docker.
- **Bibliotecas principais (Infraestrutura / Entrada):**
  - **Web / Banco:** `Django`, `psycopg[binary]` (driver Postgres v3), `gunicorn` (WSGI, 2 workers).
  - **Fila / Agendamento:** `procrastinate` (fila em PostgreSQL com `SKIP LOCKED`, filas `ingestion`/`tts_jobs`, `concurrency = 1`, retries/backoff, desligamento gracioso e integração Django) + `APScheduler`.
  - **Coleta HTTP / Parsing:** `httpx` (cliente HTTP moderno com timeouts explícitos; usado direto para RSS, Reddit e Bluesky sem SDKs pesados), `feedparser` (RSS/Atom), `trafilatura` (extração de artigo completo HTML quando o RSS vier truncado).
  - **Segurança / Mídia / TTS:** `nh3` (sanitização HTML anti-XSS em Rust), `Pillow` (redimensionamento e conversão WebP), `piper-tts` (TTS neural local EN + pt-BR).

### Camada de Domínio (`domain/`) — tipos e contratos (`Protocol`)

- **Enums (`StrEnum`):**
  - `SourceType`: `rss`, `reddit`, `bluesky`
  - `AudioStatus`: `none`, `pending`, `ready`, `error`
- **Tipos imutáveis (`@dataclass(frozen=True)`):**
  - `SourceConfig`: `id`, `source_type`, `identifier`, `name`, `language` (`pt-BR` | `en`), `fetch_interval_minutes`, `is_active`
  - `FetchedItem`: `external_id`, `source_type`, `url`, `author`, `content`, `published_at`, `title: str | None`, `language: str | None`, `metadata: dict[str, Any]`
  - `TopicRule`: `topic_id`, `slug`, `keywords: tuple[str, ...]`
- **Regras puras (`domain/rules.py`):**
  - `is_bluesky_root_post(item: FetchedItem) -> bool` — garante que apenas postagens iniciais entrem (`RF-03`, `PQ-08`).
  - `match_topics_by_keywords(item: FetchedItem, rules: list[TopicRule]) -> list[int]` — liga posts do Bluesky a temas pelas palavras-chave (`PQ-07`).
- **Interfaces (`domain/protocols.py` — todas em `typing.Protocol`, validadas por type-checker na Fase 6):**
  - `SourceFetcher` — `fetch(source: SourceConfig) -> list[FetchedItem]`
  - `ContentRepository` — `upsert_items(...)`, `list_by_topic(...)`, `get_item(...)`, `set_audio_status(...)`
  - `SchedulerRepository` — `list_due_sources(...)`, `record_run(...)`, `update_heartbeat(...)`
  - `JobQueue` — `enqueue_ingestion(source_id: int)`, `enqueue_tts(item_id: int)`
  - `AudioGenerator` — `synthesize(text: str, language: str, output_path: Path) -> Path`
  - `MediaProcessor` — `sanitize_and_rewrite_html(html: str, base_url: str) -> str`

### Camada de Aplicação (`application/`) — casos de uso

1. **`IngestSourceUseCase`:** recebe `fetchers: dict[SourceType, SourceFetcher]` (**Strategy Pattern** — elimina *if-hell* e permite adicionar novas fontes sem editar o caso de uso), `content_repo`, `scheduler_repo` e `media_processor`. Orquestra coleta → sanitização/mídia → regras de domínio → persistência idempotente → registro em `source_runs`.
2. **`GetTopicFeedUseCase`:** consulta tema e retorna as 3 seções filtradas/ordenadas (`RF-04`).
3. **`RequestTtsAudioUseCase`:** bloqueia se `DEMO_MODE=true`; verifica `AudioStatus` (anti-clique duplo); marca `PENDING` e enfileira em `tts_jobs` via `JobQueue` (`RF-10`).
4. **`CleanupRetentionUseCase`:** remove snapshots XML gzipados > 7 dias e, na instância demo, mantém retenção de 7 dias de artigos/mídias.

### Segurança aplicada no design (`infrastructure/`)

- **Anti-XSS em conteúdo externo (`RF-01`):** todo HTML coletado via RSS/extração passa pelo sanitizador **`nh3`** (removendo `<script>`, `<iframe>`, atributos `on*`) antes de ser salvo/exibido; nunca renderizar HTML cru de terceiros com `|safe`.
- **Anti-SSRF nos conectores e rewriter de imagens (`http_guard.py`):** valida esquema `http`/`https` e bloqueia requisições para IPs privados/loopback/link-local (especialmente `169.254.169.254` na AWS EC2, somado ao **IMDSv2** obrigatório na instância).
- **Anti-CSRF e `DEMO_MODE` (`web/`):** todas as ações mutáveis e disparo de TTS usam `POST` com proteção CSRF do Django; middleware/decorator de `DEMO_MODE=true` bloqueia rotas de escrita, login administrativo, geração de TTS e painel `RF-13`.

### Decisões de design fechadas (`PQ-03`, `PQ-08`, `PQ-09`)

- **Esquema do CSV (`PQ-03`, `RF-06` — *Depois*):** 1 par `tema + fonte` por linha com cabeçalho obrigatório `topic_name,source_type,identifier,source_name,language,fetch_interval_minutes`. Cria o tema se não existir, reaproveita a fonte se já existir (idempotente, apenas adiciona vínculo em `topic_sources`) e devolve relatório de sucessos + erros por linha.
- **Threads no Bluesky (`PQ-08`, `RF-03`):** no MVP coleta apenas a postagem inicial (sem respostas); evolução futura opcional para concatenar auto-respostas do próprio autor mantendo respostas de terceiros descartadas.
- **Interface de cadastro (`PQ-09`, `RF-05`):** telas separadas para **Temas** (`/manage/topics/`, nome + keywords) e **Fontes** (`/manage/sources/`, dados da fonte + checkboxes de temas para refletir N:N), com botão-atalho `+ Nova fonte` dentro da página de cada tema já pré-selecionando o tema atual.

## Decisões e racional

| Decisão | Descartou | Motivo |
|---|---|---|
| **Estrutura de pacotes Estilo A (por camada)** com `infrastructure/persistence/` como app Django | Apps Django misturando views/models/lógica | Deixa visível a regra de 4 camadas (DIP): zero `import django` em `domain/` e `application/`; mantém `manage.py migrate` e admin 100% nativos |
| **Gerenciador `uv`** (`pyproject.toml` + `uv.lock`) | `pip + requirements.txt`; `poetry` | Padrão moderno de Python, lock determinístico e build Docker muito mais rápido |
| **Fila em Postgres com `procrastinate`** (Opção A) | Escrever `PostgresJobQueue` própria na mão (Opção B) | Mais seguro contra bugs sutis de concorrência (*zombie jobs*, `SIGTERM`, reconexão); já usa `SKIP LOCKED`, suporta filas separadas (`ingestion`/`tts_jobs`), `concurrency = 1` e integração Django |
| **Interfaces com `typing.Protocol`** + `@dataclass(frozen=True)` | `abc.ABC` em todos os contratos; `dict` solto | Contratos puros sem acoplamento por herança (ideal para DIP e fakes em testes), checados estaticamente por type-checker na Fase 6; dataclasses imutáveis evitam mutações acidentais |
| **Strategy Pattern** (`dict[SourceType, SourceFetcher]`) no `IngestSourceUseCase` | `if/elif` por tipo de fonte dentro do caso de uso | Elimina *if-hell* e aplica OCP: adicionar nova fonte (ex.: YouTube) não altera o caso de uso |
| **Sanitização HTML com `nh3` + guarda anti-SSRF (`http_guard.py`)** | Renderizar HTML cru (`|safe`); baixar URLs sem validação de IP | Protege sessão do dono contra XSS em feeds externos e protege rede local / metadados AWS EC2 (`169.254.169.254`) contra SSRF |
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
