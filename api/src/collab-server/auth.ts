import {
  beforeHandleMessagePayload,
  Extension,
  onAuthenticatePayload,
} from '@hocuspocus/server'

import { decryptSession, UserType } from '@cedarjs/auth-dbauth-api'

import { getCurrentUser } from 'src/lib/auth.js'
import { db } from 'src/lib/db.js'
import { checkUserRole } from 'src/lib/utils'

// @hocuspocus/common's Unauthorized close code (not re-exported by the server).
const UNAUTHORIZED_CODE = 4401

export class JWTAuthExtension implements Extension {
  // onAuthenticate only runs when the connection opens, so check the session
  // again on every incoming message: once it has expired, close the
  // connection instead of applying the message. (getCurrentUser puts
  // sessionExpiresAt on the user; older sessions have none.)
  async beforeHandleMessage({ context }: beforeHandleMessagePayload) {
    const expiresAt = context.user?.sessionExpiresAt
    if (expiresAt && Date.now() > expiresAt) {
      throw Object.assign(new Error('Session expired'), {
        code: UNAUTHORIZED_CODE,
        reason: 'Session expired',
      })
    }
  }

  async onAuthenticate(
    data: onAuthenticatePayload
  ): Promise<{ user: UserType }> {
    const { documentName, context, requestHeaders } = data

    try {
      // Extract and validate session
      const cookies = requestHeaders.get('cookie') || ''
      const sessionCookie = cookies
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${process.env.COOKIE_NAME || 'session_'}`))

      if (!sessionCookie) {
        throw new Error('Session cookie required')
      }

      const sessionCookieValue = sessionCookie.substring(
        sessionCookie.indexOf('=') + 1
      )
      const [session] = decryptSession(sessionCookieValue)

      if (!session.id) {
        throw new Error('Invalid session: missing user ID')
      }

      // Get user information
      // Pass the whole session so getCurrentUser can enforce sessionExpiresAt
      // (it returns null for an expired session).
      const user: UserType = await getCurrentUser(session)
      if (!user) {
        throw new Error('User not found')
      }

      // Single database lookup for document permissions
      const permissions = await checkDocumentPermissions(documentName, user)

      if (!permissions.canRead) {
        throw new Error(
          `Access denied: requires ${permissions.accessRole} role or higher`
        )
      }

      // Store everything in context for use by Database extension
      context.user = user
      context.userId = user.id
      context.canRead = permissions.canRead
      context.canEdit = permissions.canEdit
      context.document = permissions.document
      context.documentPermissions = {
        access_role: permissions.accessRole,
        edit_role: permissions.editRole,
      }
      // IMPORTANT: Set connection as read-only if user can't edit
      if (!permissions.canEdit) {
        data.connectionConfig.readOnly = true
      }

      return { user }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : (error as { message?: string })?.message ||
            'Unknown authentication error'
      throw new Error(`Authentication failed: ${errorMessage}`)
    }
  }
}

export const checkDocumentPermissions = async (
  documentName: string,
  user: UserType
) => {
  // Get document permissions from database
  const doc = await db.document.findUnique({
    where: { name: documentName },
    select: {
      content: true,
      access_role: true,
      edit_role: true,
      title: true,
      type: true,
    },
  })

  // For new documents, use default permissions
  const accessRole = doc?.access_role || 'Restricted'
  const editRole = doc?.edit_role || 'Operator'

  // Check permissions
  const canRead = checkUserRole(accessRole, user)
  const canEdit = checkUserRole(editRole, user)

  return {
    document: doc,
    canRead,
    canEdit,
    accessRole,
    editRole,
  }
}
