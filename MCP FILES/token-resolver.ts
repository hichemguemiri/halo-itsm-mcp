import { createClient } from '@supabase/supabase-js'
import * as jose from 'jose'

export type TenantType = 'customer' | 'partner' | 'admin'
export type PlanTier = 'starter' | 'standard' | 'professional' | 'enterprise'

export interface HaloConnection {
  connectionId: string
  projectId: string | null
  projectName: string | null
  connectionLabel: string | null
  haloBaseUrl: string
  haloClientId: string
  haloClientSecret: string
  haloScope: string
}

export interface TenantContext {
  tenantId: string
  tenantType: TenantType
  planTier: PlanTier
  // Single active connection (customer) or selected project connection (partner)
  activeConnection: HaloConnection | null
  // All connections available to this tenant (partner: all projects)
  allConnections: HaloConnection[]
}

const supabase = createClient(
  process.env.ORION_SUPABASE_URL!,
  process.env.ORION_SUPABASE_SERVICE_ROLE_KEY!
)

export async function resolveTokenToTenant(
  token: string,
  requestedProjectId?: string
): Promise<TenantContext> {
  // Verify JWT — issued by ORION when tenant configures MCP
  const secret = new TextEncoder().encode(process.env.JWT_SECRET!)
  let payload: jose.JWTPayload

  try {
    const { payload: p } = await jose.jwtVerify(token, secret)
    payload = p
  } catch {
    throw new Error('Invalid or expired token')
  }

  const tenantId = payload.sub
  if (!tenantId) throw new Error('Token missing tenant subject')

  // Fetch tenant record to get type + plan
  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .select('tenant_type, plan')
    .eq('id', tenantId)
    .single()

  if (tenantError || !tenant) {
    throw new Error(`Tenant ${tenantId} not found`)
  }

  // Fetch all active connections for this tenant
  const { data: connections, error: connError } = await supabase
    .from('halo_mcp_connections')
    .select(`
      id,
      project_id,
      connection_label,
      halo_base_url,
      halo_client_id,
      halo_scope,
      plan_tier,
      projects (name, client_name)
    `)
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .eq('test_status', 'ok')

  if (connError) throw new Error(`Failed to load connections: ${connError.message}`)

  // Fetch secrets for all connections via vault RPC
  const allConnections: HaloConnection[] = await Promise.all(
    (connections ?? []).map(async (c) => {
      const { data: secret } = await supabase.rpc('get_halo_client_secret', {
        p_connection_id: c.id,
      })
      const project = c.projects as { name: string; client_name: string | null } | null
      return {
        connectionId: c.id,
        projectId: c.project_id ?? null,
        projectName: project?.client_name ?? project?.name ?? null,
        connectionLabel: c.connection_label ?? null,
        haloBaseUrl: c.halo_base_url,
        haloClientId: c.halo_client_id,
        haloClientSecret: secret ?? '',
        haloScope: c.halo_scope,
      }
    })
  )

  // Resolve active connection based on tenant type
  let activeConnection: HaloConnection | null = null

  if (tenant.tenant_type === 'customer') {
    // Customer: single connection, project_id is null
    activeConnection = allConnections.find(c => c.projectId === null) ?? null
  } else if (tenant.tenant_type === 'partner' || tenant.tenant_type === 'admin') {
    // Partner/admin: resolve by requested project_id
    // project_id can come from: JWT claim, request param, or first available
    const targetProjectId = requestedProjectId
      ?? (payload['project_id'] as string | undefined)
      ?? null

    if (targetProjectId) {
      activeConnection = allConnections.find(c => c.projectId === targetProjectId) ?? null
      if (!activeConnection) {
        throw new Error(`No active Halo connection found for project ${targetProjectId}`)
      }
    } else if (allConnections.length === 1) {
      activeConnection = allConnections[0]
    }
    // If multiple and none specified — activeConnection stays null
    // Tools that need a connection will surface the project selector
  }

  return {
    tenantId,
    tenantType: tenant.tenant_type as TenantType,
    planTier: (connections?.[0]?.plan_tier ?? 'starter') as PlanTier,
    activeConnection,
    allConnections,
  }
}
