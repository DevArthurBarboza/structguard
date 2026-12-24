# PRD — StructGuard (nome provisório)

**Versão:** 0.1 · **Data:** 24/12/2026 · **Estado:** proposta para aprovação  
**Produto:** biblioteca open source TypeScript para confiabilidade de respostas JSON de LLMs  
**Documento complementar:** [Especificação técnica](SPEC_TECNICA.md)

> Nenhum repositório, pacote ou implementação foi criado. Os nomes, metas, prioridades e escolhas técnicas abaixo são propostas. Os resultados de benchmarks ainda não existem.

## 1. Resumo executivo

StructGuard recebe uma resposta de IA já produzida, examina seu estado de conclusão, extrai o JSON, valida integridade sintática e contrato, aplica somente reparações locais permitidas e retorna dados validados ou falhas acionáveis. Opcionalmente, coordena uma nova tentativa usando uma função fornecida pela aplicação. O núcleo não depende de modelos, SDKs de IA, credenciais ou serviços remotos.

**Proposta de valor:** transformar respostas estruturadas não confiáveis em resultados explicitamente validados ou falhas controladas, sem mudanças silenciosas e sem chamadas extras por padrão.

**Não é:** um framework de agentes, um parser inventado do zero, um verificador de verdade factual, um mecanismo de moderação ou uma garantia de que um LLM sempre produzirá JSON válido.

### 1.1 Contexto e evidências

- A documentação oficial do Claude descreve o motivo `schema_enforcement_failed` em modelos posteriores ao Claude 5.5, inclusive respostas HTTP 200 sem JSON utilizável. O procedimento recomendado é descartar a resposta, não executar suas chamadas de ferramentas, não incluí-la no histórico e fazer uma nova requisição controlada [S1, S2].
- Isso demonstra que conformidade do transporte, validade sintática, conformidade com schema e conclusão da geração são propriedades diferentes.
- As notícias que motivaram a proposta [S3, S4] são contexto secundário. A especificação não depende de uma política de preço específica ou de uma taxa de falha presumida.
- Bibliotecas concorrentes já oferecem validação, recuperação, tipagem e correções. O valor deverá estar em uma combinação testável de políticas, ergonomia e integridade, não na alegação de pioneirismo.

## 2. Público e necessidades

| Persona | Situação | Job to be done |
|---|---|---|
| Backend TypeScript/Node | Consome JSON de APIs de LLM em produção | Validar sem trocar a integração existente |
| Desenvolvedor de agentes | Encadeia etapas de extração, transformação e execução | Impedir propagação de outputs incompletos ou inválidos |
| Desenvolvedor de automações | Recebe JSON de webhooks, filas e modelos locais | Recuperar defeitos simples sem nova chamada |
| Engenheiro de plataforma | Mantém serviços e múltiplos provedores | Classificar falhas e controlar tentativas, custos e regressões |

**Primeiro nicho:** backends TypeScript que integram respostas textuais ou estruturadas de LLMs já existentes. Evitar inicialmente competir pela construção completa de agentes.

Exemplo no e-commerce: um agente extrai SKU, preço e estoque. Uma vírgula excedente pode ser retirada sem alterar os campos; estoque negativo deve ser rejeitado; SKU ausente não deve ser inventado; resposta interrompida deve ser descartada. Mesmo um objeto válido só pode ser enviado ao Magento após verificações independentes de autorização e regras de negócio.

## 3. Pesquisa concorrencial

Consulta documental em 24/12/2026, por READMEs públicos do GitHub e documentação oficial. Assinaturas abaixo são abreviadas; não houve instalação, auditoria integral do código, comparação de versões fixadas nem testes de desempenho. Ausência de uma função no material consultado não prova sua inexistência.

