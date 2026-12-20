import {readdir, readFile} from "node:fs/promises";
import {createHash, createHmac, randomBytes} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {expect, it} from "vitest";
import {canonicalDigest, canonicalJsonText} from "../verified-analysis-v22/digest";
import {database, enrolled, legacy, rpc} from "./test-support/acquisition-binding.mjs";
import type example from "../report-capability/fixtures/version-matrix/v23.json";

const fixtureDirectory = "src/lib/report-capability/fixtures/version-matrix";
type Fixture = typeof example;
type Database = Awaited<ReturnType<typeof database>>;
type Version = {
  ruleset_version:string;
  manifest_version:string;
  report_version:string;
  review_method:"historical"|"preview"|"unsupported";
};

function retime<T>(value:T, offset:number):T {
  return JSON.parse(JSON.stringify(value, (_, item:unknown) => {
    if (typeof item !== "string" || !/^\d{4}-\d\d-\d\dT/.test(item)) return item;
    const iso = new Date(Date.parse(item) + offset).toISOString();
    return item.endsWith("+00:00") ? iso.replace("Z", "+00:00") : iso;
  }));
}

function sealed<T extends {input_checksum:string}>(manifest:T) {
  const {input_checksum:_, ...unsigned} = manifest;
  return {...manifest,input_checksum:canonicalDigest(unsigned)};
}

function bindReport(report:Fixture["report"], manifest:Fixture["manifest"]) {
  report.input_manifest = structuredClone(manifest);
  report.generated_at = manifest.evaluated_at;
  report.keyword_visibility.sample.payload_checksum = manifest.snapshots.find(ref => ref.source_kind === "serp")!.payload_checksum;
  const incentive = report.possible_reasons.items.find(item => item.metric === "recent_review_activity");
  if (incentive) {
    const rows = report.gbp_comparison.rows;
    const count = (row: typeof rows[number]) => row.metrics.reviews_90d.value;
    const latest = (row: typeof rows[number]) => String(row.metrics.latest_review.value).slice(0,10);
    incentive.customer_text =
      `Sample competitors had ${rows.slice(1).map(row => `at least ${count(row)}`).join(", ")} reviews in their 90-day windows and sample latest dates of ${rows.slice(1).map(latest).join(", ")}. Your profile had ${count(rows[0])} reviews in its sampled 90-day window and a sample latest date of ${latest(rows[0])}. This difference may be one contributing factor. These observations do not establish ranking causation.`;
  }
}

async function auditRecipeLookups(db:Database) {
  const {rows} = await db.query<{definition:string}>(`
    select pg_get_functiondef('public.resolve_v22_report_recipe(jsonb,boolean)'::regprocedure) as definition
  `);
  const firstLine = "\nbegin\n";
  expect(rows[0].definition.split(firstLine)).toHaveLength(2);
  await db.exec(rows[0].definition.replace(firstLine,`
begin
 raise notice 'version_matrix_recipe_lookup' using detail=json_build_object('preview',p_allow_preview,'id',target_manifest_id)::text;
`));
}

async function expectRejected(db:Database, run:() => Promise<unknown>, code:string) {
  await db.exec("savepoint expected_matrix_rejection");
  try {
    await expect(run()).rejects.toThrow(code);
  } finally {
    await db.exec("rollback to savepoint expected_matrix_rejection; release savepoint expected_matrix_rejection");
  }
}

