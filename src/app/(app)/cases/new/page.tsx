import {showClientServiceEntry} from "@/lib/cases/display";
import {localGridAccount} from "@/lib/local-rank-grid/config";
import {getCurrentUser} from '@/lib/auth';
import {industryAccount,isTargetKeywordsEnabled} from '@/lib/target-keywords/config';
import type { Metadata } from "next";

import { IntakePaused } from "@/components/cases/intake-paused";
import { NewCaseWorkspace } from "@/components/cases/new-case-workspace";
import { isV22PublicEntryEnabled } from "@/lib/release-v22/public-entry";
import {isPlanningSettingsEnabled} from "@/lib/planning-settings/config";

export const metadata: Metadata = {
  title: "Start With One Business | SearchTrust",
  description: "Set the client scope for one evidence-backed local SEO Case. Public setup is free; a credit is used only when you start complete analysis.",
  robots: { index: false, follow: false },
};

export default async function NewCasePage() {
  const checkAccount = isTargetKeywordsEnabled() && (process.env.V26_ACCOUNT_IDS || process.env.V22_LOCAL_GRID_ENABLED === "true");
  const userId = checkAccount ? (await getCurrentUser())?.userId ?? "" : "";
  const industryEnabled = industryAccount(userId);
  return isV22PublicEntryEnabled() ? <NewCaseWorkspace gridEnabled={localGridAccount(userId)} showService={showClientServiceEntry()} industryEnabled={industryEnabled} keywordsEnabled={isTargetKeywordsEnabled()} planningEnabled={isPlanningSettingsEnabled()&&process.env.V22_CAPABILITY_INTAKE_ENABLED==="true"} /> : <IntakePaused />;
}