| Projeto e evidência | API/documentação observada | Sobreposição | Oportunidade/limite da comparação |
|---|---|---|---|
| [jsonrepair][S5] | `jsonrepair(text)`; suporte a streaming e reparação de conteúdo truncado | Recuperação sintática | Combinar com contrato e política mais conservadora; não delegar reparos irrestritos |
| [Ajv][S6] | `ajv.compile(schema)`, `validate(data)`, `validate.errors` | JSON Schema, performance, configuração | Motor de validação, não substituto a reinventar |
| [Zod][S7] | `schema.safeParse(value)`, `safeParseAsync`, inferência | Tipagem, regras, transformações | Complementar a validação de texto e metadados do provedor |
| [llm-json-repair][S8] | `repairJson(raw, schema)`, `repairJsonAsync`, resultado com `repairs`, Standard Schema, streaming e CLI | Concorrente direto: API local, tipagem, reparo e rastreabilidade | Documenta fechamento de streams truncados; nossa política rejeita incompletude. Precisa testar se oferece modo igualmente conservador e políticas externas |
| [toolcall-guard][S9] | `guardToolCall({name,schema,args})`, `correctionMessage(name, errors)`, `validate` | Reparo, coerção, diagnóstico e mensagem para retry | Foco documentado em argumentos de ferramentas; avaliaremos suporte geral, rejeição de status e limites de retry |
| [Instructor JS][S10] | `Instructor({client,mode})`; `client.chat.completions.create({response_model,max_retries,...})` | Schema Zod, geração estruturada, retry, streaming | Nosso ponto de entrada recebe resposta pronta sem exigir wrapper do cliente; não alegar superioridade de cobertura |
| [Instructor Python][S11] | `response_model`, `max_retries`, validação Pydantic e reenvio de erros | Contratos e recuperação | Referência madura fora do ecossistema-alvo |
| [Guardrails AI][S12] | `Guard().use(...)`, `guard.validate(text)`, guardas com Pydantic | Regras de validação e geração | Plataforma mais ampla em Python; comparar políticas, não contar funções |
| [Vercel AI SDK][S13] | `generateText({model,output:Output.object({schema}),prompt})`, `NoObjectGeneratedError` | Geração e validação, erros com metadados | Complementar SDK existente; preservar status antes do parsing |
| [BAML][S14] | Funções BAML chamáveis de TypeScript e outros runtimes; tipos e erros próprios | Contratos e ferramentas para agentes | Abordagem de linguagem/toolchain distinta; API de parsing bruto precisa de investigação adicional |

### 3.1 Diferenciais: o que já é observável e o que provar

| ID | Alegação proposta | Evidência disponível | Teste necessário para reivindicar vantagem |
|---|---|---|---|
| D1 | Entrada post-hoc sem cliente de IA | Contraste documental com API de geração do Instructor JS e AI SDK; llm-json-repair também é post-hoc | Mesma fixture processada a partir de arquivos, webhook e SDK sem dependência de provedor |
| D2 | Integridade fail-closed: rejeita truncamento, ambiguidade e status de falha mesmo se o prefixo é válido | Contraste com reparação de truncamento documentada em jsonrepair e llm-json-repair; não é exclusividade comprovada | Corpus com resultados errados conhecidos; zero aceites indevidos nos casos críticos |
| D3 | Reparos pequenos, opt-in, com trilha de auditoria e sem inferência de dados | Outros concorrentes também registram reparos | Comparar reparos e fidelidade por caso; medir alterações indesejadas |
| D4 | Recuperação desacoplada, limitada e orientada por status | Instructor e toolcall-guard cobrem partes do problema | Simular status fatal, retries, cancelamento, erros de schema e ausência de orçamento; medir chamadas reais |
| D5 | Contrato único de erros e integração simples | Hipótese de UX, não novidade técnica | Teste com 5–10 devs e comparação com composição manual Ajv + jsonrepair |

**Conclusão competitiva:** llm-json-repair é um baseline obrigatório, não apenas uma dependência possível. A lib não se justifica se entregar somente uma função mais conveniente de reparo + validação. Se D2–D4 não produzirem ganhos relevantes, considerar contribuir para projetos existentes ou reduzir o produto a um adaptador de políticas.

## 4. Jornada e experiência

1. Instalar um pacote NPM.
2. Definir schema confiável no código da aplicação.
3. Passar texto ou envelope normalizado da resposta.
4. Verificar resultado discriminado: sucesso com dados ou erro com código, caminho e orientação de recuperação.
5. Habilitar reparos sintáticos conservadores quando for aceitável.
6. Opcionalmente fornecer callback de geração e limites de tentativas; a biblioteca não conhece API key.
7. Consumir os dados apenas após sucesso e autorização externa.

Exemplo conceitual (API ainda não publicada):

```ts
import { createGuard } from "structguard";
import { jsonSchema } from "structguard/json-schema";

const guard = createGuard({
  validator: jsonSchema({
    type: "object",
    properties: { sku: { type: "string" }, stock: { type: "integer", minimum: 0 } },
    required: ["sku", "stock"],
    additionalProperties: false
  }),
  repair: "safe"
});

const result = guard.validate(rawResponse);
if (result.ok) {
  // Dados só agora liberados pelo contrato.
  console.log(result.data);
} else {
  console.error(result.errors);
}
```

## 5. Escopo do MVP (0.1.0)

