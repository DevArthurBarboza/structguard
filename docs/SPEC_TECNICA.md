# Especificação técnica — StructGuard

**Versão:** 0.1 · **Data:** 24/12/2026 · **Status:** proposta, não implementada  
**Documento complementar:** [PRD](PRD.md)  
**Escopo:** MVP 0.1.0; toda assinatura e escolha abaixo precisa de validação durante implementação. Nenhum código foi executado ou publicado.

## 1. Arquitetura e invariantes

Um núcleo síncrono de validação, puro com os validadores internos, recebe texto JSON ou envelope. Um módulo assíncrono opcional coordena callbacks externos; nenhuma dependência de SDK de modelo. A aplicação mantém posse de prompts, credenciais, modelos, histórico, efeitos externos e decisões de autorização.

```mermaid
flowchart TD
  A[Texto ou envelope explícito] --> B[Limites e classificação do status]
  B -->|incompleto, recusado, desconhecido| F[Falha tipada]
  B -->|completo ou texto sem status| C[Extrair candidato único]
  C --> D[Scanner: integridade e limites]
  D --> E[JSON.parse estrito]
  E -->|erro reparável e opt-in| R[Reparo whitelist e scanner novamente]
  R --> P[JSON.parse estrito]
  E -->|válido| V[Validador de schema]
  P --> V
  V -->|válido| S[Regras semânticas]
  S -->|válido| O[Sucesso com dados e diagnóstico]
  C -->|ambíguo| F
  D -->|contra política| F
  V -->|inválido| F
  S -->|inválido| F
  P -->|inválido| F
  F --> Q{Callback e política permitem tentativa?}
  Q -->|sim| A
  Q -->|não| X[Encerrar sem dados]
```

Invariantes:
1. O valor de uma resposta de status fatal jamais chega ao parser/validador.
2. `ok: true` requer JSON integral, aceitação do schema e das regras configuradas.
3. Dados originais não sofrem alterações silenciosas; no MVP não há coerção, defaults, renomeação nem remoção de chave.
4. Nenhum conteúdo é fabricado para completar JSON truncado.
5. Extração/reparo nunca escolhem arbitrariamente entre candidatos.
6. Não há rede, telemetria ou armazenamento automático no núcleo.
7. O resultado de sucesso garante contrato definido, e não verdade factual ou autorização para ações externas.

## 2. Organização do projeto proposta

```text
structguard/
  src/
    index.ts
    core/
      guard.ts              # createGuard/validate
      envelope.ts           # normalização e status
      pipeline.ts
      result.ts
      limits.ts
    extraction/
      candidate.ts
    parsing/
      scanner.ts            # strings, tokens, profundidade, chaves
      strict.ts             # JSON.parse e verificações numéricas
    repair/
      trailing-comma.ts
    validation/
      contract.ts           # interface independente
      json-schema.ts        # subpath structguard/json-schema
      zod.ts                # subpath structguard/zod
      rules.ts
    recovery/
      execute.ts
      policy.ts
      correction.ts
    adapters/
      anthropic.ts          # subpath sem SDK instalado
    diagnostics/
      codes.ts
      sanitize.ts
    internal/
  tests/
    unit/
    integration/
    adversarial/
    types/
    fixtures/
  benchmarks/
    corpus/
    scripts/
    results/
  examples/
    basic/
    anthropic/
    ecommerce/
  docs/
    PRD.md
    SPEC_TECNICA.md
  package.json
  tsconfig.json
  README.md
  SECURITY.md
  CONTRIBUTING.md
  CHANGELOG.md
  LICENSE
```

Regras de dependência: core referencia interfaces de validação, não Ajv/Zod ou SDK. Adapters normalizam metadados para core. Recovery consome resultado sem alterar regras do pipeline. Subpaths não carregam dependências opcionais quando não importados.

## 3. API pública proposta

### 3.1 Tipos de domínio e contratos

