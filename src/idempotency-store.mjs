import { ApiError } from './errors.mjs'

const clone = (value) => structuredClone(value)

/**
 * Tracks completed requests by idempotency key so identical requests can be
 * replayed and conflicting reuse of a key is rejected.
 */
export class IdempotencyStore {
  constructor () {
    this.entries = new Map()
  }

  requireKey (key) {
    if (typeof key !== 'string' || key.trim().length < 8) {
      throw new ApiError(400, 'invalid_idempotency_key', 'x-idempotency-key must contain at least 8 characters')
    }
    return key.trim()
  }

  replay (key, fingerprint) {
    const previous = this.entries.get(key)
    if (!previous) return undefined
    if (previous.fingerprint !== fingerprint) {
      throw new ApiError(409, 'idempotency_conflict', 'idempotency key was used for different content')
    }
    return clone(previous.response)
  }

  remember (key, fingerprint, response) {
    this.entries.set(key, { fingerprint, response })
  }
}