async function lifecycle(db:Database, original:Fixture, version:Version, key?:Buffer) {
  const now = Date.now();
  const data = retime(original, now - 60_000 - Date.parse(original.manifest.evaluated_at));
  const {manifest:m, request:q, report, review} = data;
  const caseId = m.case_id, owner = m.user_id;
  expect(m.ruleset_version).toBe(version.ruleset_version);
  expect(m.schema_version).toBe(version.manifest_version);
  expect(report.schema_version).toBe(version.report_version);
  const page = (req: typeof q) => req.evidence_input.sources.find(s=>s.kind==="site")!.payload.selected_pages![0].deep_snapshot;
  if (key) page(q).html += "真实的测试页".repeat(3000);
  const serp = q.evidence_input.sources.find(source => source.kind === "serp")!;
  for (const source of q.evidence_input.sources) {
    if (source.kind === "competitor" && "market_snapshot_checksum" in source.payload) {
      source.payload.market_snapshot_checksum = canonicalDigest(serp.payload);
    }
    if (source.kind === "public_gbp" && "subject_reference_checksum" in source.payload) {
      source.payload.subject_reference_checksum = canonicalDigest(q.evidence_input.context.customer_public_gbp);
    }
    source.binding.payload_checksum = canonicalDigest(source.payload);
    m.snapshots.find(ref => ref.source_kind === source.kind)!.payload_checksum = source.binding.payload_checksum;
  }
  const recipeRequest = structuredClone(data.recipe.request);
  for (const source of recipeRequest.evidence_input.sources) {
    source.binding.payload_checksum = q.evidence_input.sources.find(value => value.kind === source.kind)!.binding.payload_checksum;
  }
  data.recipe.request = recipeRequest;
  m.generation_input_checksum = canonicalDigest(q);
  m.identity_checksum = canonicalDigest(q.business_identity);
  const bound = {...data, old:legacy(q.business_identity, q.evidence_input.context.target_market)};
  const frozenInput = await enrolled(db,bound,async () => {
    const proof = m.identity_inheritance;
    if (proof) {
      const reason = "The owner confirmed the selected synthetic profile";
      const evidence = {
        domain:q.business_identity.normalized_domain, branch_ref:q.business_identity.selected_branch_ref,
        entity_keys:{cid:q.business_identity.selected_branch_ref}, public_gbp_url:q.business_identity.public_gbp_url,
        observed_at:m.evaluated_at, expires_at:new Date(now+300_000).toISOString(),
      };
      const checksum = canonicalDigest({evidence,reason,operating_mode:null,customers_can_visit:false});
      await db.query(`insert into public.case_gbp_branch_confirmations
        (id,user_id,case_id,revision,request_id,evidence,reason,customers_can_visit,confirmed_at,confirmation_checksum)
        values($1,$2,$3,1,$1,$4::jsonb,$5,false,$6,$7)`,
        [proof.source_identity_version_id, owner, caseId, evidence, reason, proof.confirmed_at, checksum]);
      await db.query("insert into public.prospect_gbp_branch_bindings values ($1,$2,$3,$4)",
        [m.job_id,owner,caseId,proof.source_identity_version_id]);
      proof.source_identity_checksum = checksum;
      proof.source_revision = 1;
      proof.confirmed_at = proof.confirmed_at.replace(/\.(\d{3})Z$/,(_,ms:string) => `.${ms}000Z`);
    }
    Object.assign(m,sealed(m));
    bindReport(report,m);
  });
  if (version.report_version === "2.2.20") {
    // A duplicate Case can carry a different spelling for exactly the same region.
    // SQL must still reject an unaligned draft; the UI resolves it before payment.
    await db.exec("savepoint unaligned_case");
    await db.query("update public.client_cases set target_market=target_market || $1::jsonb where id=$2",
      [JSON.stringify({region:"Different spelling"}),caseId]);
    await expectRejected(db,()=>rpc(db,"freeze_v22_acquisition_preparation",frozenInput),
      "CAPABILITY_IDENTITY_BINDING_INVALID");
    await db.exec("rollback to savepoint unaligned_case; release savepoint unaligned_case");
  }
  const projected = structuredClone(q);
  function seal(manifest:typeof m,kind:string,original:string,small:string) {
    return createHmac("sha256",key!).update(["st1",owner,caseId,manifest.job_id,manifest.id,
      manifest.input_checksum,kind,original,small].join("|")).digest("hex");
  }
  async function archive() {
    const html = page(q).html;
    const marker = {$st_html_v1:"sha256:"+createHash("sha256").update(html).digest("hex"),bytes:Buffer.byteLength(html)};
    Reflect.set(page(projected),"html",marker);
    const site = projected.evidence_input.sources.find(s=>s.kind==="site")!;
    const input = structuredClone(frozenInput.p_input);
    expect(Reflect.deleteProperty(input, "p_generation_canonical")).toBe(true);
    input.p_public_source_canonicals.site=canonicalJsonText(site.payload);
    const p_archive = {
      generation:seal(m,"generation",m.generation_input_checksum,canonicalDigest(projected)),
      site:seal(m,"site",site.binding.payload_checksum,canonicalDigest(site.payload)),
    };
    const body = {...frozenInput,p_input:{...input,p_archive}};
    const call = (payload:typeof body)=>rpc(db,"freeze_v22_archived_acquisition",payload);
    const forged=structuredClone(body);
    forged.p_input.p_archive.generation="0".repeat(64);
    await expectRejected(db,()=>call(forged),"ARCHIVE_INVALID_RECEIPT");
    const tamper=structuredClone(body);
    tamper.p_input.p_public_source_canonicals.site+=" ";
    await expectRejected(db,()=>call(tamper),"ARCHIVE_INVALID_RECEIPT");
    expect((await db.query("select * from freeze_private.receipts")).rows).toEqual([]);
    return call(body);
  }
  const frozen = key ? await archive() : await rpc(db,"freeze_v22_acquisition_preparation",frozenInput);
  expect(frozen).toMatchObject({manifest_id:m.id,input_checksum:m.input_checksum});
  expect(await rpc(db,"hydrate_v22_capability_generation_input",{p_manifest:m,p_recipe:data.recipe})).toEqual(projected);
  const storage = {
    p_user_id:owner,p_case_id:caseId,p_job_id:m.job_id,p_payload:report,
    p_canonical_content:canonicalJsonText(report),p_run_generation:1,
  };
  if (["2.2.19","2.2.20"].includes(version.report_version)) {
    const tampered = {...structuredClone(report), customer_narrative: {
      ...Reflect.get(report, "customer_narrative"), schema_version:"customer_narrative_control",
    }};
    await expectRejected(db,() => rpc(db,"store_v22_capability_report",{
      ...storage,p_payload:tampered,p_canonical_content:canonicalJsonText(tampered),
    }),"CAPABILITY_NARRATIVE_INVALID");
  }
  expect(await rpc(db,"store_v22_capability_report",storage)).toMatchObject({schema_version:version.report_version,payload:report});
  await rpc(db,"complete_v22_capability_analysis",storage);

  if(["2.2.19","2.2.20"].includes(version.report_version)) await (await import("./test-support/presentation-check")).verifyPresentation(db,report,original.report);
  const updated = {...q,business_identity:review.identity};
  const reviewRecipe = {...data.recipe,request:{...recipeRequest,business_identity:review.identity}};
  const resultManifest = review.report.input_manifest;
  resultManifest.snapshots = structuredClone(m.snapshots);
  resultManifest.business = structuredClone(m.business);
  if (resultManifest.identity_inheritance && m.identity_inheritance) resultManifest.identity_inheritance = structuredClone(m.identity_inheritance);
  resultManifest.identity_checksum = canonicalDigest(review.identity);
  resultManifest.generation_input_checksum = canonicalDigest(updated);
  resultManifest.base_report_ref.payload_checksum = canonicalDigest(report);
  bindReport(review.report,sealed(resultManifest));
  const {request_id,...input} = review;
  const preview = {...input,recipe:reviewRecipe,report_checksum:canonicalDigest(review.report)};
  const args = {p_user_id:owner,p_case_id:caseId,p_report_id:m.job_id,p_request_id:request_id};
  const ledger = () => db.query("select id,delta from public.credit_ledger where user_id=$1 order by id",[owner]);
  const before = (await ledger()).rows;
  if (version.review_method === "unsupported") {
    await expectRejected(db,() => rpc(db,"prepare_v22_public_reassessment",{
      ...args,p_preview:preview,p_canonical:canonicalJsonText(preview),
    }),"IDENTITY_REVIEW_VERSION_UNSUPPORTED");
    expect((await ledger()).rows).toEqual(before);
    return;
  }

  const lookup = (manifest:typeof resultManifest, allowPreview:boolean) =>
    rpc(db,"resolve_v22_report_recipe",{p_manifest:manifest,p_allow_preview:allowPreview});
  await expectRejected(db,() => lookup(review.report.input_manifest,false),"CAPABILITY_GBP_COMPARISON_BINDING_INVALID");
  if (version.review_method === "historical") {
    await expectRejected(db,() => lookup(review.report.input_manifest,true),"CAPABILITY_GBP_COMPARISON_BINDING_INVALID");
    // This is the shape of all six affected production reports across v18/v20/v21.
    expect(report.gbp_comparison.rows[0].name).toBe(q.business_identity.business_name);
    expect(m.business).not.toHaveProperty("business_name");

    const prepare = (proposed: typeof preview) => rpc(db,"prepare_v22_public_reassessment",{
      ...args, p_preview:proposed, p_canonical:canonicalJsonText(proposed),
    });
    const unlinked = structuredClone(preview);
    unlinked.report.input_manifest.base_report_ref.payload_checksum = "sha256:"+"f".repeat(64);
    unlinked.report.input_manifest = sealed(unlinked.report.input_manifest);
    unlinked.report_checksum = canonicalDigest(unlinked.report);
    await expectRejected(db,() => prepare(unlinked),"IDENTITY_INVALID");

    const forged = structuredClone(preview);
    const alteredName = "Other synthetic business";
    forged.identity.business_name = alteredName;
    forged.recipe.request.business_identity = forged.identity;
    forged.report.gbp_comparison.rows[0].name = alteredName;
    forged.report.input_manifest.identity_checksum = canonicalDigest(forged.identity);
    forged.report.input_manifest.generation_input_checksum = canonicalDigest({...q,business_identity:forged.identity});
    forged.report.input_manifest = sealed(forged.report.input_manifest);
    forged.report_checksum = canonicalDigest(forged.report);
    await expectRejected(db,async () => {
      // Simulate corrupted storage only in the isolated database. Re-signing a
      // proposed report cannot repair the original report's frozen checksum.
      await db.exec("set local session_replication_role=replica");
      await db.query(`
        update public.capability_generation_recipes
           set recipe=jsonb_set(recipe,'{request,business_identity,business_name}',to_jsonb($2::text))
         where manifest_id=$1
      `,[m.id,alteredName]);
      await db.exec("set local session_replication_role=origin");
      return prepare(forged);
    },"CAPABILITY_GBP_COMPARISON_BINDING_INVALID");
    const rejected = await db.query("select id from public.capability_reassessment_requests where id=$1",[request_id]);
    expect(rejected.rows).toEqual([]);
  } else {
    expect(await lookup(review.report.input_manifest,true)).toEqual(data.recipe);
    const unlinked = structuredClone(resultManifest);
    unlinked.base_report_ref.payload_checksum = "sha256:"+"f".repeat(64);
    await expectRejected(db,() => lookup(sealed(unlinked),true),"CAPABILITY_GBP_COMPARISON_BINDING_INVALID");
  }

  const calls: {preview:boolean;id:string}[] = [];
  const projectedUpdate = {...projected,business_identity:review.identity};
  const smallDigest = canonicalDigest(projectedUpdate);
  const previewManifest = preview.report.input_manifest;
  const prepared = await db.query<{value:unknown}>(key ?
    "select public.prepare_v22_archived_reassessment($1,$2,$3,$4,$5::jsonb,$6,$7,$8) as value" : `
    select public.prepare_v22_public_reassessment($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb,$6) as value
  `,[owner,caseId,m.job_id,request_id,preview,canonicalJsonText(preview),
      ...(key?[seal(previewManifest,"generation",previewManifest.generation_input_checksum,smallDigest),smallDigest]:[])],{
    onNotice(notice) {
      if (notice.message === "version_matrix_recipe_lookup" && notice.detail) calls.push(JSON.parse(notice.detail));
    },
  });
  expect(prepared.rows[0].value).toMatchObject({state:"preview"});
  const savedPreview = await rpc(db,"get_v22_public_reassessment",args);
  expect(savedPreview).toMatchObject({request_id,state:"preview",report:preview.report});
  if (version.review_method === "preview") {
    expect(calls.length).toBeGreaterThan(0);
    expect(calls).toEqual(calls.map(() => ({preview:true,id:review.report.input_manifest.id})));
  } else {
    expect(calls).toEqual([]);
    expect(review.report.input_manifest).not.toHaveProperty("identity_inheritance");
    if (m.identity_inheritance) {
      expect(review.report.input_manifest.ruleset_version).toBe(m.identity_inheritance.base_ruleset);
    } else {
      expect(review.report.schema_version).toBe(report.schema_version);
    }
  }
  expect(await rpc(db,"commit_v22_public_reassessment",args))
    .toMatchObject({state:"committed",report:{id:review.report.id}});
  expect((await ledger()).rows).toEqual(before);
  const saved = await rpc(db,"get_v22_identity_workspace",{p_user_id:owner,p_case_id:caseId,p_report_id:review.report.id});
  expect(saved.report).toEqual(review.report);
  expect(saved.request).toEqual(projectedUpdate);
}