```ts
export type JsonValue =
  | null | boolean | number | string
  | JsonValue[] | { [key: string]: JsonValue };

export type CompletionStatus =
  | "complete" | "truncated" | "refused"
  | "schema_failed" | "tool_use" | "unknown";

export interface ResponseEnvelope {
  text: string;
  status: CompletionStatus;
  provider?: string;
  finishReason?: string;
  usage?: { inputTokens?: number; outputTokens?: number };
}
export type Input = string | ResponseEnvelope;

export type Stage =
  | "status" | "limits" | "extract" | "parse"
  | "repair" | "schema" | "semantic" | "recovery";

export type ErrorCode =
  | "EMPTY_RESPONSE" | "INCOMPLETE_RESPONSE" | "REFUSED"
  | "PROVIDER_SCHEMA_FAILED" | "UNEXPECTED_TOOL_USE"
  | "UNKNOWN_STATUS" | "INPUT_LIMIT" | "DEPTH_LIMIT"
  | "TOKEN_LIMIT" | "AMBIGUOUS_JSON" | "NO_JSON"
  | "INVALID_JSON" | "DUPLICATE_KEY" | "UNSAFE_KEY"
  | "UNSAFE_NUMBER" | "REPAIR_LIMIT" | "REPAIR_UNSUPPORTED"
  | "SCHEMA_MISMATCH" | "TRANSFORM_NOT_ALLOWED"
  | "VALIDATOR_ERROR" | "RULE_VIOLATION" | "RULE_ERROR"
  | "PROVIDER_ERROR" | "ATTEMPTS_EXHAUSTED"
  | "TIMEOUT" | "ABORTED";

export interface Issue {
  code: ErrorCode;
  stage: Stage;
  path?: string;       // JSON Pointer RFC 6901, "" para raiz
  message: string;     // template controlado, não mensagem crua do fornecedor
  expected?: string;   // descrição de tipo/restrição sanitizada
  ruleId?: string;     // identificador confiável, quando aplicável
}

export interface Change {
  kind: "trim_bom" | "extract_fence" | "extract_prose" | "trailing_comma";
  // intervalos [start,end) de unidades UTF-16 no texto original
  start: number;
  end: number;
}

export interface Diagnostics {
  status: CompletionStatus | "not_provided";
  durationMs: number;
  attempts: number; // validate = 1; execute contabiliza chamadas iniciadas
  changes: readonly Change[]; // alterações da tentativa final
  history?: readonly AttemptSummary[];
}

export interface AttemptSummary {
  attempt: number;
  status?: CompletionStatus | "not_provided";
  durationMs: number;
  codes: readonly ErrorCode[];
  changes: readonly Change[];
}

export type Result<T> =
  | { ok: true; data: T; diagnostics: Diagnostics }
  | { ok: false; errors: readonly Issue[]; diagnostics: Diagnostics };

export type Validation<T> =
  | { ok: true; data: T }
  | { ok: false; issues: readonly Issue[] };

export interface Validator<T> {
  validate(input: JsonValue): Validation<T>;
}

export interface Rule<T> {
  id: string;
  check(data: Readonly<T>): boolean;
  path?: string;
}

export interface Limits {
  maxBytes: number;
  maxDepth: number;
  maxTokens: number;
  maxChanges: number;
  maxIssues: number;
}

export interface GuardOptions<T> {
  validator: Validator<T>;
  extraction?: "strict" | "single";
  repair?: "off" | "safe";
  rules?: readonly Rule<T>[];
  limits?: Partial<Limits>;
  requireStatus?: boolean;
}

export interface Guard<T> {
  validate(input: Input): Result<T>;
  execute(generate: Generate, options?: ExecuteOptions): Promise<Result<T>>;
}

export function createGuard<T>(options: GuardOptions<T>): Guard<T>;
export function validate<T>(input: Input, options: GuardOptions<T>): Result<T>;
```

A função `validate` é conveniência para uso esporádico; `createGuard` reutiliza configuração e validação compilada. Erros de configuração (schema inválido, parâmetro fora do intervalo, regra duplicada) lançam `GuardConfigurationError` na criação. Falhas de entrada/execução retornam união discriminada. Não expor campo data em falha.

### 3.2 JSON Schema

```ts
import { createGuard } from "structguard";
import { jsonSchema } from "structguard/json-schema";

const guard = createGuard({
  validator: jsonSchema({
    type: "object",
    properties: {
      sku: { type: "string", minLength: 1 },
      stock: { type: "integer", minimum: 0 }
    },
    required: ["sku", "stock"],
    additionalProperties: false
  }),
  extraction: "single",
  repair: "safe"
});

const result = guard.validate('{"sku":"A123","stock":10,}');
if (result.ok) console.log(result.data); // unknown em schema sem inferência
```

Assinatura segura inicial: `jsonSchema(schema: object | boolean): Validator<unknown>`. Não oferecer `jsonSchema<T>` que prometa correlação não verificada entre tipo genérico e schema. Tipagem forte via Zod; integração futura com JSON-Schema-to-TS pode ser avaliada.

### 3.3 Zod e regras

```ts
import { z } from "zod";
import { createGuard } from "structguard";
import { zodValidator } from "structguard/zod";

const schema = z.strictObject({
  sku: z.string().min(1),
  price: z.number().nonnegative(),
  discountPrice: z.number().nonnegative()
});

const guard = createGuard({
  validator: zodValidator(schema),
  rules: [{
    id: "discount-not-above-price",
    path: "/discountPrice",
    check: (p) => p.discountPrice <= p.price
  }]
});

const result = guard.validate('{"sku":"A123","price":90,"discountPrice":70}');
if (result.ok) console.log(result.data.sku); // string inferida
```

`zodValidator<S extends z.ZodType>(schema: S): Validator<z.output<S>>` (Zod 4, peer opcional). Validar síncronamente com safeParse; reprovar transformações cuja saída difira estruturalmente da entrada ou não seja JsonValue. Zod pode remover chaves, inserir defaults e transformar valores: comparar saída com cópia JSON original, não simplesmente confiar em safeParse. Usar strictObject nos exemplos. Refinamentos assíncronos não suportados em 0.1; capturar falha e retornar VALIDATOR_ERROR. Validadores/callbacks devem ser código local confiável, sem efeitos; cópia congelada profunda para regras, e saída validada deve ser JSON e equivalente ao valor de entrada antes de retornar. TypeScript readonly é apenas proteção superficial; congelar recursivamente a cópia.

