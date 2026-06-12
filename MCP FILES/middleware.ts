import { Request, Response, NextFunction } from 'express'
import { resolveTokenToTenant, TenantContext } from './token-resolver'

export interface AuthenticatedRequest extends Request {
  tenantContext: TenantContext
  calledBy: 'claude_desktop' | 'cowork' | 'orion_edge_fn' | 'n8n' | 'unknown'
  sessionId?: string
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer token' })
    return
  }

  const token = authHeader.slice(7)

  // Partner can pass project_id as query param or header to select active connection
  const requestedProjectId = (
    req.query['project_id'] as string | undefined
  ) ?? (
    req.headers['x-project-id'] as string | undefined
  )

  try {
    const tenantContext = await resolveTokenToTenant(token, requestedProjectId)
    const authedReq = req as AuthenticatedRequest
    authedReq.tenantContext = tenantContext

    // Caller detection
    const ua = req.headers['user-agent'] ?? ''
    const callerHeader = req.headers['x-advnt-caller'] as string | undefined
    if (callerHeader) {
      authedReq.calledBy = callerHeader as AuthenticatedRequest['calledBy']
    } else if (ua.toLowerCase().includes('claude') || ua.toLowerCase().includes('anthropic')) {
      authedReq.calledBy = 'claude_desktop'
    } else if (ua.toLowerCase().includes('n8n')) {
      authedReq.calledBy = 'n8n'
    } else {
      authedReq.calledBy = 'unknown'
    }

    authedReq.sessionId = req.headers['x-session-id'] as string | undefined

    next()
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Authentication failed'
    res.status(401).json({ error: message })
  }
}
