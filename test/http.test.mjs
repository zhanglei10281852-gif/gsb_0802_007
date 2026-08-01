import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiServer } from '../src/http.mjs'
import { ProvenanceService } from '../src/provenance-service.mjs'
import { listen, validSubmission } from '../test-support/helpers.mjs'

test('serves health and the attestation lifecycle over HTTP', async (t) => {
  const server = createApiServer(new ProvenanceService())
  const baseUrl = await listen(server)
  t.after(() => server.close())

  const health = await fetch(`${baseUrl}/health`)
  assert.deepEqual(await health.json(), { ok: true })

  const body = validSubmission()
  const accepted = await fetch(`${baseUrl}/v1/attestations`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-idempotency-key': 'http-request-one'
    },
    body: JSON.stringify(body)
  })
  assert.equal(accepted.status, 202)
  assert.equal((await accepted.json()).state, 'verified')

  const record = await fetch(`${baseUrl}/v1/artifacts/${encodeURIComponent(body.artifact.digest)}`)
  assert.equal(record.status, 200)
  assert.equal((await record.json()).artifact.component, 'checkout-api')
})

test('does not turn a malformed payload into a process failure', async (t) => {
  const server = createApiServer(new ProvenanceService())
  const baseUrl = await listen(server)
  t.after(() => server.close())
  const response = await fetch(`${baseUrl}/v1/attestations`, {
    method: 'POST',
    headers: { 'x-idempotency-key': 'http-request-two' },
    body: '{'
  })
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error, 'invalid_json')
})