### 3.4 Resultado ilustrativo

```json
{
  "ok": false,
  "errors": [
    {
      "code": "SCHEMA_MISMATCH",
      "stage": "schema",
      "path": "/stock",
      "message": "Value does not match schema constraint.",
      "expected": "integer"
    }
  ],
  "diagnostics": {
    "status": "not_provided",
    "durationMs": 0.4,
    "attempts": 1,
    "changes": []
  }
}
```

Duração acima é apenas exemplo, não medida. JSON Pointer escapa '~' → '~0' e '/' → '~1'. Para required/additionalProperties, construir caminho completo a partir do erro de Ajv; se houver chave dinâmica potencialmente sensível, aplicar redaction/omissão. Nunca copiar parâmetros ou mensagens arbitrárias do modelo. Limitar tamanho de caminhos, códigos e histórico; omitir dados brutos.

## 4. Algoritmos e políticas de validação

### 4.1 Classificação da conclusão

| Status | Conduta | Recuperação padrão |
|---|---|---|
| complete | Continuar | Conforme erro de validação |
| not_provided (texto bruto) | Continuar se requireStatus=false; registrar ausência | Só se callback habilitado |
| truncated | Rejeitar antes de parsing | Regenerar integralmente, se explicitamente autorizado |
| schema_failed | Rejeitar mesmo se texto válido | Regenerar integralmente sem incorporar resposta falha |
| refused | Rejeitar | Nunca re-prompt automático |
| tool_use | Rejeitar neste fluxo final de JSON | Não executar ferramentas |
| unknown | Rejeitar | Não retry sem status confiável |

`requireStatus: true` rejeita texto bruto. A lib não consegue saber se um objeto bem formado foi enviado parcialmente pelo provedor sem metadados; recomendar envelope em produção.

**Adapter Anthropic proposto:** `fromAnthropicMessage(message)` recebe dados estruturais de mensagem, não importa SDK, inspeciona stop_reason; `end_turn` → complete e último bloco text (não concatenar pensamento ou ferramentas); `schema_enforcement_failed` → schema_failed; `max_tokens` → truncated; `tool_use` → tool_use; `refusal` → refused; outros/ausentes → unknown. Falhas retornam envelope com texto vazio, independentemente do conteúdo. Não usar mensagens parciais de streaming. Referência [T1, T2]; nomes/status devem ser confirmados por testes de fixture conforme versão do SDK.

### 4.2 Extração

- Contar bytes UTF-8 antes do processamento; rejeitar entrada fora dos limites.
- Aceitar whitespace JSON; BOM inicial único pode ser removido somente em extraction=single, com registro. Sem limpeza global de caracteres.
- Strict (padrão): candidato é documento inteiro; somente whitespace JSON permitido ao redor.
- Single (opt-in): preferir documento integral; se não, aceitar uma cerca Markdown delimitada e identificada como JSON ou sem linguagem quando única e sem outros candidatos; ou um único objeto/array balanceado em prosa.
- Scanner deve seguir estados de string e escape, pares de delimitadores e cerca, evitando regex gananciosa. Examinar texto inteiro para candidatos irmãos, cercas adicionais e restos JSON; não aceitar múltiplos documentos nem conteúdo ambíguo. Conservador: prosa com chaves/colchetes adicionais ou cerca não fechada é rejeitada; não tentar adivinhar intenção. Escalares só em documento integral ou cerca isolada.
- Não fazer parse recursivo de string contendo JSON serializado; o valor string é válido se schema permitir.
- Alterações de extração registram os intervalos removidos no texto original; whitespace JSON externo é parte da gramática, não alteração de conteúdo.
- Não usar eval, execução de JSONP, parser JavaScript permissivo ou substituições regex globais.

### 4.3 Scanner e integridade antes de JSON.parse

Implementar tokenizer iterativo O(n) e pilha O(depth), focado em estrutura e tokens, não um parser JSON completo. JSON.parse é autoridade sintática final. Antes de parsing:
- Detectar strings não terminadas, escapes inválidos, estruturas desbalanceadas e truncamento; rejeitar antes de qualquer reparo.
- Decodificar nomes de propriedades com regras JSON e detectar duplicatas por objeto: `"a"` e `"\\u0061"` (mesma chave após decodificação). Duplicata em objetos diferentes é permitida.
- Rejeitar `__proto__`, `constructor`, `prototype` como chaves em qualquer nível. Política conservadora documentada: esses nomes podem ser legítimos, mas não se habilita exceção no MVP. Nunca fazer merge profundo de objetos não confiáveis.
- Rejeitar `1e400`, inteiros matemáticos fora de Number.MIN_SAFE_INTEGER / MAX_SAFE_INTEGER, incluindo notação exponencial. Conversão binária IEEE-754 pode arredondar decimais; documentar essa limitação, recomendar strings decimais para valores que exigem precisão exata e não prometer preservação decimal arbitrária. Detectar inteiros por análise léxica exata e rejeitar overflow/underflow numérico que perderia magnitude não zero. Não converter para BigInt no MVP.
- Limitar bytes, profundidade, tokens e número de alterações. Estruturas/strings lexicalmente suspeitas falham, sem expor dados. Evitar recursão ou consumo quadrático.
- Verificar também a saída dos validadores: somente JsonValue, sem ciclos, getters, valores não finitos, alterações ou novas chaves. Validadores customizados devem ser confiáveis; não tentar tratar código hostil como sandbox.

