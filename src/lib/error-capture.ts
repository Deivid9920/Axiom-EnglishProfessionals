// AXIOM — Error capture (for Engineering Agent consumption)

import { db } from '@/lib/db'
import { events } from '@/lib/events'
import { logger } from '@/lib/observability'
import {
  getSafeErrorCode,
  sanitizeErrorCode,
  sanitizeLogData,
  sanitizeLogString,
  sanitizeRequestUrl,
} from '@/lib/observability-sanitizer'
import crypto from 'crypto'

export async function captureError(opts: {
  name: string
  message: string
  stack?: string
  code?: string
  statusCode?: number
  requestUrl?: string
  requestMethod?: string
  requestId?: string
  userAgent?: string
  ipAddress?: string
  userId?: string
  metadata?: Record<string, unknown>
}) {
  const name = sanitizeLogString(opts.name)
  const message = sanitizeLogString(opts.message)
  const errorCode = sanitizeErrorCode(opts.code)
  const metadata = opts.metadata ? sanitizeLogData(opts.metadata) : {}
  const safeMetadata = errorCode ? { ...metadata, error_code: errorCode } : metadata
  const requestUrl = opts.requestUrl ? sanitizeRequestUrl(opts.requestUrl) : undefined
  const userAgent = opts.userAgent ? sanitizeLogString(opts.userAgent) : undefined
  const requestId = opts.requestId ? sanitizeLogString(opts.requestId) : undefined
  const userId = opts.userId ? sanitizeLogString(opts.userId) : undefined
  const stack = opts.stack ? sanitizeLogString(opts.stack) : undefined
  const fingerprintInput = `${name}|${message.slice(0, 100)}|${opts.statusCode || ''}`
  const fingerprint = crypto.createHash('sha256').update(fingerprintInput).digest('hex').slice(0, 16)

  try {
    const errorEvent = await db.errorEvent.create({
      data: {
        fingerprint,
        name,
        message,
        stack,
        statusCode: opts.statusCode,
        requestUrl,
        requestMethod: opts.requestMethod,
        requestId,
        userAgent,
        ipAddress: null,
        userId,
        metadataJson: Object.keys(safeMetadata).length > 0 ? JSON.stringify(safeMetadata) : null,
      },
    })

    await events.publish({
      name: 'ERROR_DETECTED',
      producer: 'error_capture',
      producerUserId: userId,
      payload: {
        errorId: errorEvent.id,
        fingerprint,
        name,
        statusCode: opts.statusCode,
      },
    })

    logger.warn('error.captured', {
      error_id: errorEvent.id,
      fingerprint,
      name,
      status_code: opts.statusCode,
      request_id: requestId,
    })
  } catch (error) {
    // Error capture is best-effort; do not mask the error that triggered it.
    logger.error(
      'error.capture_failed',
      { request_id: requestId, error_code: getSafeErrorCode(error) },
      error instanceof Error ? error : undefined,
    )
  }
}
