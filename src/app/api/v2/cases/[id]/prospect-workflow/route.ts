import {isTargetKeywordsEnabled} from '@/lib/target-keywords/config';
import { getCurrentUser } from "@/lib/auth";
import { createDiscoverySubmitProxy, createProspectSearchAllowanceProxy } from "@/lib/preflight-v22/proxy";
import { createProspectWorkflowHandlers, SupabaseProspectWorkflowRepository } from "@/lib/prospect-workflow-v22";
import { requireV22PublicEntry } from "@/lib/release-v22/public-entry";
import { createServerClient } from "@/lib/supabase";

const handlers = createProspectWorkflowHandlers({
  getCurrentUser,
  keywordsEnabled:isTargetKeywordsEnabled,
  createRepository: () => new SupabaseProspectWorkflowRepository(createServerClient()),
  checkSearchAllowance: createProspectSearchAllowanceProxy(),
  submitDiscovery: createDiscoverySubmitProxy(),
  getDiscovery: async () => new Response(null, { status: 405 }),
  retryDiscovery: async () => new Response(null, { status: 405 }),
});

export const dynamic = "force-dynamic";
export const POST = requireV22PublicEntry(handlers.POST);