### 4.4 Reparação whitelist

Única correção sintática P0: remover uma vírgula imediatamente antes de delimitador de fechamento, quando o token anterior encerra valor completo e gramática aceita remoção. Pode repetir até limite. Não aceitar vírgula isolada em objeto/array vazio, vírgulas repetidas ou trailing comma após propriedade sem valor.
1. Apenas se parsing falhar, repair=safe e análise léxica íntegra.
2. Remover vírgulas em posições aprovadas, fora de strings.
3. Reexecutar scanner e JSON.parse integral.
4. Se erro persistir, falhar sem outra transformação. Mudanças registradas são tentativas, mesmo em falha.
5. Validar schema e regras depois do reparo.

| Entrada | Modo | Resultado esperado |
|---|---|---|
| `{"a":1,}` | safe | sucesso com change trailing_comma se schema permitir |
| `{"a":"x,}"}` | safe | sucesso sem reparo |
| `[1,]` | safe | sucesso com change |
| `{"a":1` | safe | INCOMPLETE_RESPONSE ou INVALID_JSON conforme origem |
| `{a:1}`, `{'a':1}`, `{"a":}` | safe | INVALID_JSON/REPAIR_UNSUPPORTED |
| `{"a":1} {"a":2}` | single | AMBIGUOUS_JSON |
| `{"a":1,"a":2}` | qualquer | DUPLICATE_KEY |
| `null` | schema aceita null | sucesso; não é ausência |

jsonrepair, documentado capaz de reconstruir truncamentos [T3], fica no benchmark e avaliação P1. Não aplicar genericamente para depois confiar somente no schema: isso pode produzir resultado aparentemente válido a partir de conteúdo incompleto.

### 4.5 Schema e regras

Ajv 8.x candidato, Draft-07 (somente), instância configurada com strict=true, coerceTypes=false, useDefaults=false, removeAdditional=false, ownProperties=true e allErrors=false inicialmente, para encerrar cedo. Limitar diagnósticos após validação; não garantir limite de tempo de regex/ajv em thread principal. Suportar refs internos locais ao mesmo schema; negar resolução remota e custom keywords por padrão; desabilitar $async; registrar apenas formatos conhecidos, ou rejeitar format não suportado na compilação. Não carregar schema fornecido por usuários/LLMs: Ajv considera schemas confiáveis [T4]. Compilar uma vez na criação do adapter, sem cache global ilimitado. Em contexto de schema externo não confiável, exigir worker/processo isolado em futuro escopo.

Regras de negócio: após schema. Recebem cópia profunda congelada, são síncronas, determinísticas e retornam booleano. Exceção/retorno não booleano → RULE_ERROR. Nunca executar validação externa no MVP. Comparar saída e input sem depender de ordem de chaves; não usar stringify como igualdade única (ordem e -0). Verificar estrutura, tipos e números finitos. A comparação impede mutação silenciosa mas não garante que código local malicioso seja seguro.

## 5. Recovery Engine

### 5.1 API e contrato

```ts
export interface RetryContext {
  attempt: number;  // 1 inicial; 2+ nova tentativa
  mode: "initial" | "regenerate" | "correct";
  errors: readonly Issue[];
  // Sem retorno bruto, exceto dados que caller mantém por conta própria
  correction?: string;
  signal: AbortSignal;
}
export type Generate = (ctx: RetryContext) => Promise<Input>;

export interface ExecuteOptions {
  maxRetries?: number; // adicionais à inicial; default 0; inteiro de 0 a 3
  timeoutMs?: number;  // prazo global; default 15_000; 1..120_000
  signal?: AbortSignal;
  allowRegeneration?: boolean; // default false
}
```

```ts
const result = await guard.execute(async ({ mode, correction, signal }) => {
  // Função da aplicação; não fornecida pela biblioteca.
  // Apenas chamada de geração sem efeitos colaterais.
  return generateOutput({ mode, correction, signal });
}, {
  maxRetries: 1,
  allowRegeneration: true,
  timeoutMs: 15_000
});
```

`maxRetries` explícito autoriza correções locais de prompt via callback, não autoriza repetição de geração interrompida: para esta, exigir allowRegeneration. Callback deve implementar AbortSignal, desabilitar retries ocultos do SDK ou contabilizá-los por fora, evitar tools e efeitos colaterais. A lib não pode controlar cobrança nem garantir cancelamento do servidor se callback ignorar sinal; nunca declarará orçamento monetário garantido.

