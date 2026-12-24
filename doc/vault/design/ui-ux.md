---
tipo: design
titulo: UI/UX — FeedHub
data: 2026-12-23
status: validado
---

# Design de UI / UX — FeedHub

> Guia visual e de experiência do usuário para a Fase 5 (Django templates + HTMX).
> Compatível 100% com a CSP estrita (`style-src 'self'`, `script-src 'self'`, `media-src 'self'`, zero CDN, zero CSS/JS inline).

---

## 1. Identidade Visual & Temas

- **Logo oficial:** **Conceito A** — livro aberto minimalista com ondas sutis de RSS/TTS em selo terracota (`doc/vault/design/mockups/logo.svg`, SVG vetorial < 1 KB, reutilizado no header e como favicon).
- **Estilo (Vibe 1 — Editorial Revista & Kindle):**
  - *Masthead* editorial com filete duplo fino, subtítulo *Curadoria Pessoal de Leitura*, *eyebrows* em caixa alta espaçada, cards elevados com faixa lateral sutil por cor de fonte (RSS, Reddit, Bluesky) e coluna de leitura confortável (`max-width: 66ch`, `line-height: 1.75–1.8`).
- **Base CSS:** **PicoCSS (self-hosted)** + `static/css/custom.css` (sem Node.js/npm nem passo de build).
- **Paleta padrão — `Kindle Sépia` (papel amarelado quente):**
  - Fundo da página (`--paper`): `#F4EAD3`
  - Superfície / cards (`--sheet`): `#FCF7EB`
  - Superfície recuada / player (`--recessed`): `#EADFC5`
  - Bordas (`--rule` / `--rule-strong`): `#D9C9A8` / `#BCA882`
  - Tinta principal (`--ink`): `#231C15` · Secundária (`--ink-soft`): `#594B3B` · Metadados (`--ink-muted`): `#7C6B56`
  - Acento terracota (`--accent`): `#94431A` (hover `#733010`)
  - Cores de fonte: RSS `#8F4318` · Reddit `#B54524` · Bluesky `#2B5C7A`
- **Temas alternativos opcionais** (via `data-theme` em CSS variables, preferência salva no browser):
  - `Claro` (`#F7F6F2` / `#FFFFFF` / `#1D5B79`)
  - `Noturno Quente` (`#1B1713` / `#241F19` / `#ECE1CC` / `#DF8648`)
- **Tipografia:**
  - **Leitura / Títulos:** serifada editorial (`"Iowan Old Style", "Palatino Linotype", Georgia, Cambria, serif`)
  - **UI / Menus / Tabelas / Formulários:** sans-serif de sistema (`system-ui, -apple-system, "Segoe UI", sans-serif`)

---

## 2. Mapa das 7 Telas

| # | Tela | Rota | Acesso | Comportamento principal |
|---|---|---|---|---|
| 1 | **Login** | `/login` | Só Homelab | Card centralizado (usuário + senha + mensagem genérica de erro); não montada em `DEMO_MODE=true`. |
| 2 | **Home (Temas)** | `/` | Dono / Demo | Grade de cards de temas com contagem por tipo (RSS/Reddit/Bluesky) e última atualização. Em `DEMO_MODE=true`, exibe banner discreto de *Modo Demo (somente leitura)* e oculta menus de gestão. |
| 3 | **Página do Tema** | `/topics/<slug>/` | Dono / Demo | **Abas HTMX** (`Notícias RSS` · `Reddit` · `Bluesky`), filtro `Recentes` / `Top upvotes` (Reddit), paginação (`1 <= limit <= 50`), estado vazio amigável (`RF-04 AC-03`) e atalho `+ Nova fonte` (`PQ-09`, só dono). |
| 4 | **Leitura + Player TTS** | `/items/<id>/` | Dono / Demo | Leitor editorial (`66ch`), metadados + link externo (`rel="noopener noreferrer"`), corpo HTML sanitizado envolto em `<div hx-disable>` (somente quando `is_html=True`), e bloco de ação/player TTS. |
| 5 | **Gestão de Temas** | `/manage/topics/` | Só Dono | Split formulário + listagem (`name` + `keywords` para Bluesky, editar e excluir via `POST` + CSRF). |
| 6 | **Gestão de Fontes** | `/manage/sources/` | Só Dono | Split formulário + listagem (`source_type`, `identifier`, `language`, `fetch_interval_minutes`, badges `Ativa`/`Quarentena`, checkboxes N:N de temas — `PQ-09`). |
| 7 | **Painel do Worker** | `/manage/worker/` | Só Dono | Cards de saúde dos **2 workers** (`ingestion` e `tts_jobs`, alerta visual se > 5 min sem heartbeat) + tabela `source_runs` com `last_error` sanitizado e botão `Reativar` (`POST /manage/sources/<id>/unquarantine/`). |

*(Telas auxiliares: `404` Tema não encontrado `RF-04 AC-02` e `403` Acesso negado.)*

---

## 3. Player TTS Persistente (HTMX)

- **Navegação sem cortar o áudio:** os links internos usam **`hx-boost="true"`** trocando apenas o `<main>`, enquanto a barra fixa do player no rodapé fica marcada com **`hx-preserve`** — permitindo continuar ouvindo um artigo enquanto navega por outros temas ou artigos.
- **Estados explícitos da UI (`RF-10` + `RF-08 AC-04`):**
  1. `none` (homelab): botão `Gerar áudio (<idioma>)` (`POST /items/<id>/audio/`).
  2. `pending` (homelab): aviso *"Gerando áudio..."* com polling HTMX em `GET /items/<id>/audio/status/`.
  3. `ready` (homelab e demo pré-gerado): player com streaming `HTTP Range` via `GET /items/<id>/audio/stream/` (`X-Accel-Redirect`, `Content-Type: audio/ogg`).
  4. Erro de rede na reprodução (`RF-10 AC-02`): tratado por `static/js/player.js` (`'self'`, sem quebrar a página).
  5. `error` (`RF-10 AC-03`): exibe mensagem sanitizada de `audio_error` (ex.: limite de 30.000 caracteres).
  6. `none` em `DEMO_MODE=true`: texto discreto informando indisponibilidade de geração sob demanda na demo.

---

## 4. Responsividade Mobile-First (`RNF-03`: 320px / 360×640)

- **Zero scroll horizontal** em todas as telas (`<= 680px`).
- **Header não-sticky** no mobile (preserva área de leitura); links de navegação em faixa limpa com toque confortável.
- **Abas da Tela 3:** viram controle segmentado em **3 colunas iguais** (`min-height: 46px`).
- **Tabelas (`manage-topics`, `manage-sources`, `worker-panel`):** no mobile (`<= 680px`), cada `<tr>` vira um **card vertical** com rótulos `data-label` via CSS puro.
- **Alvos de toque:** botões principais e campos de formulário com altura mínima `42–44px` e largura confortável no mobile.

---

## Referência visual

- Logo oficial: `doc/vault/design/mockups/logo.svg`
- Protótipo editorial + player persistente: `doc/vault/design/mockups/vibe-1-editorial.html`
- Telas funcionais mobile-first: `doc/vault/design/mockups/index.html`, `login.html`, `topic-tabs.html`, `article.html`, `manage-topics.html`, `manage-sources.html`, `worker-panel.html`
