---
fase: 3
titulo: Arquitetura
data: 2026-09-02
status: rascunho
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
- **Backend web:** Django (server-rendered, admin + auth + ORM) servido por Gunicorn (WSGI) atrás de nginx.
- **Frontend:** Django templates + HTMX (sem SPA JS separada).
- **Ingestão assíncrona:** Worker separado + `APScheduler` (agendamento) + RabbitMQ (fila com `ack`/redelivery) + tabela de scheduler/heartbeat no Postgres.
- **Banco de dados:** PostgreSQL único (`pgvector/pgvector:pg16` — relacional + `JSONB` + `pgvector`).
- **Mídia & TTS:** Piper (self-hosted, EN + pt-BR, áudio cacheado e servido com HTTP Range; visitante no modo demo só reproduz áudios cacheados) + image fetcher/rewriter (WebP local).
- **Infraestrutura (2 instâncias isoladas, mesma imagem Docker):**
  - **Pessoal (MVP):** homelab próprio (**notebook + CasaOS**, Docker Compose), **100% privado via Tailscale Tailnet** (sem portas abertas na internet), backup offsite via `pg_dump` → **Google Drive (`rclone`)**.
  - **Demo de Portfólio (Depois — `RF-08`/`RF-09`):** **AWS EC2** isolada (sem acesso ao homelab), rodando leve com `DEMO_MODE=true` (Django + banco de exemplo + áudios pré-gerados, sem RabbitMQ/Worker/Piper), protegida por Security Groups + IAM + rate-limit no nginx + alerta de custo no **AWS Budgets**.
- **CI/CD:** GitHub Actions (lint/test → build Docker → push GHCR → deploy).

> **Falta fechar nesta fase:** camadas e fluxos (`#25`, `#28`, `#29`) e modelagem de dados/contratos (`#26`).

## Decisões e racional