### 5.2 Estratégia

| Erro | Decisão |
|---|---|
| SCHEMA_MISMATCH, RULE_VIOLATION | correct: resumo sanitizado de erro/caminho e instrução para retornar documento completo |
| INVALID_JSON, NO_JSON, EMPTY_RESPONSE, AMBIGUOUS_JSON, REPAIR_UNSUPPORTED | regenerate se allowRegeneration; não passar texto inválido |
| PROVIDER_SCHEMA_FAILED, INCOMPLETE_RESPONSE | regenerate se allowRegeneration; descartar resposta e não reutilizar histórico falho |
| REFUSED, UNEXPECTED_TOOL_USE, UNKNOWN_STATUS | terminal |
| INPUT_LIMIT, DEPTH_LIMIT, TOKEN_LIMIT, UNSAFE_KEY, DUPLICATE_KEY, UNSAFE_NUMBER, REPAIR_LIMIT | terminal |
| VALIDATOR_ERROR, RULE_ERROR, TRANSFORM_NOT_ALLOWED | terminal; erro de integração |
| PROVIDER_ERROR, TIMEOUT, ABORTED | terminal no MVP; sem heurística cega por HTTP |

Pseudocódigo:

```text
validar opções; inicializar deadline monotônico e AbortController
se cancelado: retornar ABORTED, attempts=0
para tentativa de 1 a 1+maxRetries:
  verificar cancelamento/deadline
  incrementar chamadas iniciadas; executar callback com signal
  aguardar com corrida timeout/abort e tratar rejeições tardias
  se timeout/abort: sinalizar e retornar falha; não iniciar nova chamada
  se callback falhar: PROVIDER_ERROR sanitizado
  result = validate(input)
  verificar novamente cancelamento/deadline (trabalho síncrono não preemptível)
  registrar resumo e duração
  se ok: retornar sucesso e histórico
  se falha fatal/nova tentativa desabilitada: retornar falha original
  se permitido mas limite alcançado: anexar ATTEMPTS_EXHAUSTED à causa
  construir contexto de regeneração/correção sem dados crus
limpar timers/listeners em finally
```

Gerar correção com templates fixos e máximo 20 issues: código, caminho sanitizado, regra e tipo esperado confiável. Nunca interpolar texto bruto do LLM, user content ou mensagem de exceção. Paths de chaves dinâmicas devem ser omitidos ou tratados como dados serializados limitados e não instruções. Aplicação decide como enviar a correção. Não afirmar que isso elimina prompt injection. Para schema_failed não anexar correção baseada no conteúdo descartado.

Prazo global vale para decisão do orquestrador e espera assíncrona, não preempção de validação síncrona: callbacks e regex síncronas podem bloquear event loop. Revisar deadline após retorno. Isolamento de CPU em worker é P1/P2. Testar callback que ignora sinal e rejeita posteriormente sem unhandledRejection; não retornar falso sucesso tardio.

## 6. Segurança, privacidade e limites

| Limite padrão | Valor | Escopo |
|---|---:|---|
| maxBytes | 262144 (256 KiB) | Texto UTF-8, antes de parsing |
| maxDepth | 64 | Aninhamento de objeto/array |
| maxTokens | 50000 | Tokens léxicos; não tokens de LLM |
| maxChanges | 32 | Total de intervalos/reparos |
| maxIssues | 20 | Diagnósticos retornados |
| maxRetries | 0 (máx. 3) | Novas chamadas após inicial |
| timeoutMs | 15000 | Prazo global de execute |

Validar opções explicitamente (inteiros finitos, positivos, com tetos documentados). Proposta de tetos configuráveis: 1 MiB, depth 128, 200000 tokens, 128 mudanças, 50 issues. Não aplicar limite baseado apenas em bytes para schemas/callbacks; são confiáveis. Sem rede, logs ou persistência automática. Telemetria posterior opt-in e minimizada. Não registrar PII, tokens, prompts, credenciais, respostas nem erros crus; paths e provider metadata podem conter dados de usuário, limitar e sanitizar. Props de envelope acessadas apenas de objeto plain próprio sem getters; no MVP envelope é criado pelo caller confiável, texto é não confiável. Limites não equivalem a sandbox.

Não executar tool calls, não repetir fluxo com efeitos colaterais. A lib não autoriza operações financeiras, chamadas Magento, exclusões ou ações de agentes. Antes de consumo, aplicação verifica permissões, origem e idempotência. Observabilidade via diagnostics (sem logger padrão).

## 7. Stack, build e distribuição

| Item | Proposta |
|---|---|
| Node | 22/24, verificar compatibilidade antes de publicar |
| TypeScript | 5.9+; strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes |
| Ajv | 8.x, dependência obrigatória para adapter JSON Schema; pin lockfile e faixa após testes |
| Zod | 4.x peer dependency opcional; sem import core |
| Testes | Vitest, fast-check, testes de tipos com tsc |
| Build | tsup (avaliar manutenção/alternativa tsdown), ESM + CJS + declarations |
| Package manager | pnpm, lockfile versionado |
| CI | GitHub Actions depois de autorização; matrix de Node e sistemas |
| Release | Changesets/SemVer, MIT proposto |

