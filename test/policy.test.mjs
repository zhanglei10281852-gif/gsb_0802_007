import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateSubmission, normalizeSubmission } from '../src/policy.mjs'
import { ApiError } from '../src/errors.mjs'
import { validSubmission } from '../test-support/helpers.mjs'

test('normalizes checks into a deterministic name order', () => {
  const normalized = normalizeSubmission(validSubmission({
    checks: [
      { name: 'signature', status: 'passed' },
      { name: 'builder', status: 'passed' },
      { name: 'license', status: 'passed' }
    ]
  }))
  assert.deepEqual(normalized.checks.map((check) => check.name), ['builder', 'license', 'signature'])
})

test('rejects duplicate check names before evaluating a submission', () => {
  assert.throws(
    () => normalizeSubmission(validSubmission({
      checks: [
        { name: 'signature', status: 'passed' },
        { name: 'signature', status: 'passed' }
      ]
    })),
    (error) => error instanceof ApiError && error.code === 'invalid_check_name'
  )
})

test('requires both signature and builder evidence', async () => {
  const result = await evaluateSubmission(normalizeSubmission(validSubmission({
    checks: [
      { name: 'signature', status: 'passed' },
      { name: 'builder', status: 'skipped' }
    ]
  })))
  assert.deepEqual(result, { state: 'rejected', reasons: ['required:builder'] })
})
