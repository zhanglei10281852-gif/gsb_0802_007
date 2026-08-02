/**
 * Merges concurrent executions for the same key into one shared promise so a
 * single verification serves every in-flight request for an artifact.
 */
export class CoalescedExecutions {
  constructor () {
    this.pending = new Map()
  }

  run (key, task) {
    let execution = this.pending.get(key)
    if (!execution) {
      execution = task()
      this.pending.set(key, execution)
      execution.finally(() => this.pending.delete(key)).catch(() => {})
    }
    return execution
  }
}