Exports explícitos: `.`, `./json-schema`, `./zod`, `./adapters/anthropic`; `sideEffects: false` somente após confirmar. Package files limitados a dist, README, LICENSE, changelog; sem fixtures, secrets e testes no tarball. Teste import ESM e require CJS, type resolution, Node 22/24, pacote sem Zod e pacote com Zod. Browser/Edge não prometidos devido a CSP/compilação Ajv; examinar standalone codes futuro. Dependências de validação não reimplementadas; scanner pequeno por necessidade de integridade pré-parse. Auditoria de licenças e vulnerabilidades antes de publicar.

Scripts previstos: lint, typecheck, test, test:coverage, test:types, bench, build, pack:check. CI sem credenciais de LLM. Publicação manual autorizada com 2FA/provenance quando viável; sem token no repo.

## 8. Testes e critérios de aceite

| Teste | Entradas/condição | Aceite | PRD |
|---|---|---|---|
| T01 | null, false, 0, "", objetos e arrays | Valores aceitos se schema permitir, empty input distinto | RF01 |
| T02 | schema_failed/truncated com JSON completo aparente | Falha antes do parser (spy) | RF02 |
| T03 | Cerca única, chaves em strings, dois candidatos, prosa ambígua | Extração só quando única e opt-in | RF03 |
| T04 | Vírgula final em objeto/array, string com vírgula, vírgula duplicada | Só alterações permitidas; intervalos reproduzíveis | RF04 |
| T05 | Required, extra, enum, min/max, nested arrays, refs locais | Resultado Ajv coerente; JSON Pointer correto, sem mutação | RF05 |
| T06 | Schema inválido, desconhecido, remotos | Erro de configuração, nenhuma rede | RF05/RNF04 |
| T07 | Zod strictObject, transformação, default, strip, async | Tipagem comprovada, alterações rejeitadas, async não executado como sucesso | RF06 |
| T08 | Regras falhas, exceções e mutação | RULE_VIOLATION/RULE_ERROR; sem saída parcial | RF07/RF08 |
| T09 | Duplicatas escapadas, unsafe keys, overflow, underflow, payload profundo | Falha controlada, sem prototype pollution, sem crash | RNF09 |
| T10 | Mock sucesso imediato, falha→sucesso, 0 retry, limite, status fatal | Contagem exata; sem calls desnecessárias | RF09 |
| T11 | Timeout global, abort prévio/ativo, rejeição tardia | Sem nova tentativa, sem sucesso tardio, cleanup | RF09 |
| T12 | Payload com PII e prompt injection nos campos, exceção com segredo | Nenhum conteúdo bruto em issue/correction ou logs | RF10/RNF04 |
| T13 | Adapter Claude: último text, thinking, refusal, schema_failed, tool_use | Status mapeado e descarte correto | RF02 |
| T14 | Teste de pacote, ESM/CJS, sem peer Zod | Instalação via tarball local, exemplos executados | RF11/RF12 |
| T15 | Fuzz e propriedades | Nunca quebra em input dentro do limite; reparo idempotente; sem alterações em JSON válido compatível | RNF01/06 |

Nota: T07 pode invocar validação síncrona que detecta refinamento async após o callback iniciar; não prometer que callbacks definidos pela aplicação não serão executados. Transformação rejeitada se observada no resultado, não por tentativa de introspecção de schema. Fuzzing limitado por tempo e seed, com corpus de regressão após cada falha. Cobertura alvo ≥90% branches do core, mais 100% dos testes críticos. Usar mocks em vez de APIs pagas.

## 9. Benchmark reproduzível — plano, não resultado

### 9.1 Corpus

Proposta: 240 fixtures versionadas sintéticas, com oráculo revisado. Três tipos de schema (produto, perfil, payload aninhado), variados tamanhos e valores. Dados reais anonimizados e autorizados podem ampliar corpus em fase futura. Não contar casos sintéticos como incidência real de falhas.

| Grupo | Quantidade | Expectativa |
|---|---:|---|
| JSON válido e schema válido | 50 | aceitação sem mudança |
| Cerca/prosa recuperável | 35 | aceitação se extração single |
| Vírgulas finais seguras | 35 | aceitação com reparo permitido |
| Truncado/ambíguo/múltiplos documentos | 30 | rejeição |
| Schema/rule mismatch | 30 | rejeição |
| Status críticos de provedor (inclui texto válido) | 25 | rejeição |
| Adversarial (duplicatas, números, profundidade, chaves) | 35 | rejeição |
| **Total** | **240** | 120 aceites esperados em modo safe/single; 120 rejeições |