| Decisão | Descartou | Motivo |
|---------|-----------|--------|
| Topologia: **App + Worker separados** (web e worker independentes) | Monólito único / serverless | Base de conhecimento vasta (muitas fontes); os jobs de fetch não podem travar o site |
| Agendamento: **`APScheduler`/beat** (decide *quando*) **+ RabbitMQ** (processa via fila, com `ack`/redelivery) | Só agendador embutido, sem fila | Separa o "quando" do "como processa sem perder/travar"; RabbitMQ (o usuário domina) garante robustez de entrega |
| Estado/integridade: **tabela de scheduler** no banco (last run, status) + **heartbeat do worker** | Contar só com o broker | Permite auditar e **recuperar jobs atrasados** ("deveria ter rodado e não rodou") |
| **Idempotência** no processamento | — | Redelivery do RabbitMQ não gera duplicado (buscar fonte já existente = atualizar) |
| **Banco único: PostgreSQL** (colunas relacionais + `JSONB` pro documento + `pgvector` pro RAG) | MongoDB (documento em banco separado) | Domínio relacional (conteúdo→fonte→tema N:N); RAG (pgvector) ao lado do texto; custo/backup simples (um banco só); JSONB dá a flexibilidade de documento sem segundo banco |
| **Imagem Postgres:** `pgvector/pgvector:pg16` (embute a extensão `pgvector`) | Imagem oficial `postgres` + instalar extensão à mão | A oficial não traz o `pgvector`; a `pgvector/pgvector` é mantida pelo autor da extensão e acompanha o Postgres — menos setup no deploy |
| **Hosting (`PQ-04`): 2 instâncias isoladas** — **Homelab próprio (notebook + CasaOS)** para uso pessoal (MVP) + **AWS EC2** para instância demo pública (`RF-08`/`RF-09`, *Depois*) | Hetzner VPS; expor o homelab (CasaOS) diretamente à internet; VM com DMZ no notebook | Uso diário 24/7 a custo zero no CasaOS com zero risco à rede doméstica; AWS EC2 (Free Tier + AWS Budgets) entrega aprendizado prático de AWS e vitrine de portfólio totalmente isolada (*blast radius* = 0 para casa), reaproveitando a mesma imagem Docker (`DEMO_MODE=true`) |
| **Exposição de rede e HTTPS:** **Tailscale Tailnet** (privado, WireGuard) no homelab pessoal; **HTTPS público via nginx + Let's Encrypt** (ou proxy/certificado na borda) apenas na **EC2 da AWS** quando a demo subir | Abrir portas `80/443` no roteador residencial; expor CasaOS na internet | Homelab nunca recebe tráfego público (evita CGNAT e riscos na rede local); na AWS aprende-se TLS/HTTPS e Security Groups em ambiente descartável e isolado (`RNF-10`) |
| **Reverse proxy: nginx** (interno no Docker Compose) | Caddy / Traefik | Skill transferível; serve áudio cacheado com HTTP Range (`PQ-11`), arquivos estáticos/WebP e aplica **rate-limit** na instância demo (`PQ-10`) |
| **Firewall/segurança da rede:** no **homelab**, nenhuma porta pública aberta no roteador + acesso somente via LAN/Tailnet (`5432` Postgres e `5672/15672` RabbitMQ internos ao Docker); na **AWS (demo)**, **Security Groups** expondo apenas `80/443`, **IAM** com menor privilégio (sem root) e zero rota de rede para o homelab | Expor portas no roteador; usar conta root da AWS | Minimiza superfície de ataque nos dois ambientes; isola completamente a rede doméstica da vitrine pública — `RNF-02` |
| **Imagens:** baixar/armazenar as **imagens do corpo do artigo** (não só a capa), **redimensionadas (WebP)**, com o `src` reescrito para a versão local (image fetcher/rewriter) | Hotlink / só a capa | Imagens carregam informação (tabelas, gráficos, mensagens); hotlink quebra (bloqueio/CORS); uso pessoal |
| **Snapshot do feed:** XML cru **gzipado**, com **retenção limitada** (N dias, ex. 7), só para depurar/reprocessar | Guardar XML cru sem compressão/eternamente | XML comprime bem (gzip ~5–10x); retenção controla o uso de disco no homelab |
| **CI/CD: GitHub Actions** — push → lint/test → build Docker → push **GHCR** → homelab (e EC2 demo quando ativa) puxam a mesma imagem (`docker compose pull && up -d`); segredos no **Actions Secrets** | Deploy manual sem build/test automatizado | Automatiza build/qualidade; grátis no GitHub; mesma imagem Docker nos dois ambientes (*12-Factor App*), mudando só variáveis de ambiente (`DEMO_MODE`) |
| **Backend: Django** (server-rendered; admin + auth + ORM) — cadeia: `Tailscale (homelab) ou internet/SG (AWS demo) → nginx (reverse proxy) → Gunicorn (WSGI) → Django` | FastAPI | Web é CRUD (o I/O pesado já está no worker); admin/auth aceleram login+cadastro (`RF-05`/`RF-07`); deploy Django+nginx+Gunicorn é trilha batida; FastAPI fica para API pura/ML futura |
| **Frontend: monolito — Django templates + HTMX** (sem framework JS separado) | SPA em React/Vue/Next | Coerente com o Django (server-rendered); HTMX cobre interatividade (filtro por tema, player de áudio, painel); evita aprender um segundo framework JS agora |
| **Backup (`RNF-11`):** `pg_dump` agendado (compactado) → **Google Drive via `rclone`** (fora do homelab) | Backup no mesmo disco do homelab; Hetzner Storage Box pago | Backup na mesma máquina morre junto; Google Drive via `rclone` é gratuito (`RNF-07`), automatizável e garante durabilidade offsite |
| **Observabilidade/logs:** Docker log rotation (`json-file` + `max-size`) + logrotate no nginx; **uptime externo** via **UptimeRobot free** na EC2 demo (quando ativa); **AWS Budgets** (alerta de gasto); **sem Sentry** | Sentry self-host; Uptime Kuma no mesmo host | Monitor **externo** grátis avisa se a demo cair; AWS Budgets protege contra custos inesperados (`RNF-07`); log rotation evita disco cheio; erro/status do worker aparece no painel (`RF-13`, só na instância pessoal) |
| **TTS: Piper** (self-hosted, grátis, leve em CPU) — gera áudio em **EN e pt-BR** na instância pessoal; na instância demo (`DEMO_MODE=true`), **não roda geração sob demanda** (reproduz apenas áudios pré-gerados/cacheados) | TTS cloud pago (OpenAI/ElevenLabs); Kokoro (pt-BR fraco hoje); liberar geração na demo | Sem custo por uso (`RNF-07`); sem chave de API externa (`RNF-08`); roda leve em CPU no homelab; travar geração na demo evita DoS de CPU e mantém a EC2 leve (`PQ-10`) |

## Perguntas em aberto

Perguntas desta fase — detalhes em [[00-perguntas-em-aberto]]:
- [[00-perguntas-em-aberto|PQ-04]] Onde hospedar + HTTPS/secrets — *Resolvida (Homelab CasaOS + Demo AWS EC2) · secrets em runtime na Fase 7*

Lacunas de infra/DevOps identificadas na revisão (a detalhar na Fase 7):

- **Secrets em runtime (homelab e AWS)** — variáveis de ambiente / arquivo protegido fora do git (ou SSM Parameter Store na AWS).
- **Volumes Docker** — persistência explícita de Postgres, RabbitMQ e mídia (áudio TTS + imagens WebP).
- **Política de reinício** — `restart: unless-stopped` nos containers (resiliência a queda de energia no homelab).
- **Migrations no deploy** — entrypoint roda `migrate` antes de subir o web.
- **AWS Budgets + IAM** — criar usuário IAM não-root e alerta de billing (ex.: US$ 1) antes de subir a EC2 demo.

## Definição de pronto (fase concluída)

- [x] Stack definida e justificada
- [ ] Camadas e fluxos desenhados
- [ ] Modelo de dados e contratos esboçados

## Próximos passos

Design de módulos (Fase 4): detalhar tipos, responsabilidades e interfaces.

## Navegação

← Anterior: [[02-especificacao|Fase 2 — Especificação]] | Próxima: [[04-design-de-modulos|Fase 4 — Design de Módulos]] →
