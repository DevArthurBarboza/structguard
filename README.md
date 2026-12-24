# StructGuard — proof of concept (work in progress)

Experimental TypeScript implementation of provider-aware JSON integrity validation.
Not a published package, not production-ready, no SDK or API key required.

## Run

Node 24.24.0 was used for this experiment.

```sh
npm ci --ignore-scripts
npm test
npm run bench
```

Results are written to `out/bench.json` and `out/corpus.json`.
`out/test.log` and `out/bench.log` are the captured original run logs.
The corpus has 240 synthetic cases. It is not a representative production dataset.

## Example

```ts
import { createGuard, zodValidator } from './src/index.js';
import { z } from 'zod';

const guard = createGuard({
  validator: zodValidator(z.strictObject({ sku: z.string(), stock: z.number().int().nonnegative() })),
  extraction: 'single',
  repair: 'safe'
});
const result = guard.validate({ status: 'complete', text: '{"sku":"SKU-1","stock":2,}' });
if (result.ok) console.log(result.data);
else console.error(result.errors);
```

For Anthropic final messages, call `fromAnthropic(message)` before validation.
`guard.execute` optionally accepts a caller-owned asynchronous generator and bounded retry options.
Neither execution nor validation automatically contacts providers. Retrying generators must be side-effect free
and honor AbortSignal; remote cancellation is not guaranteed.

## Scope and known gaps

- POC, not full PRD implementation: strict grammar preflight with bounded recursion rather than the proposed iterative scanner.
- Only trailing comma repair and conservative extraction; no general repair, no streaming.
- Hard-coded limits; simplified errors/changes, no attempt history; trusted validators/rules only.
- No full numeric decimal fidelity, no isolated execution of callbacks or schema validators.
- No holdout, fuzz campaign, multi-runtime release tests, full-size benchmark or security audit.
- Benchmark dependencies are pinned together for the experiment; future package must isolate optional dependencies.
- `toolcall-guard` returned HTTP 404 on NPM and was not benchmarked. No competitor code was emulated.
- Package private, license UNLICENSED pending approval (MIT is the proposed eventual license).
- Public source repository; no NPM publication yet.

## Documentation

- [Product requirements (Portuguese)](docs/PRD.md)
- [Technical specification (Portuguese)](docs/SPEC_TECNICA.md)
- [Proof-of-concept report (Portuguese)](docs/RELATORIO_POC.md)
- [Release readiness and remaining work (Portuguese)](docs/STATUS_MVP.md)

The package is deliberately private in NPM metadata and UNLICENSED until the release license is approved; public source visibility alone does not grant an open-source license.