Formato JSONL (exemplo):
```json
{"id":"comma-001","input":"{\"stock\":10,}","schemaId":"stock-v1","category":"repairable","expected":{"ok":true,"data":{"stock":10}},"expectedChanges":["trailing_comma"],"critical":false}
```
Fixture de status usa objeto envelope em input. Para rejeições, oráculo registra código ou conjunto de códigos equivalentes; para dados aceitos, comparar valores estruturais. Versões e licenças do corpus, seeds e origem documentadas; separar desenvolvimento e holdout, não ajustar algoritmo ao holdout.

### 9.2 Baselines obrigatórios

| Baseline | Configuração e comparação |
|---|---|
| B0 JSON.parse + Ajv | Estrito e pré-compilado, sem tratamento de status ou extração |
| B1 jsonrepair + Ajv | Modo recomendado e pinado, comparar aceites truncados |
| B2 llm-json-repair | Usar repairJson e schema equivalente conforme docs; registrar política e opções disponíveis |
| B3 toolcall-guard | Apenas subconjunto de argumentos e schema suportado; medir coerção/descarte de campos separadamente |
| B4 StructGuard strict | Sem opt-in, schema e status |
| B5 StructGuard safe | single + safe, mesmo schema |
| B6 composição manual segura | Scanner/status/reparo equivalente implementado em baseline transparente; comparação de DX e overhead |
| B7 wrappers de geração (Instructor/AI SDK) | Mock provider, mesmas respostas e budget; comparação do fluxo de retry, não microbenchmark de parsing |

Fixar versão exata de dependências/commit, Node, OS/CPU/RAM, lockfile e seed. Mapear schemas equivalentes entre Ajv/Zod/Standard Schema; unsupported = N/A, nunca contar como falha. Separar modo padrão e modo conservador quando concorrente oferecer ambos. Para todos os comparáveis, testar também integração do mesmo envelope normalizado; marcar adapters indisponíveis e comparações não equivalentes. Reportar casos por categoria e oráculo, em vez de apenas taxa de parsing.

### 9.3 Medição

1. Usar Node performance.now() ou perf_hooks; CPU/memória fixas, processo isolado por configuração, sem rede.
2. Pré-compilar schemas; medir cold start/compile separadamente.
3. Para cada configuração e tamanho 1 KiB, 10 KiB, 100 KiB e limite de 256 KiB, realizar 200 warmups e ≥1000 operações medidas em 5 execuções, mesmas fixtures embaralhadas com seed. Avaliar também rejeições adversariais.
4. Reportar p50/p95/p99 em ms, throughput ops/s e RSS/heap em processos isolados, controlar GC/ruído e indicar variabilidade. Não subtrair artificialmente overhead de somente um candidato.
5. Medir gzip e dependências transitivas com bundle de referência, não confundir tamanho de npm tarball com bundle.
6. Recuperação mock: sequência determinística de falha recuperável→sucesso, falha persistente, status fatal, timeout; contar callbacks, medir falsos aceites e alterações.
7. Opcional futuro, após autorização de custos: mesmas tarefas com modelos/versionamento, temperatura quando suportada, schema e configuração equivalentes; registrar respostas e usage sanitizado; pelo menos 3 execuções por cenário, estimar intervalos de incerteza e não extrapolar taxas pequenas.

Resultado esperado no formato:

```text
baseline,category,n,correct_accept,false_accept,false_reject,
fidelity,p50_ms,p95_ms,p99_ms,peak_rss_mb,callbacks,version
```

Todos os números no PRD são metas: p95 ≤5 ms (10 KiB pré-compilado no hardware reportado), 0 falso aceite em crítico, 100% preservação de válidos normais, fidelidade 100% em reparos aceitos, ≥30% de recuperação dentro da classe reparável. Relatar falsos rejeites por política strict vs safe, precisão de recuperação e respectivos denominadores. Zero observações não prova risco zero. Comparação econômica só com métricas reais e custo de todas as tentativas (inclusive falhas).

## 10. Backlog técnico e etapas de execução

| ID | Tarefa | Dependência | Estimativa relativa | Critério de aceite |
|---|---|---|---|---|
| B01 | Spike concorrentes e corpus | — | M | 240 fixtures planejadas, primeiros 30 casos críticos e matriz de versões/API |
| B02 | Setup, tipos, build | B01 | S | tsc, Vitest, pacote local |
| B03 | Normalizer e Anthropic adapter | B02 | S | T02/T13 |
| B04 | Tokenizer, limites e extração | B02 | L | T01/T03/T09, teste adversarial linear |
| B05 | Vírgulas finais e trilha | B04 | M | T04, nenhuma mutação não rastreada |
| B06 | Ajv adapter | B04 | M | T05/T06 |
| B07 | Zod/regras/resultado | B06 | M | T07/T08; validação e tipos |
| B08 | Callback recovery | B03/B07 | M | T10/T11/T12 |
| B09 | Medir e reforçar integridade | B05–B08 | L | T15; resultados com versões, divergências e revisão |
| B10 | Docs e tarball | B09 | M | T14 e release gate de PRD |
| B11 | Feedback piloto | B10 | M | tempo de integração e feedback documentados |
| B12 | CLI/Standard Schema | B11 | L | novo RFC, não romper semver |

