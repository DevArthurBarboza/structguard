# Security policy

StructGuard is a prerelease. Report suspected vulnerabilities privately using GitHub's private vulnerability reporting if enabled; otherwise open a non-sensitive issue to request a private contact. Do not post secrets, customer data, exploit payloads from production, or identifiable model responses in public issues.

Validate data before performing side effects. Schemas, validators, rules, and generation callbacks are trusted application code; they are not sandboxed. The library checks completion status only when the caller supplies it, rejects unsafe keys and duplicate keys, and never executes tool calls. Synchronous validation cannot be preempted by AbortSignal. Numeric values use JavaScript numbers; use decimal strings for exact monetary values. No automatic network calls or telemetry.
