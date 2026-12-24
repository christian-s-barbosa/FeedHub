---
tipo: retrospectiva
projeto: FeedHub
fase: 4
data: 2026-12-23
---

# Retrospectiva de aprendizado — Fase 4 — Design de Módulos

> Síntese do **aprendizado** da fase (não do projeto — isso fica no doc da fase).

## Conceitos trabalhados
| Conceito | Nível (início → fim) | Evidência |
|----------|----------------------|-----------|
| Modelagem de ameaças em 4 superfícies (AppSec) | Lembrar → Analisar/Avaliar | Solicitou contexto detalhado de cada vetor (SSRF/redirect, *Command Injection*, `DemoModeMiddleware` *Fail-Closed*, *Decompression Bomb*, `rclone crypt`, `pip-audit`/`gitleaks`); propôs espontaneamente o **Circuit Breaker / Auto-quarentena** para bloquear fontes hostis recorrentes; conduziu 3 rodadas de auditoria adversarial até o `PASS` do Revisor AppSec |
| Estrutura de pacotes Estilo A no Django (DIP em pastas) | Desconhecido → Compreender | Nunca havia trabalhado com Django; compreendeu a separação entre projeto/apps Django (`web/` e `infrastructure/persistence/`) e código Python puro (`domain/` e `application/`), adotando zero `import django` nas camadas centrais (inclusive via `TransactionManager.atomic()` e `demo_mode` injetado) |
| Interfaces OOP (`typing.Protocol` vs `ABC`) e Strategy Pattern | Compreender → Analisar | Pediu contexto técnico (runtime vs type-check e impacto em segurança) antes de escolher `Protocol`; identificou corretamente o risco de *if-hell* e validou `dict[SourceType, SourceFetcher]` (Strategy + OCP) |
| Build vs. Buy em concorrência (`procrastinate` vs fila manual) | Compreender → Avaliar | Optou por `procrastinate` (Opção A) priorizando segurança contra bugs de concorrência (*zombie jobs*, `SIGTERM`, savepoints) e eliminou `APScheduler` redundante |
| Revisão adversarial independente com subagentes | Desconhecido → Aplicar | Sugeriu integrar revisores independentes no fluxo de trabalho e validou na prática como 2 revisores de contexto limpo encontraram bugs críticos reais (re-download de WebPs, `X-Forwarded-Proto` no `tailscale serve`, `nh3` `"pass_through"`, savepoint de `AlreadyEnqueued`) |

## O que foi aprendido
- **Modelagem de ameaças em 4 superfícies:** pensar segurança de ponta a ponta antes do código — conteúdo externo hostil (`ImageRewriter` → `nh3`, `<div hx-disable>`, `http_guard` com IP pinning + bloqueio Tailscale `100.64.0.0/10`), web *Fail-Closed* (allowlist no `DemoModeMiddleware` + `LoginRequiredMiddleware`), EC2/container (SSM sem porta 22, IMDSv2 `HopLimit=1`, `cap_drop: ALL`) e backup/CI (`rclone crypt` + `pip-audit` + `gitleaks`).
- **Estilo A no Django:** encaixar o framework apenas nas bordas (`web/` e `infrastructure/persistence/`), deixando 70% da aplicação em Python puro testável sem subir banco nem servidor.
- **Rigidez de contratos antes do código:** verificar antecipadamente como bibliotecas reais se comportam (`procrastinate` savepoint/conector, `nh3` `"pass_through"`, `DemoModeMiddleware` em `__call__`, `TemporaryDirectory` no mesmo volume).

## Dificuldades / erros recorrentes
- **Primeira experiência com Django:** precisou de contexto sobre como projetos/apps, middlewares, `settings.py` e `manage.py` funcionam — será consolidado na prática na Fase 5.
- **Avaliação de decisões técnicas sem contexto prévio:** postura muito positiva de pedir contexto (`Protocol` vs `ABC`, `PQ-03`, `PQ-09`, superfícies de segurança) em vez de aprovar no escuro.

## Lacunas remanescentes
- Implementar de fato a estrutura Estilo A com `uv` + Django + `domain/` + testes unitários puros na Fase 5.
- Praticar a escrita de testes unitários com fakes (validando o `Protocol` na prática) e configurar `ruff` / `mypy` / `pip-audit` / `gitleaks` no fluxo.

## Relação com o projeto
- Fase concluída: [[engenharia-software/04-design-de-modulos]]
