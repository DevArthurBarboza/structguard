# StructGuard

Provider-aware, fail-closed validation and safe repair of structured AI outputs.

**Status:** beta candidate, not production-ready. This repository is public and MIT-licensed. The npm package is not published until a release is explicitly made.

## Quickstart

Node.js 22 or newer. After a beta is published:

```sh
npm install structguard@beta
```

Until then, clone the repository and run `npm ci --ignore-scripts`, `npm test`, `npm run build`, and `npm pack`.

```ts
import { createGuard } from 'structguard/core';
import { jsonSchema } from 'structguard/json-schema';

const guard = createGuard({
  validator: jsonSchema({
    type: 'object',
    properties: { sku: { type: 'string' }, stock: { type: 'integer', minimum: 0 } },
    required: ['sku', 'stock'],
    additionalProperties: false
  }),
  extraction: 'single',
  repair: 'safe'
});

const result = guard.validate({ status: 'complete', text: '{"sku":"SKU-1","stock":2,}' });
if (result.ok) console.log(result.data);
else console.error(result.errors);
```

For inferred types, install optional peer Zod 4 (`npm install zod@^4`):

```ts
import { createGuard } from 'structguard/core';
import { zodValidator } from 'structguard/zod';
import { z } from 'zod';

const guard = createGuard({
  validator: zodValidator(z.strictObject({ sku: z.string(), stock: z.number().int() }))
});
const result = guard.validate('{"sku":"SKU-1","stock":2}');
if (result.ok) console.log(result.data.sku);
```

## Policies

- Strict parsing by default; safe mode only removes redundant trailing commas. Single extraction permits restricted prose or a single Markdown fence. Ambiguity or incompleteness is rejected.
- Use a normalized envelope to reject provider failure/refusal/truncation before parsing. Set `requireStatus: true` to require metadata. For Anthropic final messages use `fromAnthropic` from `structguard/adapters/anthropic`.
- No automatic coercion, filling fields, tool execution, network or telemetry. Duplicate keys, unsafe prototype names and unsafe integers are rejected. JSON Schema Draft-07 is supported via Ajv; Zod is optional. Validator/rule code is trusted, not sandboxed.
- `validate` returns a discriminated result with errors, changes and attempt count. Dynamic paths and raw errors are redacted by default; changes use UTF-16 offsets. In successful results, data is deeply frozen.
- Limits: default 256 KiB (cap 1 MiB), depth 64 (cap 128), 50,000 scanner tokens (cap 200,000), 32 changes (cap 128), 20 issues (cap 50). Configure via `limits`.
- `guard.execute(generate, options)`: caller-owned asynchronous generation, zero retries by default, up to 3 additional attempts; timeout, AbortSignal, and attempt history. Set `allowRegeneration` to permit retries on invalid/incomplete output. The callback receives codes only; avoid side effects, and honor AbortSignal. Timeout does not preempt synchronous validation or guarantee remote cancellation.
- Decimal fractions use JavaScript floating-point representation; use strings for exact decimal semantics. JSON schema conformity is not factual verification or authorization.

## Development and verification

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm run bench
npm run pack:check
```

The benchmark is synthetic, not a production incidence estimate. The original PoC results live in `out/`; the hardening test includes 1,000 valid/truncated pairs. GitHub Actions tests Node 22 and 24. Package smoke tests install the tarball in a temporary consumer and check ESM, CommonJS and type inference.

## Documentation

- [Product requirements (Portuguese)](docs/PRD.md)
- [Technical specification (Portuguese)](docs/SPEC_TECNICA.md)
- [Original PoC report (Portuguese)](docs/RELATORIO_POC.md)
- [Release readiness (Portuguese)](docs/STATUS_MVP.md)
- [Release instructions](docs/RELEASE.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

MIT · Arthur Gonçalves Barboza
