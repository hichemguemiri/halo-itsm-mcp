/**
 * Meta tools — always available regardless of plan tier.
 * Help partner users discover and switch project context.
 */
import { AdvntTool } from './index'

export const metaTools: AdvntTool[] = [
  {
    name: 'halo_list_projects',
    description: 'List all HaloITSM projects/connections available to you in ORION. Partners use this to see all connected client instances and switch context.',
    inputSchema: { type: 'object', properties: {} },
    execute: async (_input, ctx) => {
      if (ctx.tenantType === 'customer') {
        if (!ctx.activeConnection) {
          return { message: 'No Halo connection configured. Go to ORION → Connect → HaloITSM MCP to set up.' }
        }
        return {
          tenant_type: 'customer',
          connection: {
            halo_base_url: ctx.activeConnection.haloBaseUrl,
            status: 'active',
          },
        }
      }

      // Partner/admin: list all projects
      return {
        tenant_type: ctx.tenantType,
        projects: ctx.allConnections.map(c => ({
          project_id: c.projectId,
          project_name: c.projectName,
          connection_label: c.connectionLabel,
          halo_base_url: c.haloBaseUrl,
          is_active: ctx.activeConnection?.projectId === c.projectId,
        })),
        active_project_id: ctx.activeConnection?.projectId ?? null,
        tip: ctx.activeConnection
          ? `Currently working on: ${ctx.activeConnection.projectName ?? ctx.activeConnection.connectionLabel}`
          : 'No project selected. Include a project name in your prompt or pass project_id in the request.',
      }
    },
  },
]
