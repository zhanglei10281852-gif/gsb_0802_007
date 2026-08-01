# Artifact provenance API

This service receives a build attestation, evaluates its required evidence, and
keeps an in-memory, append-only provenance record for each artifact digest.
It is intentionally small enough to run without infrastructure, while keeping
the delivery concerns that matter to callers: request idempotency, concurrent
submissions for one artifact, stable inspection output, and clear failure
responses.

## Run

```powershell
npm ci
npm test
npm run smoke
npm start
```

`POST /v1/attestations` accepts an `x-idempotency-key` header and a JSON body
with `artifact.digest`, `artifact.component`, and `checks`. Each check has a
`name` and a `status` of `passed`, `failed`, or `skipped`. A successful record
requires the `signature` and `builder` checks to pass and no check to fail.

`GET /v1/artifacts/:digest` returns the latest stable record and its bounded
history. `GET /health` is provided for process-level smoke checks.

The current implementation is deliberately centralized in
`src/provenance-service.mjs`. It is correct and covered by tests, but the
request ledger, transition decisions, verification execution, and response
projection currently share one class.
