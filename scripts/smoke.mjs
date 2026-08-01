import assert from 'node:assert/strict'
import { createApiServer } from '../src/http.mjs'
import { ProvenanceService } from '../src/provenance-service.mjs'
import { listen, validSubmission } from '../test-support/helpers.mjs'

const server = createApiServer(new ProvenanceService())
const baseUrl = await listen(server)

try {
  const response = await fetch(`${baseUrl}/v1/attestations`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-idempotency-key': 'smoke-request'
    },
    body: JSON.stringify(validSubmission())
  })
  assert.equal(response.status, 202)
  const record = await fetch(`${baseUrl}/v1/artifacts/${encodeURIComponent(validSubmission().artifact.digest)}`)
  assert.equal(record.status, 200)
  console.log('HTTP smoke check passed')
} finally {
  await new Promise((resolve) => server.close(resolve))
}
