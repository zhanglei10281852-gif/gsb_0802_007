import { createHash } from 'node:crypto'
import { ApiError } from './errors.mjs'

const digestPattern = /^sha256:[a-f0-9]{64}$/
const knownStatuses = new Set(['passed', 'failed', 'skipped'])
const requiredChecks = new Set(['signature', 'builder'])

export function normalizeSubmission (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'invalid_payload', 'Attestation body must be an object')
  }

  const artifact = value.artifact
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new ApiError(400, 'invalid_artifact', 'artifact must be an object')
  }
  if (typeof artifact.digest !== 'string' || !digestPattern.test(artifact.digest)) {
    throw new ApiError(400, 'invalid_digest', 'artifact.digest must be a sha256 digest')
  }
  if (typeof artifact.component !== 'string' || artifact.component.trim().length === 0) {
    throw new ApiError(400, 'invalid_component', 'artifact.component is required')
  }
  if (!Array.isArray(value.checks) || value.checks.length === 0) {
    throw new ApiError(400, 'invalid_checks', 'checks must be a non-empty array')
  }

  const seen = new Set()
  const checks = value.checks.map((check) => {
    if (!check || typeof check !== 'object' || Array.isArray(check)) {
      throw new ApiError(400, 'invalid_check', 'every check must be an object')
    }
    if (typeof check.name !== 'string' || check.name.trim().length === 0 || seen.has(check.name)) {
      throw new ApiError(400, 'invalid_check_name', 'check names must be unique non-empty strings')
    }
    if (!knownStatuses.has(check.status)) {
      throw new ApiError(400, 'invalid_check_status', 'check status must be passed, failed, or skipped')
    }
    seen.add(check.name)
    return { name: check.name, status: check.status }
  }).sort((left, right) => left.name.localeCompare(right.name))

  return {
    artifact: { digest: artifact.digest, component: artifact.component.trim() },
    checks,
    source: typeof value.source === 'string' ? value.source.trim() : ''
  }
}

export function fingerprint (submission) {
  return createHash('sha256').update(JSON.stringify(submission)).digest('hex')
}

export async function evaluateSubmission (submission) {
  const byName = new Map(submission.checks.map((check) => [check.name, check.status]))
  const missing = [...requiredChecks].filter((name) => byName.get(name) !== 'passed')
  const failed = submission.checks.filter((check) => check.status === 'failed').map((check) => check.name)
  const reasons = []
  if (missing.length > 0) reasons.push(...missing.map((name) => `required:${name}`))
  if (failed.length > 0) reasons.push(...failed.map((name) => `failed:${name}`))

  return reasons.length === 0
    ? { state: 'verified', reasons: [] }
    : { state: 'rejected', reasons: [...new Set(reasons)].sort() }
}
