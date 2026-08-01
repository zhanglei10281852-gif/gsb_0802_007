import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '../src/errors.mjs'
import { ProvenanceService } from '../src/provenance-service.mjs'
import { digest, validSubmission } from '../test-support/helpers.mjs'

const fixedClock = () => new Date('2026-08-02T08:00:00.000Z')

test('coalesces concurrent submissions for one artifact into one verification', async () => {
  let release
  let calls = 0
  const gate = new Promise((resolve) => { release = resolve })
  const service = new ProvenanceService({
    clock: fixedClock,
    evaluate: async (submission) => {
      calls += 1
      await gate
      return { state: 'verified', reasons: [] }
    }
  })
  const body = validSubmission()
  const first = service.submit(body, 'request-one')
  const second = service.submit(body, 'request-two')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)
  release()

  const [one, two] = await Promise.all([first, second])
  assert.equal(one.state, 'verified')
  assert.equal(two.state, 'verified')
  assert.equal(one.version, 1)
  assert.equal(two.version, 1)
  assert.equal(service.getArtifact(body.artifact.digest).history.length, 2)
})

test('replays identical idempotency requests without evaluating twice', async () => {
  let calls = 0
  const service = new ProvenanceService({
    clock: fixedClock,
    evaluate: async () => {
      calls += 1
      return { state: 'verified', reasons: [] }
    }
  })
  const body = validSubmission()
  const first = await service.submit(body, 'request-one')
  const replay = await service.submit(body, 'request-one')
  assert.equal(first.replayed, false)
  assert.equal(replay.replayed, true)
  assert.equal(calls, 1)
})

test('rejects reuse of an idempotency key for different data', async () => {
  const service = new ProvenanceService({ clock: fixedClock })
  await service.submit(validSubmission(), 'request-one')
  await assert.rejects(
    service.submit(validSubmission({ artifact: { digest: digest('b'), component: 'worker' } }), 'request-one'),
    (error) => error instanceof ApiError && error.code === 'idempotency_conflict'
  )
})

test('keeps a rejected evaluation visible through the artifact read model', async () => {
  const service = new ProvenanceService({ clock: fixedClock })
  const body = validSubmission({ checks: [
    { name: 'signature', status: 'passed' },
    { name: 'builder', status: 'failed' }
  ] })
  const result = await service.submit(body, 'request-one')
  assert.deepEqual(result.reasons, ['failed:builder', 'required:builder'])
  const record = service.getArtifact(body.artifact.digest)
  assert.equal(record.state, 'rejected')
  assert.equal(record.history.at(-1).state, 'rejected')
})

test('restores the previous artifact record when a verifier throws', async () => {
  const service = new ProvenanceService({ clock: fixedClock })
  const body = validSubmission()
  await service.submit(body, 'request-one')
  service.evaluate = async () => { throw new Error('verifier unavailable') }
  await assert.rejects(service.submit(body, 'request-two'), /verifier unavailable/)
  assert.equal(service.getArtifact(body.artifact.digest).state, 'verified')
})
