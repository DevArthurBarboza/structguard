# Status do produto — StructGuard

**Data:** 24/12/2026 · **Estágio:** PoC funcional (0.0.1), pré-alfa.  
**Fonte:** código e resultados locais da PoC, PRD e especificação técnica.  
**Visibilidade pretendida:** repositório público; publicação no NPM ainda não autorizada.

## Evidência disponível

A PoC já implementa as principais etapas do pipeline. No experimento anterior, os 256 testes passaram, incluindo 240 fixtures sintéticas. O modo safe aceitou 120 casos esperados e rejeitou 120 casos rejeitáveis; não houve falso aceite observado. Esses resultados são específicos do corpus sintético e não demonstram segurança universal nem desempenho em produção.

## Qualidade e critérios de entrega

| Prioridade | Trabalho restante | Critério de aceite |
|---|---|---|
| P0 | Revisar extração e scanner; corpus holdout independente, fuzzing, números extremos, Unicode, entradas ambíguas | Sem falso aceite crítico no novo corpus; regressões documentadas |
| P0 | Alinhar API à especificação | Erros estáveis, limites configuráveis, diagnóstico sanitizado, histórico de tentativas e códigos de exaustão |
| P0 | Revisar recovery | Testar erros de callback, cancelamento, timeout, descarte de status fatal, não repetição de efeitos |
| P0 | Distribuição | Exports, declarações TypeScript, ESM/CJS, peers e runtime Node 22/24; testar tarball em consumidor novo |
| P0 | Segurança e dependências | Revisar dependências/licenças, limites de recurso, schemas confiáveis, riscos numéricos, secrets e documentação de limitações |
| P0 | CI | Build/typecheck/test em Node 22/24; falhas bloqueiam release |
| P0 | Comparação verificável | Corpus independente, baseline manual com mesma política, opções conservadoras dos concorrentes; p95 de payloads maiores e memória |
| P0 | Documentação de adoção | README inglês com quickstart, exemplos, API, política de reparação, SECURITY e CONTRIBUTING |
| P0 | Aprovação de release | Validar nome NPM, aprovar licença (MIT proposta), tag/release e publicação mediante autorização |
| P1 | Pilotos de integração | Pelo menos 3 integrações independentes, feedback de DX |
| P2 | Streaming, CLI, fallback entre provedores | RFC separado; não bloquear 0.1.0 |

## Estimativa preliminar de trabalho restante (um desenvolvedor)

- Hardening do core e recuperação: 3–5 dias úteis.
- Testes independentes, benchmark e segurança: 3–5 dias úteis.
- Empacotamento, CI e documentação: 2–4 dias úteis.
- Revisão final, licença e publicação: 1–2 dias úteis.

Total aproximado: 9–16 dias úteis de foco, sem incluir espera por feedback externo. Incerteza alta antes da revisão independente. Não confundir disponibilidade do protótipo com prontidão para produção.

## Estratégia

Publicar o código como work in progress pode ser útil para portfólio e colaboração. Não anunciar maturidade de produção. A primeira versão distribuível deve ser 0.1.0 experimental, com as garantias e limites explicitamente documentados. A release está condicionada aos critérios P0.

## Atualização — candidato 0.1.0-beta.1

- Implementação: limites configuráveis, extração mais conservadora, rejeição de arredondamento fracionário para inteiro, envelopes e transformações inválidos, diagnósticos sem paths dinâmicos, histórico de tentativas e exaustão.
- Testes locais: 268 testes, incluindo 1.000 pares determinísticos de JSON válido/truncado. Corpus de produção e holdout independente continuam pendentes.
- Empacotamento: exports ESM/CJS, declarations, dependência Ajv e peer Zod opcional. Benchmarks não integram o pacote publicado.
- Licença MIT adicionada; CI e publish manual configurados no código. Publicação requer autenticação/ownership no NPM e CI verificada.
- A versão é beta, não uma promessa de estabilidade de produção. Ainda não há auditoria independente, benchmark completo de payloads maiores, nem validação real com modelos de IA.