### Must-have (P0)
- Biblioteca Node.js, TypeScript, pacote único, ESM/CJS, tipos e exports explícitos.
- Validação de texto JSON e envelope normalizado; aceitar objetos/arrays/escalares JSON, conforme schema.
- Validação estrita padrão; extração opt-in de uma única cerca Markdown ou objeto/array delimitado sem ambiguidade.
- Reparação opt-in com whitelist: apenas vírgulas finais redundantes fora de strings; nunca fechar estruturas truncadas, criar campos ou remover propriedades.
- JSON Schema Draft-07 com Ajv, sem mutação; adapter síncrono Zod (sem transformação), regras customizadas síncronas.
- Erros discriminados por estágio, JSON Pointer, histórico de reparos sem conteúdo por padrão.
- Classificação do estado da resposta; exemplo de adapter Claude para saída final de texto.
- Recuperação básica via callback explícito, limite de tentativas, prazo e cancelamento; zero retries padrão, sem fallback automático.
- Corpus reproduzível, testes, benchmarks comparativos, README inglês, licença proposta MIT, guia de segurança e pré-release empacotada.

### Should-have (P1 / 0.2)
- Standard Schema (validação síncrona/assíncrona), regras assíncronas, exemplos de outros provedores.
- CLI para processamento offline, reporting opcional de uso informado pelo caller, instrumentação integrada a OpenTelemetry.
- Reparo adicional somente após análise de integridade (por exemplo, comentários ou aspas em contextos inequívocos).

### Could-have (P2)
- Fallback por provedor explicitamente configurado, controle de orçamento monetário, streaming com distinção entre parcial e final, adapters de frameworks, playground e expansão Python/PHP.

### Fora do escopo
- Correção semântica automática, preenchimento de campos obrigatórios, execução de ferramentas, gerenciamento de memória/contexto de agente, intervenção em segurança de conteúdo, verificação factual, servidor SaaS obrigatório, publicação de repositório sem autorização.

## 6. Requisitos e critérios de aceite

| ID | Requisito | Aceite mínimo |
|---|---|---|
| RF01 | Entrada de texto/envelope | JSON válido em todos os tipos de raiz aceitos pelo schema; vazio distinto de null |
| RF02 | Status antes do conteúdo | Envelope interrompido, recusado ou com falha de schema nunca produz sucesso |
| RF03 | Extração inequívoca | Cerca única ou objeto/array único opt-in; múltiplos candidatos ou documento incompleto rejeitados |
| RF04 | Reparo conservador | Vírgula final fora de string removida com evento; vírgula dentro de string preservada; nenhum reparo padrão |
| RF05 | Schema | Tipos, required, additionalProperties e restrições validados; schema inválido falha na configuração |
| RF06 | Integração tipada | Zod infere saída; JSON Schema sem tipo seguro retorna unknown por padrão |
| RF07 | Regras semânticas | Regra síncrona rejeita preço inconsistente; exceção da regra não libera dados |
| RF08 | Resultado uniforme | Falha traz código estável, etapa, caminho quando disponível; não contém dado utilizável como sucesso |
| RF09 | Recuperação | Callback recebe decisão/erros sanitizados; limite de tentativas e timeout respeitados; não tenta em falha fatal |
| RF10 | Rastreabilidade | Mudanças sintáticas com intervalos e tipos, sem payload bruto; tentativa e duração identificáveis |
| RF11 | Integração independente | Validar funciona offline, sem credencial, fetch ou SDK de IA |
| RF12 | Distribuição | Instalação local do tarball + exemplos executáveis em ESM e CJS; documentação completa |

| ID | Requisito não funcional | Meta de aceite proposta |
|---|---|---|
| RNF01 | Integridade | 100% dos casos válidos normais preservados; 0 aceites incorretos no conjunto crítico rotulado |
| RNF02 | Limites | Padrão 256 KiB, profundidade 64, 50 mil tokens léxicos, até 32 reparos, 20 diagnósticos expostos |
| RNF03 | Desempenho | p95 ≤ 5 ms para payload de 10 KiB e schema pré-compilado em hardware de referência a declarar |
| RNF04 | Privacidade | Sem telemetria, rede ou persistência por padrão; sem texto bruto em erros padrão |
| RNF05 | Compatibilidade | Node 22/24 e TypeScript 5.9+ (matriz a confirmar antes de publicar) |
| RNF06 | Qualidade | ≥ 90% de cobertura de branches do núcleo; 100% dos testes críticos passando |
| RNF07 | Pacote | Meta ≤ 150 KiB gzip incluindo dependências obrigatórias no bundle de exemplo; medição reproduzível, sem alegar zero-deps |
| RNF08 | DX | 4/5 devs alcançam primeiro resultado correto em ≤5 min sem ajuda |
| RNF09 | Segurança | Sem execução de tool calls; schemas/callbacks confiáveis, dados não confiáveis; rejeitar duplicatas, chaves perigosas e números não representáveis |