it("runs both real SQL lifecycles for every active registry version", async () => {
  const db = await database();
  try {
    await auditRecipeLookups(db);
    const {rows:active} = await db.query<Version>(`
      select ruleset_version, manifest_version, report_version, review_method
      from public.v22_capability_versions() where status='active' order by ruleset_version
    `);
    const filenames = (await readdir(fixtureDirectory)).filter(name => name.endsWith(".json"));
    const fixtures: Fixture[] = await Promise.all(filenames.map(async name => JSON.parse(await readFile(`${fixtureDirectory}/${name}`,"utf8"))));
    // Guard the extended ceiling through store + reassessment, not only the collector.
    expect(fixtures.some(f => String(f.manifest.ruleset_version)==="v22_capability_public_v26"
      && f.report.keyword_visibility.rows.length===9)).toBe(true);
    expect([...new Set(fixtures.map(f => f.manifest.ruleset_version))].sort())
      .toEqual(active.map(row => row.ruleset_version));
    expect(active.map(row => row.report_version)).toEqual(expect.arrayContaining(["2.2.13","2.2.15","2.2.16","2.2.17","2.2.18","2.2.19","2.2.20"]));
    const {rows:reserved} = await db.query<Version>(`
      select ruleset_version,manifest_version,report_version,review_method
      from public.v22_capability_versions() where status='reserved'
    `);
    for (const row of reserved) {
      expect(row.review_method).toBe("unsupported");
      await expect(db.query("select public.check_v22_acquisition_version($1::jsonb)",[{
        mode:"acquisition",ruleset_version:row.ruleset_version,schema_version:row.manifest_version,
      }])).rejects.toThrow("CAPABILITY_VERSION_UNSUPPORTED");
    }
    for (const fixture of fixtures) {
      const registered = active.find(row => row.ruleset_version === fixture.manifest.ruleset_version)!;
      await db.exec("begin");
      try {
        await lifecycle(db,fixture,registered);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Unexpected database failure";
        const location = typeof cause === "object" && cause !== null && "where" in cause ? String(cause.where) : "";
        throw new Error(`${registered.ruleset_version} / ${registered.report_version} / ${registered.manifest_version} (${registered.review_method}): ${message}\n${location}`);
      } finally {
        await db.exec("rollback");
      }
    }
  } finally {
    await db.close();
  }
},30_000);