S/M/L são tamanho relativo (não horas). Caminho crítico B02→B04→B06→B07→B08→B09→B10; priorizar scanner e diferenciação antes de investir em adapters adicionais.

## 11. ADRs propostas

| ADR | Escolha proposta | Alternativa considerada | Trade-off / reavaliação |
|---|---|---|---|
| 001 | Biblioteca post-hoc, core puro | Wrapper SDK ou proxy | Menor lock-in; não observa status se caller não informar |
| 002 | Parsing nativo + scanner leve | Parser permissivo genérico | Controle de integridade; maior esforço para scanner, revisão/fuzz obrigatórios |
| 003 | Reparo whitelist conservador | jsonrepair irrestrito | Menos falsos aceites, menos reparabilidade |
| 004 | Ajv Draft-07 e Zod 4 | Motor próprio, Standard Schema primeiro | Ecossistema maduro; suporte de schemas limitado e validação síncrona |
| 005 | Result union | Exceção em toda falha | Fluxo explícito; documentação de erros de configuração |
| 006 | Callback recovery e zero retry padrão | Integrar provedores e repetir automaticamente | Menos surpresa de custo; não garante cancelamento remoto |
| 007 | Um pacote e subpath exports | Monorepo multi-pacotes | Menor manutenção; isolar deps opcionais |
| 008 | Sem mutação semântica | Coerção/defaults/salvamento parcial | Dados confiáveis; alguns casos úteis rejeitados |
| 009 | Configuração de schemas confiáveis | Schema remoto dinâmico | Reduz riscos de compilação/rede; não atender schema arbitrário |
| 010 | Node inicialmente | Browser, Edge, Python/PHP | Menor superfície; expansão por demanda |

Todas as ADRs são propostas. Spikes devem testar alternativas e registrar motivação definitiva, consequências e data de aprovação.

## 12. Riscos e questões abertas

- Scanner: implementação incorreta pode ser pior que reparador maduro; provar com property tests, corpus e análise de complexidade. Considerar tokenizer existente licenciado.
- JSON Schema: Draft-07 pode ser insuficiente para clientes com 2020-12; não prometer suporte. Referências internas e formatos requerem testes.
- Numéricos: precisão decimal arbitrária fora do escopo; contratos monetários devem usar strings ou inteiros de unidades mínimas.
- Adapter Zod: transformações e refinamentos são código confiável; validar equivalência de valor e evitar alegar sandbox. Se complexidade alta, liberar inicialmente Ajv e adiar Zod com alteração explícita do PRD.
- Recovery: custos e side effects dependem do caller; limites não abrangem retries internos sem cooperação.
- Conteúdo final de provider: classificação pode mudar com novas versões; pin e registrar fixtures; unknown falha por padrão.
- Dependências: confirmar versões, licenças, manutenção e compatibilidade dos pacotes, inclusive concorrentes, antes de publicar.
- Nome StructGuard: provisório, não consultar disponibilidade nem registrar marca nesta etapa.
- Benchmark: nenhum benchmark executado neste documento; metas não são evidência de desempenho ou adoção.

## 13. Definition of done

1. Requisitos P0 RF01–RF12 e RNF01–09 aceitos ou desvios formalmente aprovados.
2. Build, lint, testes, tipos, adversarial/fuzz e pacote local passam; zero falha crítica conhecida.
3. Benchmark reproduzível com concorrentes diretos, versões e limitações publicáveis; comparação não equivalente marcada.
4. README inglês: instalação, quickstart, status, schema, exemplos, diagnóstico, recovery opt-in, segurança e limitações.
5. LICENSE, SECURITY, CONTRIBUTING, CHANGELOG e regras de semver.
6. Sem repo, issues, deploy ou publicação NPM sem autorização explícita. Próxima etapa é aprovar ADRs e criar spike local, não executar publicação.

## 14. Referências técnicas

Consultas documentais em 24/12/2026; URLs móveis, versões/commits devem ser fixados na implementação.

- [T1] Claude, structured output failure: <https://platform.claude.com/docs/en/build-with-claude/structured-outputs/output-that-never-matches>
- [T2] Claude, migração e status: <https://platform.claude.com/docs/en/models/opus-5-6/migration-guide?from-model=opus-4-5>
- [T3] jsonrepair: <https://github.com/josdejong/jsonrepair>
- [T4] Ajv security: <https://ajv.js.org/security.html>
- [T5] Ajv, modificação de dados: <https://ajv.js.org/guide/modifying-data.html>
- [T6] Ajv API: <https://github.com/ajv-validator/ajv>
- [T7] Zod safeParse e inferência: <https://github.com/colinhacks/zod>
- [T8] llm-json-repair: <https://github.com/eugenepokalyuk/llm-json-repair>
- [T9] toolcall-guard: <https://github.com/Ayubjon/toolcall-guard>
- [T10] Instructor JS: <https://github.com/567-labs/instructor-js>
- [T11] Vercel AI SDK: <https://github.com/vercel/ai/blob/main/content/docs/07-reference/05-ai-sdk-errors/ai-no-object-generated-error.mdx>