## 7. Hipóteses e estratégia de validação

| H | Hipótese falsificável | Experimento e limiar inicial | Decisão se não confirmar |
|---|---|---|---|
| H1 | Falhas geram custo de engenharia relevante | Entrevistar ≥10 devs; ≥5 relatam falhas no último mês ou manutenção de lógica própria | Reduzir nicho ou abandonar |
| H2 | Reparo seguro reduz retries | ≥30% dos casos sintáticos reparáveis recuperados corretos, sem aumentar aceites incorretos | Restringir reparo ou enfatizar classificação |
| H3 | Integração vale mais que composição manual | 5 devs testam ambas; ≥4 concluem em ≤5 min com lib e mediana de tempo menor | Simplificar API/reavaliar diferenciação |
| H4 | Estado de conclusão melhora proteção | Zero aceites de casos com status crítico, inclusive JSON válido no conteúdo | Bloquear release |
| H5 | Overhead aceitável | Rodar benchmark offline e satisfazer RNF03 | Otimizar ou ajustar limite com evidência |
| H6 | Existe adoção inicial | 3 integrações independentes piloto e ≥2 usos repetidos em 30 dias | Ajustar problema/UX antes de ampliar escopo |

Não usar downloads NPM ou estrelas isoladamente como prova de valor. Coletar feedback por issues e formulário opt-in, sem telemetria embutida.

## 8. Métricas e benchmarks

**North star:** proporção de respostas processadas que correspondem ao resultado esperado e são liberadas corretamente.

- Taxa de sucesso correto = aceites corretos / total de fixtures com saída recuperável.
- Falso aceite = aceites indevidos / total de fixtures que deveriam ser rejeitadas.
- Fidelidade = reparos cujo valor coincide com oráculo / reparos aceitos.
- Taxa de recuperação local = falhas de parse reparáveis recuperadas / falhas de parse reparáveis.
- Chamadas evitadas = chamadas da política baseline − chamadas da política proposta, sob o mesmo conjunto de entradas e limite.
- Custo por sucesso = custo real total das chamadas / sucessos corretos; não excluir tentativas cobradas que falharam.
- p50/p95/p99 de latência e memória; tempo de compilação separado do tempo de validação.

Metas e metodologia técnica constam no documento complementar. Não publicar estimativas como resultados. Começar com benchmark offline reproduzível sem chave; medir LLMs reais somente com autorização, orçamento e modelo/versão fixados.

## 9. Roadmap, esforço e backlog

Estimativa de planejamento para um desenvolvedor, não compromisso: 8–12 blocos de meio período para protótipo, 3–5 semanas de trabalho parcial para alfa testada e mais 1–3 semanas para documentação, feedback e release. Rever após os spikes.

| Ordem | ID | Prioridade | Entrega | Dependência | Aceite |
|---|---|---|---|---|---|
| 1 | B01 | P0 | Corpus e matriz comparativa | — | ≥240 fixtures rotuladas no plano; primeiro lote crítico executável |
| 2 | B02 | P0 | Setup TypeScript, testes, tipos de resultado | B01 | build e testes locais; nenhuma publicação |
| 3 | B03 | P0 | Envelope e classificação | B02 | RF01/RF02 e caso Claude simulados |
| 4 | B04 | P0 | Scanner, integridade e limites | B02 | RF03, RNF02/09 |
| 5 | B05 | P0 | Reparo seguro com log | B04 | RF04/RF10 |
| 6 | B06 | P0 | Validador Ajv | B04 | RF05/RF06 |
| 7 | B07 | P0 | Zod, regras e API final | B06 | RF06/RF07/RF08 |
| 8 | B08 | P0 | Recuperação callback e cancelamento | B03/B07 | RF09 |
| 9 | B09 | P0 | Fuzzing, adversarial e benchmark | B05–B08 | RNF01–09 mensurados ou desvios documentados |
| 10 | B10 | P0 | README, exemplos, tarball e release checklist | B09 | RF11/RF12; autorização separada para publicar |
| 11 | B11 | P1 | Pilotos e DX | B10 | H3/H6 avaliadas |
| 12 | B12 | P1 | CLI e Standard Schema | B11 | Compatibilidade, limites e nenhum efeito padrão novo |