it("archives V24 and V26 HTML without changing report, reassessment, ACL or ledger semantics",async()=>{
  const db = await database(true,undefined,new PGlite({extensions:{pgcrypto}}));
  try {
    await db.exec("create schema extensions; create extension pgcrypto with schema extensions");
    await db.exec(`
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text);
      alter table storage.objects enable row level security;
      create policy fixture_allow on storage.objects for all using (true) with check (true);
      grant usage on schema storage to anon, authenticated, service_role;
      grant select, insert on storage.objects to anon, authenticated, service_role;
    `);
    await db.exec(await readFile("supabase/local/archived-freeze.sql","utf8"));
    expect((await db.query("select id,public from storage.buckets")).rows)
      .toEqual([{id:"searchtrust-freeze-v1",public:false}]);
    await db.exec("insert into storage.objects values ('unrelated'), ('searchtrust-freeze-v1')");
    for (const role of ["anon","authenticated"]) {
      await db.exec("set role " + role);
      expect((await db.query("select * from storage.objects")).rows).toEqual([{bucket_id:"unrelated"}]);
      await expect(db.exec("insert into storage.objects values ('searchtrust-freeze-v1')")).rejects.toThrow();
      await db.exec("reset role");
    }
    const key = randomBytes(32);
    await db.query("insert into freeze_private.verifier values(true,$1)",[key]);
    for (const role of ["anon","authenticated","service_role"]) {
      const result = await db.query("select has_schema_privilege($1,'freeze_private','USAGE') as private,has_function_privilege($1,'public.freeze_v22_archived_acquisition(uuid,jsonb,jsonb)','EXECUTE') as call",[role]);
      expect(result.rows[0]).toEqual({private:false,call:role==="service_role"});
    }
    await auditRecipeLookups(db);
    for (const name of ["v24","v24-without-reviews","v26","v26-without-reviews"]) {
      const version = (await db.query<Version>("select * from v22_capability_versions() where ruleset_version=$1",["v22_capability_public_"+name.split("-")[0]])).rows[0];
      const fixture = JSON.parse(await readFile(fixtureDirectory+"/"+name+".json","utf8"));
      for (const mode of [key,undefined]) {
        await db.exec("begin");
        try { await lifecycle(db,fixture,version,mode); }
        finally { await db.exec("rollback"); }
      }
    }
  } finally { await db.close(); }
},60000);
