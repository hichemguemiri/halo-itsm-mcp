import { TenantContext } from '../auth/token-resolver'
import { ticketTools } from './tickets'
import { assetTools } from './assets'
import { clientTools } from './clients'
import { userTools } from './users'
import { slaTools } from './sla'
import { projectTools } from './projects'
import { reportTools } from './reports'
import { knowledgeTools } from './knowledge'
import { metaTools } from './meta'

export interface AdvntTool {
  name: string
  description: string
  inputSchema: object
  execute: (input: Record<string, unknown>, ctx: TenantContext) => Promise<unknown>
  alwaysAvailable?: boolean  // meta tools bypass plan tier check
}

export function getAllTools(): AdvntTool[] {
  return [
    ...metaTools,
    ...ticketTools,
    ...assetTools,
    ...clientTools,
    ...userTools,
    ...slaTools,
    ...projectTools,
    ...reportTools,
    ...knowledgeTools,
  ]
}
