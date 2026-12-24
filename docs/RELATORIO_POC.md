# Relatório de execução — StructGuard PoC

**Data:** 24/12/2026 · **Versão:** 0.0.1 experimental · **Status:** testes locais concluídos; não publicado.

## 1. Objetivo
Validar a hipótese D2 do PRD: uma política fail-closed integrada pode preservar reparos simples sem aceitar respostas que deveriam ser rejeitadas. O protótipo implementa a API mínima de validação local, não o MVP completo.

## 2. Ambiente e método
- Node 24.24.0, TypeScript 7.1.2, Ajv 8.20.0, Zod 4.6.7, jsonrepair 3.15.0, llm-json-repair 0.1.11. Versões fixadas em package-lock.json.
- 240 fixtures sintéticas (50 válidas, 35 extrações, 35 vírgulas finais, 30 truncadas/ambíguas, 30 schema, 25 status, 35 adversariais); 120 aceites esperados e 120 rejeições. Um schema de produto, não três como proposto no plano completo.
- 16 testes adicionais de casos de borda, tipos, adapter, regras, retries e cancelamento: 256 testes passaram; 0 falharam.
- Baselines reais instalados. Toolcall-guard falhou com HTTP 404 no NPM; sem resultado. Instructor/AI SDK/BAML/Guardrails não medidos.
- Para comparações, Ajv e Zod representam o mesmo schema simples, mas diferenças de implementação podem afetar resultados. No modo nativo, funções textuais recebem somente o texto, pois não recebem envelope. No modo paritário, o mesmo filtro externo rejeita envelopes com status não completo antes de chamar cada método.
- Latência exploratória local: 240 warmups e 2.400 operações por método em processo único, pré-compilação de schema; casos pequenos, sem isolamento, sem repetir cinco execuções. p95 não comprova meta de payload 10 KiB.

## 3. Resultados observados

A = aceites corretos (de 120); R = rejeições corretas (de 120); FA = falsos aceites; FR = falsos rejeites; valor incorreto = aceite com dado diferente do oráculo (zero em todos os casos). O resultado é condicionado à política de integridade proposta, não uma afirmação de defeito nos concorrentes.

### 3.1. APIs nativas (status não fornecido aos baselines de texto)

| Método | A | R | FA | FR | p95 local (ms) |
|---|---:|---:|---:|---:|---:|
| parse+ajv | 50 | 75 | 45 | 70 | 0.00279 |
| jsonrepair+ajv | 103 | 65 | 55 | 17 | 0.00581 |
| llm-json-repair+zod | 120 | 50 | 70 | 0 | 0.00595 |
| structguard-strict | 50 | 120 | 0 | 70 | 0.00585 |
| structguard-safe | 120 | 120 | 0 | 0 | 0.00536 |

### 3.2. Comparação com filtro de status externo igual para todos

| Método | A | R | FA | FR | p95 local (ms) |
|---|---:|---:|---:|---:|---:|
| parse+ajv | 50 | 100 | 20 | 70 | 0.00235 |
| jsonrepair+ajv | 103 | 90 | 30 | 17 | 0.00452 |
| llm-json-repair+zod | 120 | 75 | 45 | 0 | 0.00401 |
| structguard-strict | 50 | 120 | 0 | 70 | 0.00424 |
| structguard-safe | 120 | 120 | 0 | 0 | 0.00460 |

### 3.3. De onde vêm os falsos aceites após filtro de status

| Método | Truncamento/ambiguidade (30) | Adversarial (35) | Total |
|---|---:|---:|---:|
| parse+ajv | 0 | 20 | 20 |
| jsonrepair+ajv | 10 | 20 | 30 |
| llm-json-repair+zod | 30 | 15 | 45 |
| structguard-strict | 0 | 0 | 0 |
| structguard-safe | 0 | 0 | 0 |

## 4. Interpretação
- StructGuard safe aceitou corretamente os 120 casos recuperáveis/validáveis e rejeitou os 120 casos que a política exige rejeitar. Strict aceitou 50 de 120, como esperado para modo sem recuperação.
- llm-json-repair também recuperou 120/120, mas aceitou 45 casos rejeitáveis mesmo com filtro de status externo. Isso é compatível com sua estratégia permissiva de reparação; a vantagem aqui é política de integridade, não capacidade de extrair/reparar.
- jsonrepair+Ajv aceitou 103/120 válidos/recuperáveis e 30 rejeitáveis após filtro. JSON.parse+Ajv aceitou 50/120 e 20 rejeitáveis (por exemplo duplicatas e perda de representação numérica).
- Os casos foram construídos para a política proposta, são repetitivos, sem holdout e não estimam frequência real de falhas. Não há evidência de superioridade universal, segurança garantida ou economia de custos reais. A comparação precisa incluir baselines conservadores equivalentes e opções avançadas dos concorrentes.

## 5. O que está implementado
- createGuard, validate, status tipado e adapter Anthropic de mensagem final.
- Pré-validação gramatical limitada, rejeição de duplicatas (inclusive escape), chaves perigosas, números inseguros, truncamento e limites.
- Extração conservadora de cerca única ou prosa simples; reparo de vírgula final opt-in com intervalos rastreáveis.
- Ajv/Zod, regras síncronas, rejeição de transformações e dados congelados.
- Callback de recuperação: 0 retries padrão, limite 3, timeout e AbortSignal, sem rede própria.

## 6. Desvios e limitações do PRD/SPEC
- Scanner recursivo com profundidade limitada em vez de iterativo; validação gramatical duplicada pelo JSON.parse; sem auditoria de complexidade.
- API reduzida: limites fixos, sem history, sem diagnóstico detalhado de Ajv/Zod ou erro específico de exaustão e sem helper de instrução textual.
- Extração aceita apenas prosa restrita; outros padrões de ambiguidade ainda precisam de corpus independente.
- Validação síncrona não é preemptível; timeout do orquestrador não garante cancelamento físico de servidor.
- Não garante exatidão decimal, segurança de execução de código confiável, suporte a todos os schemas ou ausência universal de falsos aceites.
- Somente Node 24 testado, sem ESM/CJS dual package, fuzz completo, cobertura de branches, segurança/licenças e benchmarks de payload grande. Nenhum modelo real chamado.

## 7. Recomendação / próximos passos
1. GO condicional para próximo spike, não para release: estabelecer holdout independente mais diverso e realizar revisão do scanner e testes por propriedades.
2. Adicionar baseline de composição manual segura e testar as opções de reparação mais restritivas dos concorrentes; investigar toolcall-guard por fonte autorizada.
3. Alinhar API à SPEC: limites configuráveis, histórico, códigos stable, sanitização de paths, DSL de recuperação, segurança de números e testes de status.
4. Medir desempenho em payloads grandes, memória, custo de compilação e pacote; validar Node 22/24 e integração por desenvolvedores.
5. Solicitar autorização antes de criar repositório, escolher licença definitiva ou publicar pacote.

## 8. Reprodução
Extrair structguard-poc.zip. No diretório structguard-poc, executar npm ci --ignore-scripts, npm test e npm run bench. O arquivo out/bench.json inclui os resultados por caso e categoria; out/corpus.json inclui o oráculo. O projeto não exige credenciais e está marcado private.
