import { createClient } from '@supabase/supabase-js'
import { TenantContext, PlanTier } from '../auth/token-resolver'
import tierConfig from '../../config/tool-tiers.json'
import blockedConfig from '../../config/blocked-tools.json'

const supabase = createClient(
  process.env.ORION_SUPABASE_URL!,
  process.env.ORION_SUPABASE_SERVICE_ROLE_KEY!
)

// Meta tools are always available — bypass plan tier
const META_TOOLS = ['halo_list_projects']

export async function resolveToolsForTenant(
  tenantId: string,
  planTier: PlanTier
): Promise<string[]> {
  const tierTools = buildTierBaseline(planTier)
  const blocked = new Set(blockedConfig.phase_1_blocked)
  const baseline = tierTools.filter(t => !blocked.has(t))

  // Per-tenant overrides
  const { data: policies } = await supabase
    .from('halo_mcp_tool_policies')
    .select('tool_name, is_allowed')
    .eq('tenant_id', tenantId)

  const deniedByTenant = new Set(
    (policies ?? []).filter(p => !p.is_allowed).map(p => p.tool_name)
  )
  const allowedByTenant = new Set(
    (policies ?? []).filter(p => p.is_allowed).map(p => p.tool_name)
  )

  const resolved = baseline
    .filter(t => !deniedByTenant.has(t))
    .concat([...allowedByTenant].filter(t => !baseline.includes(t) && !blocked.has(t)))

  // Always include meta tools
  return [...new Set([...META_TOOLS, ...resolved])]
}

export async function isToolAllowed(
  ctx: TenantContext,
  toolName: string
): Promise<{ allowed: boolean; reason?: string }> {
  // Meta tools always pass
  if (META_TOOLS.includes(toolName)) return { allowed: true }

  // Phase 1 blocked
  const blocked = new Set(blockedConfig.phase_1_blocked)
  if (blocked.has(toolName)) {
    return { allowed: false, reason: `${toolName} is a write tool — blocked in Phase 1. Coming in Phase 2.` }
  }

  const allowed = await resolveToolsForTenant(ctx.tenantId, ctx.planTier)
  if (allowed.includes('__all__') || allowed.includes(toolName)) {
    return { allowed: true }
  }

  return {
    allowed: false,
    reason: `${toolName} requires a higher plan tier. Current: ${ctx.planTier}. Upgrade in ORION → Settings → Billing.`,
  }
}

function buildTierBaseline(planTier: PlanTier): string[] {
  const tiers: PlanTier[] = ['starter', 'standard', 'professional', 'enterprise']
  const tierIndex = tiers.indexOf(planTier)
  const tools: string[] = []

  for (let i = 0; i <= tierIndex; i++) {
    const tier = tiers[i]
    const tierTools = (tierConfig as Record<string, string[]>)[tier] ?? []
    if (tierTools.includes('__all_read_tools__')) return ['__all__']
    tools.push(...tierTools)
  }

  return [...new Set(tools)]
}
