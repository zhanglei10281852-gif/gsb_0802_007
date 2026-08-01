import { createApiServer } from './http.mjs'
import { ProvenanceService } from './provenance-service.mjs'

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '127.0.0.1'
const server = createApiServer(new ProvenanceService())

server.listen(port, host, () => {
  console.log(`artifact-provenance-api listening on http://${host}:${port}`)
})
