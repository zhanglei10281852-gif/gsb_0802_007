export class ApiError extends Error {
  constructor (statusCode, code, message, details = undefined) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export function asApiError (error) {
  if (error instanceof ApiError) return error
  return new ApiError(500, 'internal_error', 'Unexpected service failure')
}
