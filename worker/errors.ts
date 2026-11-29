// Erreurs du Worker (architecture §5.5, ADR-008). Toute erreur devient un ApiErrorBody normalisé :
// jamais de trace, de message SQL ni de nom de table dans la réponse.
import {
  HTTP_STATUS,
  type ApiErrorBody,
  type ErrorCode,
  type ErrorField,
} from '../shared/errors.ts'
import { json } from './http.ts'

type ServerErrorCode = Exclude<ErrorCode, 'network'>

export type AppErrorDetails = {
  fields?: Partial<Record<ErrorField, string>>
  items?: { trackIds?: number[]; guestIds?: number[] }
}

export class AppError extends Error {
  readonly code: ServerErrorCode
  readonly details: AppErrorDetails

  constructor(code: ServerErrorCode, details: AppErrorDetails = {}, options?: { cause?: unknown }) {
    super(code, options)
    this.name = 'AppError'
    this.code = code
    this.details = details
  }
}

export function toResponse(error: AppError, requestId: string, headers?: HeadersInit): Response {
  const body: ApiErrorBody = {
    error: {
      code: error.code,
      ...(error.details.fields ? { fields: error.details.fields } : {}),
      ...(error.details.items ? { items: error.details.items } : {}),
      requestId,
    },
  }
  return json(body, HTTP_STATUS[error.code], headers)
}
