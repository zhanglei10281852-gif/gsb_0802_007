import assert from 'node:assert/strict'
import test from 'node:test'
import { ArtifactRecordStore } from '../src/artifact-records.mjs'
import { IdempotencyStore } from '../src/idempotency-store.mjs'
import { CoalescedExecutions } from '../src/coalesced-executions.mjs'
import { digest, validSubmission } from '../test-support/helpers.mjs'

const fixedClock = () => new Date('2026-08-02T08:00:00.000Z')

test('record store restores the previous stable record after a failed transition', () => {
  const store = new ArtifactRecordStore({ clock: fixedClock })
  const submission = validSubmission()

  const stable = store.resolveVerification(
    store.beginVerification(submission),
    { state: 'verified', reasons: [] }
  )
  assert.equal(stable.version, 1)

  const failed = store.beginVerification(submission)
  assert.equal(store.requireRecord(submission.artifact.digest).state, 'verifying')
  store.restoreStableRecord(failed)

  const restored = store.requireRecord(submission.artifact.digest)
  assert.equal(restored.state, 'verified')
  assert.equal(restored.version, 1)
})

test('record store drops a digest whose first verification never stabilized', () => {
  const store = new ArtifactRecordStore({ clock: fixedClock })
  const submission = validSubmission()
  const transition = store.beginVerification(submission)
  store.restoreStableRecord(transition)
  assert.throws(
    () => store.requireRecord(submission.artifact.digest),
    (error) => error.code === 'artifact_not_found'
  )
})

test('record store bounds history to the most recent twelve entries', () => {
  const store = new ArtifactRecordStore({ clock: fixedClock })
  const submission = validSubmission()
  for (let round = 0; round < 8; round += 1) {
    const transition = store.beginVerification(submission)
    store.resolveVerification(transition, { state: 'verified', reasons: [] })
  }
  const record = store.requireRecord(submission.artifact.digest)
  assert.equal(record.version, 8)
  assert.equal(record.history.length, 12)
  assert.deepEqual(
    record.history.map((entry) => entry.sequence),
    [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
  )
})

test('idempotency store replays a stored response and rejects key conflicts', () => {
  const store = new IdempotencyStore()
  const response = { state: 'verified', version: 1 }
  store.remember('key-one', 'fingerprint-a', response)

  const replay = store.replay('key-one', 'fingerprint-a')
  assert.deepEqual(replay, response)
  replay.state = 'mutated'
  assert.equal(store.replay('key-one', 'fingerprint-a').state, 'verified')

  assert.throws(
    () => store.replay('key-one', 'fingerprint-b'),
    (error) => error.code === 'idempotency_conflict' && error.statusCode === 409
  )
  assert.equal(store.replay('key-two', 'fingerprint-a'), undefined)
})

test('idempotency store enforces the key format', () => {
  const store = new IdempotencyStore()
  assert.throws(
    () => store.requireKey('short'),
    (error) => error.code === 'invalid_idempotency_key' && error.statusCode === 400
  )
  assert.equal(store.requireKey('  padded-key  '), 'padded-key')
})

test('coalesced executions share one in-flight task per key', async () => {
  const executions = new CoalescedExecutions()
  let release
  let calls = 0
  const gate = new Promise((resolve) => { release = resolve })
  const task = async () => {
    calls += 1
    await gate
    return 'done'
  }

  const first = executions.run(digest(), task)
  const second = executions.run(digest(), task)
  executions.run(digest('b'), task)
  assert.equal(calls, 2)
  release()

  assert.equal(await first, 'done')
  assert.equal(await second, 'done')

  const after = executions.run(digest(), task)
  assert.equal(calls, 3)
  await after
})

test('coalesced executions release a key when the task rejects', async () => {
  const executions = new CoalescedExecutions()
  await assert.rejects(executions.run(digest(), async () => { throw new Error('boom') }), /boom/)
  await assert.rejects(executions.run(digest(), async () => { throw new Error('boom') }), /boom/)
})
