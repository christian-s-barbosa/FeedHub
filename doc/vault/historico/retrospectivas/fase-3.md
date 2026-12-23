---
tipo: retrospectiva
projeto: FeedHub
fase: 3
data: 2026-12-23
---

# Retrospectiva de aprendizado — Fase 3 — Arquitetura

> Síntese do **aprendizado** da fase (não do projeto — isso fica no doc da fase).

## Conceitos trabalhados
| Conceito | Nível (início → fim) | Evidência |
|----------|----------------------|-----------|
| Isolamento de ambientes e *blast radius* (Homelab + AWS) | Compreender → Avaliar | Propôs separar uso pessoal privado (CasaOS + Tailscale) de instância demo pública; ao confrontar hardware real (4 GB DDR3), descartou VM/DMZ local e escolheu AWS EC2 (Opção B) para aprender segurança em nuvem com *blast radius* = 0 para casa |
| Arquitetura em 4 camadas + DIP + Adapter Pattern | Lembrar → Compreender | No exercício inicial confundiu Entrada/Infra (`3→4`) e Aplicação/Domínio (`1→2`, `B→3`); após o modelo de direção de dependência e exemplo em código (`ingest_source` com `fetcher`/`repo`), classificou corretamente persistência (`A→4`) e absorveu o desacoplamento |
| Modelagem relacional + `JSONB` (tabela unificada + N:N) | Compreender → Avaliar | Sugeriu `JSONB` para campos específicos de cada fonte, identificou tabela associativa N:N (`topic_sources`) e defendeu a tabela unificada `content_items` pelo custo de evolução ao incluir novas fontes (ex.: YouTube — OCP) |
| Filas assíncronas (`Thin Message`, `manual ack`, anti-*Poison Pill*) | Compreender → Analisar | Escolheu mensagem magra (`{"source_id"}`) por trade-offs; identificou sozinho a necessidade de limite de tentativas + registro de erro contra *Poison Pill*; trocou RabbitMQ por fila no Postgres após avaliar o limite de 4 GB DDR3 |
| Adequação de ferramenta ao contexto (custo/hardware) | Compreender → Avaliar | Em `2026_09_04_Progresso.md` defendeu "escolher ferramenta por adequação, não popularidade" e aplicou na prática migrando Hetzner → CasaOS e RabbitMQ → fila no PostgreSQL |

## O que foi aprendido
- **Isolamento Homelab + AWS:** separar rede privada pessoal (Tailscale) de ambiente público descartável (`DEMO_MODE=true` na AWS EC2) zera o risco na rede doméstica e permite praticar AWS (EC2, Security Groups, IAM, Budgets).
- **4 camadas + DIP:** distinguir quem aciona o sistema (**Entrada**), quem coordena o roteiro (**Aplicação**), onde ficam regras puras em memória (**Domínio**) e o que conversa com banco/APIs (**Infraestrutura**), usando injeção de dependência para testar sem banco/rede.
- **Tabela unificada com `JSONB`:** usar `content_items` + `metadata JSONB` + `item_topics` facilita extensibilidade (OCP), TTS e futuro RAG (`pgvector`) sem duplicar tabelas ou quebrar integridade referencial.
- **Resiliência em filas com orçamento enxuto:** par `manual ack` (*at-least-once*) + idempotência (`UNIQUE(source_id, external_id)`), retry com backoff/`max_retries` e fila no próprio Postgres economizando ~350–450 MB em 4 GB DDR3.

## Dificuldades / erros recorrentes
- **Fronteira entre camadas:** inicialmente confundiu Entrada (Views/HTMX) com Infraestrutura e misturou orquestração (**Aplicação**) com regra pura (**Domínio**) — ponto principal para reforçar na Fase 4 e nos testes unitários da Fase 5.
- **Granularidade de jobs na fila:** dúvida momentânea achando que `auto_ack` afetaria só 1 artigo, quando cada mensagem representa 1 fonte inteira (`source_id`).
- **Infraestrutura inicial:** na sessão anterior (`2026_09_04_Progresso.md`), a parte de hosting/infra consumiu mais tempo e gerou atrito com `RNF-07` (free tier), resolvido ao adaptar a arquitetura ao homelab real.

## Lacunas remanescentes
- Consolidar na prática (código + testes unitários com `FakeFetcher`/`FakeRepo`) a separação das 4 camadas (Domínio vs. Aplicação vs. Infraestrutura).
- Praticar segurança HTTP (`POST` + proteção CSRF do Django) e políticas de acesso do `DEMO_MODE=true`.
- Resolver as 3 decisões de design em aberto na Fase 4 (`PQ-03` CSV, `PQ-08` threads Bluesky, `PQ-09` UX de cadastro) e escolher as bibliotecas concretas (fila no Postgres, extração RSS full-text).

## Relação com o projeto
- Fase concluída: [[engenharia-software/03-arquitetura]]
