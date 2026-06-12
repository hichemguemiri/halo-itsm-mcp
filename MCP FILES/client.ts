import { TenantContext } from '../auth/token-resolver'

interface HaloToken {
  access_token: string
  expires_at: number
}

// Per-connection token cache (keyed by connectionId)
const tokenCache = new Map<string, HaloToken>()

export async function getHaloToken(ctx: TenantContext): Promise<string> {
  const conn = ctx.activeConnection
  if (!conn) throw new Error('No active Halo connection. Use halo_list_projects to select a project.')

  const cached = tokenCache.get(conn.connectionId)
  if (cached && cached.expires_at > Date.now() + 60_000) {
    return cached.access_token
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: conn.haloClientId,
    client_secret: conn.haloClientSecret,
    scope: conn.haloScope,
  })

  const res = await fetch(`${conn.haloBaseUrl}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Halo auth failed (${res.status}): ${text}`)
  }

  const data = await res.json() as { access_token: string; expires_in: number }
  const token: HaloToken = {
    access_token: data.access_token,
    expires_at: Date.now() + data.expires_in * 1000,
  }
  tokenCache.set(conn.connectionId, token)
  return token.access_token
}

export async function haloGet<T>(
  ctx: TenantContext,
  path: string,
  params: Record<string, string | number | boolean> = {}
): Promise<T> {
  const conn = ctx.activeConnection
  if (!conn) {
    throw new Error(
      'No active Halo connection. ' +
      (ctx.tenantType === 'partner'
        ? 'Specify a project — e.g. "For the Acme project, show open tickets"'
        : 'Configure your Halo instance in ORION → Connect → HaloITSM MCP')
    )
  }

  const token = await getHaloToken(ctx)
  const url = new URL(`${conn.haloBaseUrl}/api${path}`)
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)))

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Halo API error ${res.status} at ${path}: ${text}`)
  }

  return res.json() as Promise<T>
}
