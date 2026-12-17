export const CUSTOMER_REPORT_RULESET = "v22_capability_public_v23";
export const CUSTOMER_REPORT_MANIFEST = "v22_analysis_input_v13";
export const CUSTOMER_REPORT_SCHEMA = "2.2.18";
export const NARRATIVE_REPORT_RULESET = "v22_capability_public_v24";
export const NARRATIVE_REPORT_MANIFEST = "v22_analysis_input_v14";
export const NARRATIVE_REPORT_SCHEMA = "2.2.19";
export const INDUSTRY_REPORT_RULESET = "v22_capability_public_v26";
export const INDUSTRY_REPORT_MANIFEST = "v22_analysis_input_v15";
export const INDUSTRY_REPORT_SCHEMA = "2.2.20";
export const customerReportVersions = {
  [CUSTOMER_REPORT_RULESET]: [CUSTOMER_REPORT_MANIFEST, CUSTOMER_REPORT_SCHEMA],
  [NARRATIVE_REPORT_RULESET]: [NARRATIVE_REPORT_MANIFEST, NARRATIVE_REPORT_SCHEMA],
  [INDUSTRY_REPORT_RULESET]: [INDUSTRY_REPORT_MANIFEST, INDUSTRY_REPORT_SCHEMA],
} as const;

export function customerReportVersion(ruleset: string) {
  return Object.entries(customerReportVersions).find(([key]) => key === ruleset)?.[1];
}

export function isCustomerReport(schema: string) {
  return Object.values(customerReportVersions).some(([, report]) => report === schema);
}
