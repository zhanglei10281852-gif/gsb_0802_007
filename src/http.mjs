import { createServer } from 'node:http'
import { asApiError, ApiError } from './errors.mjs'

const jsonHeaders = { 'content-type': 'application/json; charset=utf-8' }

function send (response, statusCode, body) {
  response.writeHead(statusCode, jsonHeaders)
  response.end(JSON.stringify(body))
}

async function readJson (request) {
  let raw = ''
  for await (const chunk of request) {
    raw += chunk
    if (raw.length > 64 * 1024) {
      throw new ApiError(413, 'payload_too_large', 'JSON payload exceeds 64 KiB')
    }
  }
  if (!raw) throw new ApiError(400, 'invalid_json', 'JSON payload is required')
  try {
    return JSON.parse(raw)
  } catch {
    throw new ApiError(400, 'invalid_json', 'Request body must contain valid JSON')
  }
}

export function createApiServer (service) {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (request.method === 'GET' && url.pathname === '/health') {
        send(response, 200, { ok: true })
        return
      }
      if (request.method === 'POST' && url.pathname === '/v1/attestations') {
        const body = await readJson(request)
        const result = await service.submit(body, request.headers['x-idempotency-key'])
        send(response, result.replayed ? 200 : 202, result)
        return
      }
      if (request.method === 'GET' && url.pathname.startsWith('/v1/artifacts/')) {
        const digest = decodeURIComponent(url.pathname.slice('/v1/artifacts/'.length))
        send(response, 200, service.getArtifact(digest))
        return
      }
      throw new ApiError(404, 'route_not_found', 'Route does not exist')
    } catch (error) {
      const known = asApiError(error)
      send(response, known.statusCode, {
        error: known.code,
        message: known.message,
        ...(known.details ? { details: known.details } : {})
      })
    }
  })
}
