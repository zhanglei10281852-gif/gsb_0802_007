import { ApiError } from './errors.mjs'

const clone = (value) => structuredClone(value)
const historyLimit = 12

/**
 * Owns the provenance record for every artifact digest and is the single
 * authority on state transitions: beginning a verification, resolving it to a
 * stable state, and restoring the previous stable record after a failure.
 */
export class ArtifactRecordStore {
  constructor ({ clock = () => new Date() } = {}) {
    this.clock = clock
    this.records = new Map()
    this.sequence = 0
  }

  beginVerification (submission) {
    const digest = submission.artifact.digest
    const prior = this.records.get(digest)
    const receivedAt = this.clock().toISOString()
    const record = {
      artifact: clone(submission.artifact),
      state: 'verifying',
      reasons: [],
      version: (prior?.version ?? 0) + 1,
      updatedAt: receivedAt,
      history: this.#append(prior?.history ?? [], {
        state: 'verifying',
        at: receivedAt,
        source: submission.source
      })
    }
    this.records.set(digest, record)
    return { digest, prior, record, source: submission.source }
  }

  resolveVerification (transition, outcome) {
    const updatedAt = this.clock().toISOString()
    const record = {
      ...transition.record,
      state: outcome.state,
      reasons: [...outcome.reasons],
      updatedAt,
      history: this.#append(transition.record.history, {
        state: outcome.state,
        at: updatedAt,
        source: transition.source
      })
    }
    this.records.set(transition.digest, record)
    return record
  }

  restoreStableRecord (transition) {
    if (transition.prior === undefined) {
      this.records.delete(transition.digest)
    } else {
      this.records.set(transition.digest, transition.prior)
    }
  }

  requireRecord (digest) {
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

  #append (history, entry) {
    return [...history, { sequence: ++this.sequence, ...entry }].slice(-historyLimit)
  }
}
