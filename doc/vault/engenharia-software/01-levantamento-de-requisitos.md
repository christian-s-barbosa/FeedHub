---
fase: 1
titulo: Levantamento de Requisitos
data: 2026-09-02
status: validado
milestone: Fase 1 — Levantamento de Requisitos (#1)
---

# Fase 1 — Levantamento de Requisitos

> **Status:** rascunho | validado
> **Fase:** 1 de 8

## Kanban

| Card | Título | Status |
|------|--------|--------|
| #1 | Fase 1: Levantar requisitos funcionais (RF) | Done |
| #4 | Fase 1: Levantar requisitos não funcionais (RNF) | Done |
| #2 | Fase 1: Responder perguntas em aberto | Done |
| #3 | Fase 1: Validar doc de requisitos | Done |
| #6 | Fase 1 — Levantamento de Requisitos (épico) | Milestone are done |

## Objetivo

Entender o que o FeedHub precisa fazer: agregar, organizado por **temas**,
informação de três fontes distintas (notícias via RSS, discussões via Reddit e
posts via Bluesky), para **uso pessoal** e demonstração no **portfólio** — e
separar o essencial (MVP) do secundário.

## O que já está definido

### Requisitos Funcionais (RF)

| ID    | Requisito                                                                                                      | Prioridade |
| ----- | -------------------------------------------------------------------------------------------------------------- | ---------- |
| RF-01 | Agregar notícias via RSS de fontes curadas (artigos completos)                                                 | MVP        |
| RF-02 | Buscar discussões do Reddit relacionadas aos temas                                                             | MVP        |
| RF-03 | Listar postagens iniciais de perfis seguidos no Bluesky (sem respostas)                                        | MVP        |
| RF-04 | Organizar por temas; cada tema exibe as 3 seções filtradas (notícias / discussões / posts)                     | MVP        |
| RF-05 | Cadastrar tema e fonte individualmente, pela interface                                                         | MVP        |
| RF-06 | Cadastrar temas/fontes em massa via CSV                                                                        | Depois     |
| RF-07 | Login do dono (acesso + edição de temas/fontes)                                                                | MVP        |
| RF-08 | Modo demo público read-only em instância isolada (`DEMO_MODE=true`: banco de demonstração, sem edição, sem painel do worker e sem disparar geração de TTS) | Depois |
| RF-09 | Publicar a instância demo em acesso público na AWS (EC2) para portfólio, mantendo a instância pessoal 100% privada no homelab | Depois |
| RF-10 | Ouvir os textos como áudio: TTS gerado no backend + player próprio dentro do app/site                          | MVP        |
| RF-12 | Busca semântica via banco vetorial + embeddings (RAG) — detalhar quando for implementado | Depois |
| RF-13 | Painel de status do agendador/worker (fontes processadas, última execução, erros, heartbeat) | MVP |

### Requisitos Não Funcionais (RNF)

| ID | Requisito | Tipo | Prioridade |
|----|-----------|------|------------|
| RNF-01 | Conteúdo atualizável por fonte (campo dinâmico). Padrão: Bluesky a cada 1h, Reddit a cada 1 dia, RSS manhã e noite | Desempenho/Frescura | MVP |
| RNF-02 | Controle de acesso e isolamento: instância pessoal 100% privada via Tailscale + login do dono; instância demo (`DEMO_MODE=true`) isolada na AWS sem acesso ao homelab, bloqueando escrita, painel `RF-13` e geração de TTS | Segurança | MVP |
| RNF-03 | Interface responsiva (adapta-se ao mobile) | Usabilidade | MVP |
| RNF-04 | *(Descartado — substituído pela instância demo isolada read-only em `RF-08`/`RNF-02`)* | Segurança | — |
| RNF-05 | Disponibilidade contínua no homelab (*best-effort* conforme energia/internet residencial, containers com `restart: unless-stopped`); instância demo monitorada na AWS quando ativa | Disponibilidade | MVP |
| RNF-07 | Custo dentro do limite gratuito: uso diário custo zero no homelab + Google Drive; instância demo no Free Tier da AWS com alerta de custo (AWS Budgets) | Custo | MVP |
| RNF-08 | Segurança de segredos: tokens e chaves de API nunca versionados, nem expostos no front-end ou em logs/respostas; geridos via variáveis de ambiente / secrets do hosting | Segurança | MVP |
| RNF-09 | Desempenho: página/tema carrega em < 2s; busca/consulta retorna em < 1s (valores a confirmar) | Desempenho | MVP |
| RNF-10 | Segurança: todo tráfego via HTTPS/TLS (nunca HTTP puro), tanto no homelab (`tailscale serve`) quanto na instância demo | Segurança | MVP |
| RNF-11 | Durabilidade: a curadoria (temas/fontes/associações) tem backup/export periódico | Durabilidade | MVP |

## Decisões e racional

| Decisão | Descartou | Motivo |
|---------|-----------|--------|
| Frente social via Bluesky | X (Twitter) e Threads | API pública/gratuita (AT Protocol); X é paga e Threads é restrita à aprovação da Meta |
| Organização por temas, com 3 seções separadas | Timeline única misturando tudo | Evita confusão entre tipos diferentes de conteúdo |
| Isolamento em 2 instâncias: pessoal privada no homelab (CasaOS + Tailscale) + demo pública somente leitura (`DEMO_MODE=true`) em AWS EC2 | Expor o homelab diretamente à internet; token temporário (`RF-08` original) | Zera o *blast radius* na rede doméstica (notebook com CasaOS não fica exposto), elimina gestão de tokens, permite praticar AWS no portfólio e mantém a demo leve |
| Homelab privado no MVP + publicação da demo na AWS no *Depois* | VPS paga desde o início | Custo zero no uso diário (`RNF-07`), foco total em Python/OOP no MVP e uso consciente do Free Tier da AWS só quando o app estiver pronto |
| Vínculo tema ↔ fonte: N:N (uma fonte serve a vários temas) | 1:N (fonte pertence a um só tema) | Flexibilidade: o mesmo site/perfil/subreddit alimenta vários temas |

## Perguntas em aberto

Perguntas desta fase — detalhes em [[00-perguntas-em-aberto]]:
- [[00-perguntas-em-aberto|PQ-01]] Frequência de atualização — *Resolvida*
- [[00-perguntas-em-aberto|PQ-02]] Vínculo tema ↔ fonte — *Resolvida*
- [[00-perguntas-em-aberto|PQ-03]] Esquema/validação do CSV — *Resolvida*
- [[00-perguntas-em-aberto|PQ-04]] Onde hospedar + HTTPS/secrets — *Resolvida (Homelab CasaOS + Demo AWS EC2)*
- [[00-perguntas-em-aberto|PQ-05]] Duração/UX do token — *Descartada*

## Definição de pronto (fase concluída)

- [x] Requisitos RF e RNF listados e priorizados (MVP definido)
- [x] Perguntas em aberto — as de requisito respondidas; as técnicas adiadas para as fases seguintes

## Próximos passos

Especificação (Fase 2): transformar cada RF em critérios de aceite mensuráveis e
cada RNF em uma medida verificável.

## Navegação

→ Próxima: [[02-especificacao|Fase 2 — Especificação]]
