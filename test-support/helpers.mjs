export const digest = (suffix = 'a') => `sha256:${suffix.repeat(64)}`

export function validSubmission (overrides = {}) {
  return {
    artifact: {
      digest: digest(),
      component: 'checkout-api',
      ...(overrides.artifact ?? {})
    },
    checks: [
      { name: 'signature', status: 'passed' },
      { name: 'builder', status: 'passed' },
      { name: 'license', status: 'passed' }
    ],
    source: 'ci-run-1024',
    ...overrides
  }
}

export async function listen (server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  return `http://127.0.0.1:${address.port}`
}
