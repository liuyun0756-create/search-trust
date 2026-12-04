import {readFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
import {expect, it} from "vitest";
import {validateCapabilityReport} from "../report-capability/validate";
import {canonicalDigest, canonicalJsonText} from "../verified-analysis-v22/digest";
import {database, legacy, rpc, seed} from "./test-support/acquisition-binding.mjs";
import type activeFixture from "../report-capability/fixtures/version-matrix/v23.json";

type Database = Awaited<ReturnType<typeof database>>;
type PublicInput = Omit<typeof activeFixture.request, "business_identity"> & {business_identity: typeof activeFixture.request.business_identity | null};
type PrivateSnapshot = {
  snapshot_id: string; case_id: string; binding_id: string | null; source_type: string; schema_version: string;
  fetched_at: string; expires_at: string | null; coverage_start: string | null; coverage_end: string | null;
  health_status: string; health_reasons: string[]; normalized_payload: unknown;
  raw_payload: unknown; payload_checksum: string; external_resource_id: string | null;
};
type Fixture = {
  manifest: typeof activeFixture.manifest;
  report: typeof activeFixture.report;
  request: PublicInput | {public_input: PublicInput; first_party_input: {snapshots: PrivateSnapshot[]}};
  recipe: unknown;
};

function publicInput(fixture: Fixture) {
  return "public_input" in fixture.request ? fixture.request.public_input : fixture.request;
}

async function seedFrozenSnapshots(db: Database, fixture: Fixture) {
  const insertSnapshot = (snapshot: PrivateSnapshot) => db.query(`
    insert into public.data_snapshots
      (id,case_id,binding_id,source_type,schema_version,fetched_at,expires_at,sync_trigger,
       coverage_start,coverage_end,health_status,health_reasons,normalized_payload,raw_payload,
       payload_checksum,provider_request_context)
    values ($1,$2,$3,$4,$5,$6,$7,'migration',$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15::jsonb)
  `, [snapshot.snapshot_id,snapshot.case_id,snapshot.binding_id,snapshot.source_type,snapshot.schema_version,
    snapshot.fetched_at,snapshot.expires_at,snapshot.coverage_start,snapshot.coverage_end,
    snapshot.health_status,JSON.stringify(snapshot.health_reasons),JSON.stringify(snapshot.normalized_payload),
    snapshot.raw_payload === null ? null : JSON.stringify(snapshot.raw_payload),snapshot.payload_checksum,
    JSON.stringify({external_resource_id:snapshot.external_resource_id})]);

  for (const source of publicInput(fixture).evidence_input.sources) {
    await insertSnapshot({
      ...source.binding, binding_id: null, coverage_start: null, coverage_end: null,
      external_resource_id: null, health_reasons: [], normalized_payload: source.payload, raw_payload: null,
    });
  }
  if ("first_party_input" in fixture.request) {
    for (const snapshot of fixture.request.first_party_input.snapshots) await insertSnapshot(snapshot);
  }
}

async function seedFrozenReport(db: Database, fixture: Fixture) {
  const {manifest:m,report,recipe} = fixture;
  const owner = m.user_id, caseId = m.case_id, job = m.job_id;
  const input = publicInput(fixture);
  const market = input.evidence_input.context.target_market;
  const workflow = m.mode === "acquisition" ? "prospect" : "verified";
  const jobType = workflow === "prospect" ? "prospect_report" : "verified_report";
  const reportChecksum = canonicalDigest(report);
  const {input_checksum:checksum,...manifestBody} = m;
  expect(canonicalDigest(manifestBody)).toBe(checksum);
  expect(canonicalDigest(fixture.request)).toBe(m.generation_input_checksum);
  expect(report.input_manifest).toEqual(m);
  const savedIdentity = input.business_identity ?? {
    site_url:m.business.site_url, normalized_domain:new URL(m.business.site_url).hostname,
    business_name:"Archive fixture business", public_gbp_url:null,
  };
  await seed(db,{owner,caseId,identity:legacy(savedIdentity,market),service:m.business.primary_service,market});
  await rpc(db,"save_v22_business_scope",{p_user_id:owner,p_case_id:caseId,p_expected_revision:0,p_scope:m.business});

  // Reload an immutable historical receipt in isolated PGlite. Insert-time
  // triggers govern new writes. Re-enable them before testing any consumer.
  await db.exec("set local session_replication_role=replica");
  await seedFrozenSnapshots(db,fixture);
  await db.query(`
    insert into public.analysis_jobs
      (id,case_id,job_type,status,current_stage,idempotency_key,progress,completed_at,capability_report_id,deadline_at)
    values ($1,$2,$3,'succeeded','completed','historic-fixture',100,$4,$1,now()+interval '1 hour')
  `, [job,caseId,jobType,m.evaluated_at]);
  await db.query(`
    insert into public.analysis_input_manifests
      (id,user_id,case_id,job_id,business_version_id,mode,input_checksum,payload)
    values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
  `, [m.id,owner,caseId,job,m.business.id,m.mode,m.input_checksum,canonicalJsonText(m)]);
  await db.query(`
    insert into public.capability_generation_recipes (manifest_id,user_id,case_id,generation_input_checksum,recipe)
    values ($1,$2,$3,$4,$5::jsonb)
  `, [m.id,owner,caseId,m.generation_input_checksum,canonicalJsonText(recipe)]);
  await db.query(`
    insert into public.capability_report_versions (id,manifest_id,user_id,case_id,schema_version,payload_checksum,payload)
    values ($1,$2,$3,$4,$5,$6,$7::jsonb)
  `, [job,m.id,owner,caseId,report.schema_version,reportChecksum,canonicalJsonText(report)]);
  await db.query(`
    insert into public.workflow_charges
      (id,user_id,case_id,workflow_kind,idempotency_key,analysis_job_id,discovery_job_id,state,settled_at,final_capability_report_id)
    values ($1,$2,$3,$4,'historic-fixture',$1,case when $4='prospect' then $1::uuid else null end,'consumed',$5,$1)
  `, [job,owner,caseId,workflow,m.evaluated_at]);
  await db.query(`
    insert into public.credit_ledger
      (user_id,case_id,workflow_charge_id,analysis_job_id,kind,delta,balance_after,idempotency_key)
    values ($1,$2,$3,$3,$4,-1,2,'historic-fixture')
  `, [owner,caseId,job,`${workflow}_debit`]);
  await db.exec("set local session_replication_role=origin");
}

function contractKey(f: Fixture) {
  return [f.manifest.ruleset_version,f.manifest.schema_version,f.report.schema_version].join("/");
}

it("reads, hydrates and resolves historical replay without consulting the generation registry", async () => {
  const db = await database();
  try {
    const target = "src/lib/report-capability/fixtures";
    const historical: Fixture[] = JSON.parse(gunzipSync(await readFile(`${target}/historical-versions/frozen.json.gz`)).toString());
    const active: Fixture[] = await Promise.all(["v18","v20","v21","v22"].map(async version =>
      JSON.parse(await readFile(`${target}/version-matrix/${version}.json`,"utf8"))));
    const fixtures = [...historical,...active];
    const {rows} = await db.query<{key:string}>(`
      select ruleset_version || '/' || manifest_version || '/' || report_version as key
      from public.v22_capability_versions()
      where status='historical' or (status='active' and report_version<>'2.2.18')
      order by key
    `);
    expect(fixtures.map(contractKey).sort()).toEqual(rows.map(row => row.key).sort());

    // Any registry lookup, including an attempted active-version read, fails
    // immediately. Dormant branches cannot succeed by filtering an empty set.
    const {rows: definition} = await db.query<{body:string}>(`
      select pg_get_functiondef('public.v22_capability_versions()'::regprocedure) as body
    `);
    await db.exec(definition[0].body.split("AS $function$")[0].replace("LANGUAGE sql","LANGUAGE plpgsql")
      + "AS $$ begin raise exception 'UNEXPECTED_HISTORY_REGISTRY_LOOKUP'; end $$");
    await expect(db.query("select * from public.v22_capability_versions()")).rejects
      .toThrow("UNEXPECTED_HISTORY_REGISTRY_LOOKUP");

    for (const item of fixtures) {
      const m = item.manifest;
      await db.exec("begin");
      try {
        await seedFrozenReport(db,item);
        expect(validateCapabilityReport(item.report).ok).toBe(true);
        const loaded = await db.query<{payload:unknown}>(`
          select payload from public.get_v22_completed_capability_report($1,$2,$3)
        `,[m.user_id,m.case_id,m.job_id]);
        expect(loaded.rows).toEqual([{payload:item.report}]);
        const hydrated = await rpc(db,"hydrate_v22_capability_generation_input",{p_manifest:m,p_recipe:item.recipe});
        expect(hydrated).toEqual(item.request);
        expect(canonicalDigest(hydrated)).toBe(m.generation_input_checksum);
        const replay = await rpc(db,"resolve_v22_capability_analysis_input",{
          p_job_id:m.job_id,p_case_id:m.case_id,p_manifest_id:m.id,p_input_checksum:m.input_checksum,p_run_generation:1,
        });
        expect(replay).toMatchObject({manifest:m,completed_report:item.report});
      } catch (cause) {
        throw new Error(`Historical contract ${contractKey(item)} failed`,{cause});
      } finally {
        await db.exec("rollback");
      }
    }
  } finally {
    await db.close();
  }
}, 30_000);
