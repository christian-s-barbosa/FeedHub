---
tipo: estado-atual
escopo: aluno
atualizado: 2026-12-24
---

# Estado atual

> GERADO por `recalcular-estado.py` a partir das observações/avaliações.
> Seções derivadas são recalculadas — não edite. Edite só Metas.

## Estágio global (Dreyfus)
- Competente

## Matriz de habilidades (Bloom)
| Conceito | Nível | Evidência | Última prática |
|----------|-------|-----------|----------------|
| arquitetura-4-camadas-dip | Entender | Confundiu fronteiras Entrada/Infra e Aplicação/Domínio no exercício inicial (3->4, 1->2, B->3); após exemplo em código acertou persistência (A->4), identificou if-hell no Strategy Pattern e adotou Estilo A + Protocol, mas ainda precisa consolidar em código. | 2026-12-24 |
| design-ui-ux-mobile | Avaliar | Detectou lacuna de UI/UX antes da Fase 5, testou o protótipo em 360px apontando acavalamento mobile, escolheu abas HTMX + tema Kindle Sépia e propôs player TTS persistente durante a navegação. | 2026-12-24 |
| filas-transacionais-postgres | Analisar | Dúvida inicial sobre granularidade da mensagem (1 artigo vs 1 fonte no auto_ack), mas identificou sozinho limite de tentativas + registro de erro anti-Poison Pill e trocou RabbitMQ por procrastinate no Postgres avaliando 4 GB DDR3 e segurança em concorrência. | 2026-12-24 |
| isolamento-ambientes | Avaliar | Propôs isolamento físico em 2 instâncias (Homelab CasaOS privado + AWS EC2 demo), descartou DMZ local em 4 GB DDR3 e escolheu Opção B para exercitar segurança AWS com blast radius zero para casa. | 2026-12-24 |
| modelagem-ameacas-appsec | Analisar | Pediu contexto detalhado de cada vetor de ataque, propôs Circuit Breaker / auto-quarentena para fontes hostis e sugeriu validação adversarial por subagentes independentes até PASS do Revisor AppSec. | 2026-12-24 |
| modelagem-jsonb-relacional | Avaliar | Sugeriu JSONB para campos específicos das fontes, acertou tabela associativa N:N (topic_sources) e justificou a tabela unificada content_items pelo custo de evolução ao adicionar novas fontes (OCP). | 2026-12-24 |

## Confiança × competência
| Conceito | Confiança | Competência |
|----------|-----------|-------------|
| arquitetura-4-camadas-dip | baixa | Entender |
| design-ui-ux-mobile | media | Avaliar |
| filas-transacionais-postgres | media | Analisar |
| isolamento-ambientes | media | Avaliar |
| modelagem-ameacas-appsec | media | Analisar |
| modelagem-jsonb-relacional | alta | Avaliar |

## Erros recorrentes
| Conceito | Ocorrências | Última vez |
|----------|-------------|------------|
| arquitetura-4-camadas-dip | 1 | 2026-12-24 |
| filas-transacionais-postgres | 1 | 2026-12-24 |

## Revisão espaçada
| Conceito | Última | Próxima |
|----------|--------|---------|
| arquitetura-4-camadas-dip | 2026-12-24 | 2026-12-27 |
| design-ui-ux-mobile | 2026-12-24 | 2027-01-14 |
| filas-transacionais-postgres | 2026-12-24 | 2026-12-31 |
| isolamento-ambientes | 2026-12-24 | 2027-01-14 |
| modelagem-ameacas-appsec | 2026-12-24 | 2026-12-31 |
| modelagem-jsonb-relacional | 2026-12-24 | 2027-01-14 |

## Lacunas de pré-requisitos
- ...

## Metas
| Meta | Horizonte | Progresso | Status |
|------|-----------|-----------|--------|


