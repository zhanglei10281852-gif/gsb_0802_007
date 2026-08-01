import { ApiError } from './errors.mjs'
import { evaluateSubmission, fingerprint, normalizeSubmission } from './policy.mjs'

const clone = (value) => structuredClone(value)

export class ProvenanceService {
  constructor ({ clock = () => new Date(), evaluate = evaluateSubmission } = {}) {
    this.clock = clock
    this.evaluate = evaluate
    this.records = new Map()
    this.idempotency = new Map()
    this.inFlight = new Map()
    this.sequence = 0
  }

  async submit (body, idempotencyKey) {
    if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length < 8) {
      throw new ApiError(400, 'invalid_idempotency_key', 'x-idempotency-key must contain at least 8 characters')
    }
    const key = idempotencyKey.trim()
    const submission = normalizeSubmission(body)
    const requestFingerprint = fingerprint(submission)
    const previous = this.idempotency.get(key)
    if (previous) {
      if (previous.fingerprint !== requestFingerprint) {
        throw new ApiError(409, 'idempotency_conflict', 'idempotency key was used for different content')
      }
      return { ...clone(previous.response), replayed: true }
    }

    const digest = submission.artifact.digest
    let execution = this.inFlight.get(digest)
    if (!execution) {
      execution = this.#verifyAndRecord(submission)
      this.inFlight.set(digest, execution)
      execution.finally(() => this.inFlight.delete(digest)).catch(() => {})
    }

    const response = await execution
    this.idempotency.set(key, { fingerprint: requestFingerprint, response })
    return { ...clone(response), replayed: false }
  }

  getArtifact (digest) {
    const record = this.records.get(digest)
    if (!record) {
      throw new ApiError(404, 'artifact_not_found', 'No provenance record exists for this digest')
    }
    return clone({
      artifact: record.artifact,
      state: record.state,
      reasons: record.reasons,
      version: record.version,
      updatedAt: record.updatedAt,
      history: record.history
    })
  }

  async #verifyAndRecord (submission) {
    const digest = submission.artifact.digest
    const prior = this.records.get(digest)
    const version = (prior?.version ?? 0) + 1
    const receivedAt = this.clock().toISOString()
    const pending = {
      artifact: clone(submission.artifact),
      state: 'verifying',
      reasons: [],
      version,
      updatedAt: receivedAt,
      history: [...(prior?.history ?? []), {
        sequence: ++this.sequence,
        state: 'verifying',
        at: receivedAt,
        source: submission.source
      }].slice(-12)
    }
    this.records.set(digest, pending)

    try {
      const outcome = await this.evaluate(submission)
      const updatedAt = this.clock().toISOString()
      const resolved = {
        ...pending,
        state: outcome.state,
        reasons: [...outcome.reasons],
        updatedAt,
        history: [...pending.history, {
          sequence: ++this.sequence,
          state: outcome.state,
          at: updatedAt,
          source: submission.source
        }].slice(-12)
      }
      this.records.set(digest, resolved)
      return {
        artifact: clone(resolved.artifact),
        state: resolved.state,
        reasons: [...resolved.reasons],
        version: resolved.version,
        updatedAt: resolved.updatedAt
      }
    } catch (error) {
      this.records.set(digest, prior ?? null)
      if (prior === undefined) this.records.delete(digest)
      throw error
    }
  }
}