### Gate de lançamento
- Zero falsos aceites no corpus crítico; nenhuma alteração sem evento, nenhum segredo em diagnósticos padrão.
- Exemplos completos executados com tarball local nos runtimes suportados.
- Comparação com llm-json-repair, toolcall-guard e baseline composto publicada com metodologia.
- Revisão de dependências/licenças, política de segurança, README e changelog.
- Nome disponível no NPM/GitHub e conflitos de marca avaliados; autorização explícita antes da criação de repo ou publicação.

## 10. Decisões propostas e questões em aberto

| ID | Proposta | Justificativa / alternativa |
|---|---|---|
| DP01 | Nome provisório StructGuard | Alternativas LLMContract, SchemaRescue; disponibilidade não verificada |
| DP02 | MIT e documentação inglês | Menor fricção; confirmar licenças de dependências |
| DP03 | TypeScript/Node primeiro | Alinhamento com consumidores de APIs de IA; Python/PHP depois |
| DP04 | Fail-closed e reparo opt-in | Integridade > taxa artificial de sucesso |
| DP05 | Um pacote com subpaths | Evitar monorepo e SDKs obrigatórios |
| DP06 | Ajv e Zod, não reimplementar schemas | Standard Schema genérico após estabilidade |
| DP07 | Callback e metadados normalizados | Evitar framework, custos e dependência de provedor |
| DP08 | Scanner restrito em vez de reparador genérico no MVP | Whitelist auditável; jsonrepair como baseline e possível integração futura |

Questões: usuários toleram rejeitar chaves duplicadas mesmo quando ferramentas aceitam? Qual versão mínima de Node/TS? Vale exigir metadados em integrações de produção? Quais schemas são mais comuns? Devemos aceitar normalização de propriedades somente em opt-in futuro? Qual esforço máximo e licença definitiva? Essas respostas não bloqueiam um spike, mas precisam de aprovação antes da API pública estável.

## 11. Fontes

Links de referência consultados em 24/12/2026 (documentação evolutiva; fixar commits e versões na fase de benchmark):

- [S1] Claude, tratamento de falhas de structured output: <https://platform.claude.com/docs/en/build-with-claude/structured-outputs/output-that-never-matches>
- [S2] Claude, troubleshooting: <https://platform.claude.com/docs/en/build-with-claude/structured-outputs/troubleshooting>
- [S3] TabNews, matéria fornecida pelo solicitante (contexto, não usada como evidência primária): <https://www.tabnews.com.br/NewsletterOficial/anthropic-deixa-de-garantir-saidas-em-json-validas-no-claude-5-6-e-cobrara-pelas-respostas-que-falharem>
- [S4] Notebookcheck, matéria fornecida pelo solicitante (contexto): <https://www.notebookcheck.net/Anthropic-announces-Claude-5-6-kills-guaranteed-JSON-outputs-and-bills-you-when-it-fails.1485918.0.html>
- [S5] jsonrepair: <https://github.com/josdejong/jsonrepair>
- [S6] Ajv: <https://github.com/ajv-validator/ajv>
- [S7] Zod: <https://github.com/colinhacks/zod>
- [S8] llm-json-repair: <https://github.com/eugenepokalyuk/llm-json-repair>
- [S9] toolcall-guard: <https://github.com/Ayubjon/toolcall-guard>
- [S10] Instructor JS: <https://github.com/567-labs/instructor-js>
- [S11] Instructor Python: <https://github.com/567-labs/instructor/blob/main/docs/concepts/validation.md>
- [S12] Guardrails AI: <https://github.com/guardrails-ai/guardrails>
- [S13] Vercel AI SDK: <https://github.com/vercel/ai/blob/main/content/docs/07-reference/05-ai-sdk-errors/ai-no-object-generated-error.mdx>
- [S14] BAML: <https://github.com/BoundaryML/baml>

[S5]: https://github.com/josdejong/jsonrepair
[S6]: https://github.com/ajv-validator/ajv
[S7]: https://github.com/colinhacks/zod
[S8]: https://github.com/eugenepokalyuk/llm-json-repair
[S9]: https://github.com/Ayubjon/toolcall-guard
[S10]: https://github.com/567-labs/instructor-js
[S11]: https://github.com/567-labs/instructor/blob/main/docs/concepts/validation.md
[S12]: https://github.com/guardrails-ai/guardrails
[S13]: https://github.com/vercel/ai/blob/main/content/docs/07-reference/05-ai-sdk-errors/ai-no-object-generated-error.mdx
[S14]: https://github.com/BoundaryML/baml
