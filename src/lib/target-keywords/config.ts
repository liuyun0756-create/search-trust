/** Server gate. Existing entry points and request shapes remain unchanged by default. */
export function isTargetKeywordsEnabled(){
 return process.env.V22_TARGET_KEYWORDS_ENABLED==='true'&&process.env.V22_CAPABILITY_DISPATCH_ENABLED==='true'
  &&process.env.V22_CAPABILITY_INTAKE_ENABLED==='true';
}

// Server only. Do not expose IDs in the client bundle or trust browser-supplied flags.
export function industryAccount(userId:string){
 return !!userId && (process.env.V26_ACCOUNT_IDS??"").split(",").some(id=>id.trim()===userId);
}
