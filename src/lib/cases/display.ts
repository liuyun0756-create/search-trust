// Server-side display switch only; direct service URLs and entitlements stay intact.
export const showClientServiceEntry = () => process.env.SHOW_CLIENT_SERVICE_ENTRY === "true";
