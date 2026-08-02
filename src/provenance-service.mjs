import { evaluateSubmission, fingerprint, normalizeSubmission } from './policy.mjs'
import { ArtifactRecordStore } from './artifact-records.mjs'
import { IdempotencyStore } from './idempotency-store.mjs'
import { CoalescedExecutions } from './coalesced-executions.mjs'

const clone = (value) => structuredClone(value)

/**
 * Coordinates submission handling without owning any mutable state itself:
 * the idempotency store answers replays, coalesced executions merge in-flight
 * verifications, and the record store owns state transitions and recovery.
 * The verification strategy (`evaluate`) can be replaced independently.
 */
export class ProvenanceService {
  constructor ({
    clock = () => new Date(),
    evaluate = evaluateSubmission,
    records,
    idempotency,
    executions
  } = {}) {
    this.evaluate = evaluate
    this.records = records ?? new ArtifactRecordStore({ clock })
    this.idempotency = idempotency ?? new IdempotencyStore()
    this.executions = executions ?? new CoalescedExecutions()
  }

  async submit (body, idempotencyKey) {
    const key = this.idempotency.requireKey(idempotencyKey)
    const submission = normalizeSubmission(body)
    const requestFingerprint = fingerprint(submission)

    const replay = this.idempotency.replay(key, requestFingerprint)
    if (replay) {
      return { ...replay, replayed: true }
    }

    const response = await this.executions.run(
      submission.artifact.digest,
      () => this.#verify(submission)
    )
    this.idempotency.remember(key, requestFingerprint, response)
    return { ...clone(response), replayed: false }
  }

  getArtifact (digest) {
    return this.records.requireRecord(digest)
  }

  async #verify (submission) {
    const transition = this.records.beginVerification(submission)
    try {
      const outcome = await this.evaluate(submission)
      const record = this.records.resolveVerification(transition, outcome)
      return {
        artifact: clone(record.artifact),
        state: record.state,
        reasons: [...record.reasons],
        version: record.version,
        updatedAt: record.updatedAt
      }
    } catch (error) {
      this.records.restoreStableRecord(transition)
      throw error
    }
  }
}
