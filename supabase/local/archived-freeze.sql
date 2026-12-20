-- Local opt-in overlay, NOT a deployment migration. Apply only to a disposable
-- database after the v26 chain. Key is provisioned separately, never in Git.
begin;
-- Plain PostgreSQL/PGlite can exercise the SQL transport without Storage.
-- On a local Supabase stack reserve a fresh bucket, never adopt existing files.
do $bucket$
begin
  if to_regclass('storage.buckets') is not null then
    if not exists (select from pg_class where oid='storage.objects'::regclass and relrowsecurity)
      then raise exception 'ARCHIVE_STORAGE_RLS_REQUIRED'; end if;
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values ('searchtrust-freeze-v1','searchtrust-freeze-v1',false,20065536,array['application/octet-stream']);
    -- Restrictive even if another bucket has an overly broad permissive policy.
    create policy freeze_service_only on storage.objects as restrictive for all to anon, authenticated
      using (bucket_id <> 'searchtrust-freeze-v1') with check (bucket_id <> 'searchtrust-freeze-v1');
  end if;
end $bucket$;

create schema freeze_private;
revoke all on schema freeze_private from public,anon,authenticated,service_role;
create table freeze_private.verifier (
  singleton boolean primary key check(singleton),
  secret bytea not null check(octet_length(secret)=32)
);
create table freeze_private.receipts (
  manifest_id uuid not null,
  input_checksum text not null,
  kind text not null check(kind in ('generation','site','competitor','rendered')),
  original text not null check(original ~ '^sha256:[0-9a-f]{64}$'),
  projection text not null check(projection ~ '^sha256:[0-9a-f]{64}$'),
  primary key(manifest_id,input_checksum,kind)
);
revoke all on all tables in schema freeze_private from public,anon,authenticated,service_role;

-- No public registration endpoint. One signature per pair and owner/case/job/
-- manifest. Inserting the binding and accepting the leased freeze are atomic.
create function freeze_private.attest(m jsonb,k text,orig text,small text,sig text)
returns void language plpgsql set search_path=pg_catalog as $$
declare msg text; expected bytea;
begin
  msg='st1|'||(m->>'user_id')::uuid::text||'|'||(m->>'case_id')::uuid::text||'|'||
      (m->>'job_id')::uuid::text||'|'||(m->>'id')::uuid::text||'|'||(m->>'input_checksum')||
      '|'||k||'|'||orig||'|'||small;
  select extensions.hmac(convert_to(msg,'UTF8'),secret,'sha256') into expected from freeze_private.verifier;
  if expected is null or sig is null or sig !~ '^[a-f0-9]{64}$'
     or sha256(expected) is distinct from sha256(decode(sig,'hex'))
     or (m->>'input_checksum') !~ '^sha256:[a-f0-9]{64}$' then
    raise exception 'ARCHIVE_INVALID_RECEIPT';
  end if;
  insert into freeze_private.receipts values((m->>'id')::uuid,m->>'input_checksum',k,orig,small)
  on conflict do nothing;
  if not exists(select from freeze_private.receipts r where r.manifest_id=(m->>'id')::uuid
    and r.input_checksum=m->>'input_checksum' and r.kind=k and r.original=orig and r.projection=small)
    then raise exception 'ARCHIVE_RECEIPT_CONFLICT'; end if;
end $$;

-- Without an authenticated binding this is exactly the original digest check.
create function freeze_private.bound(m jsonb,k text,computed text)
returns text language sql stable strict set search_path=pg_catalog as $$
  select coalesce((select r.original from freeze_private.receipts r
    where r.manifest_id=(m->>'id')::uuid and r.input_checksum=m->>'input_checksum'
      and r.kind=k and r.projection=computed),computed)
$$;
revoke all on all functions in schema freeze_private from public,anon,authenticated,service_role;

-- Keep all existing role/lease/charge/snapshot/recipe checks. Never hand-edit a
-- historical migration. Abort before any changes on a different baseline.
do $patch$
declare f regprocedure; d text; a text; b text;
begin
  f='public.prepare_v22_capability_analysis_input_core(uuid,uuid,uuid,jsonb,text,jsonb,text,jsonb,text,integer)'::regprocedure;
  if (select md5(prosrc) from pg_proc where oid=f)<>'55dff1486b03d551fd07a85d340d8ab3'
    then raise exception 'ARCHIVE_CORE_BASELINE'; end if;
  d=pg_get_functiondef(f);
  a=$s$'sha256:'||encode(sha256(convert_to(p_generation_canonical,'UTF8')),'hex')$s$;
  b=$s$'sha256:'||encode(sha256(convert_to(canonical,'UTF8')),'hex')$s$;
  if strpos(d,a)=0 or strpos(d,b)=0 then raise exception 'ARCHIVE_CORE_ANCHORS'; end if;
  d=replace(d,a,'freeze_private.bound(p_manifest,''generation'','||a||')');
  execute replace(d,b,'freeze_private.bound(p_manifest,kind,'||b||')');
  f='public.prepare_v22_public_reassessment(uuid,uuid,uuid,uuid,jsonb,text)'::regprocedure;
  if (select md5(prosrc) from pg_proc where oid=f)<>'78488fd7ea9aa50e907f1512184b5df3'
    then raise exception 'ARCHIVE_REASSESSMENT_BASELINE'; end if;
  d=replace(pg_get_functiondef(f),'public.v22_review_hash(hydrated)',
    'freeze_private.bound(m,''generation'',public.v22_review_hash(hydrated))');
  execute replace(d,'public.v22_review_hash(expected)',
    'freeze_private.bound(base.payload->''input_manifest'',''generation'',public.v22_review_hash(expected))');
  -- The existing 1 MB rule concerns the original HTML, not marker text.
  f='public.validate_v22_local_entity_coverage(jsonb)'::regprocedure;
  if (select md5(prosrc) from pg_proc where oid=f)<>'119c85e711ded8844612c7924ea380a2'
    then raise exception 'ARCHIVE_COVERAGE_BASELINE'; end if;
  a=$s$octet_length(x#>>'{deep_snapshot,html}')$s$;
  b=$s$case when jsonb_typeof(x#>'{deep_snapshot,html}')='object'
        and x#>>'{deep_snapshot,html,$st_html_v1}' ~ '^sha256:[a-f0-9]{64}$'
        then (x#>>'{deep_snapshot,html,bytes}')::integer
        else octet_length(x#>>'{deep_snapshot,html}') end$s$;
  if strpos(pg_get_functiondef(f),a)=0 then raise exception 'ARCHIVE_COVERAGE_ANCHOR'; end if;
  execute replace(pg_get_functiondef(f),a,b);
end $patch$;


-- A crash can restart backends while leaving the postmaster alive. PostgreSQL
-- clears unlogged tables on crash recovery. Only a random marker goes here:
-- durable manifests, receipts and billing records must never be unlogged.
create unlogged table freeze_private.epoch (
  singleton boolean primary key check(singleton),
  id uuid not null default gen_random_uuid()
);
revoke all on freeze_private.epoch from public,anon,authenticated,service_role;
insert into freeze_private.epoch(singleton) values (true);

create function public.inspect_v22_freeze_state(
  p_user_id uuid,p_case_id uuid,p_job_id uuid,p_run_generation integer,p_lease_token uuid,p_kind text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $$
declare state jsonb; marker uuid; reserved boolean;
begin
  state=public.inspect_v22_capability_preparation(p_user_id,p_case_id,p_job_id,p_run_generation,p_lease_token,p_kind);
  if state is null then return null; end if;
  select id into marker from freeze_private.epoch;
  if marker is null then
    insert into freeze_private.epoch(singleton) values(true) on conflict do nothing;
    select id into strict marker from freeze_private.epoch;
  end if;
  select exists (
    select 1 from public.workflow_charges c where c.user_id=p_user_id and c.case_id=p_case_id
      and c.analysis_job_id=p_job_id and c.state='reserved'
      and c.workflow_kind=case when p_kind='first_service' then 'verified' else 'prospect' end
      and exists(select 1 from public.credit_ledger l where l.workflow_charge_id=c.id
        and l.kind=c.workflow_kind||'_debit' and l.delta=-1)
      and not exists(select 1 from public.credit_ledger l where l.workflow_charge_id=c.id
        and l.kind='technical_failure_credit')
  ) into reserved;
  return state||jsonb_build_object('recovery_epoch',marker,'charge_reserved',reserved);
end $$;

create function freeze_private.freeze(p_lease_token uuid,p_cost_counters jsonb,p_input jsonb,p_kind text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  m jsonb=p_input->'p_manifest'; auth jsonb=p_input->'p_archive';
  req jsonb=p_input#>'{p_recipe,request}'; sources jsonb; src jsonb; ref jsonb;
  pub jsonb=case when p_kind='first_service' then req->'public_input' else req end;
  parts jsonb; private_rows jsonb;
  k text; raw text; generation text; state jsonb; assembled jsonb;
begin
  if p_kind not in ('acquisition','first_service') or m->>'mode' is distinct from p_kind
    or m->>'user_id' is distinct from p_input->>'p_user_id'
    or m->>'case_id' is distinct from p_input->>'p_case_id'
    or m->>'job_id' is distinct from p_input->>'p_job_id' or p_input ? 'p_generation_canonical'
    or p_input->>'p_previous_canonical' is not null
    or jsonb_typeof(auth) is distinct from 'object' or not (auth ?| array['site','competitor','rendered'])
    or auth-array['site','competitor','rendered','generation'] <> '{}'::jsonb
    or jsonb_typeof(pub#>'{evidence_input,sources}') is distinct from 'array'
    or jsonb_array_length(pub#>'{evidence_input,sources}') not in (4,5)
    or octet_length(p_input::text)>40000000 then raise exception 'ARCHIVE_INVALID'; end if;
  state=public.inspect_v22_capability_preparation((m->>'user_id')::uuid,(m->>'case_id')::uuid,
    (m->>'job_id')::uuid,(p_input->>'p_run_generation')::integer,p_lease_token,p_kind);
  if state->>'lease_owned' is distinct from 'true' or state->>'manifest_exists' is distinct from 'false'
    then raise exception 'CAPABILITY_PREPARATION_LEASE_LOST'; end if;
  -- Authoritative backstop even if a worker restarts while holding the Redis slot.
  perform pg_advisory_xact_lock(22024, 1);
  for src in select value from jsonb_array_elements(pub#>'{evidence_input,sources}') loop
    k=src->>'kind';
    raw=p_input#>>array['p_public_source_canonicals',k];
    if raw is null or src ? 'payload' or src#>'{shared_snapshot,snapshot}' is not null then
      raise exception 'ARCHIVE_INVALID_SOURCE'; end if;
    if auth ? k then
      select value into strict ref from jsonb_array_elements(m->'snapshots') where value->>'source_kind'=k;
      perform freeze_private.attest(m,k,ref->>'payload_checksum',
         'sha256:'||encode(sha256(convert_to(raw,'UTF8')),'hex'),auth->>k);
    end if;
  end loop;
  -- Rebuild just the compact projection from single-copy sources and verify it
  -- independently. Preserve recipe source order, including shared SERP.
  select jsonb_agg(case when s->>'kind'='serp' and jsonb_typeof(s->'shared_snapshot')='object'
      then jsonb_set(s,'{shared_snapshot,snapshot}',v) else s end || jsonb_build_object('payload',v) order by n)
    into sources from jsonb_array_elements(pub#>'{evidence_input,sources}') with ordinality t(s,n)
    cross join lateral (select (p_input#>>array['p_public_source_canonicals',s->>'kind'])::jsonb as v) z;
  pub=jsonb_set(pub,'{evidence_input,sources}',sources);
  if p_kind='first_service' then
    -- Only public HTML is archived. The request contains private snapshot
    -- headers, never private payloads. Fetch GSC/GA4 from the bound rows;
    -- the original hydrate function still verifies all bindings and dates.
    parts=req#>'{first_party_input,snapshots}';
    if jsonb_typeof(parts) is distinct from 'array' or jsonb_array_length(parts)<>2
       or jsonb_array_length(sources)<>4
       or exists(select from jsonb_array_elements(parts) t(h)
          where h ?| array['normalized_payload','raw_payload'])
       or (select array_agg(h->>'source_type' order by h->>'source_type') from jsonb_array_elements(parts) t(h))
          is distinct from array['ga4','gsc']
       then raise exception 'CAPABILITY_RECIPE_PRIVATE_PAYLOAD_FORBIDDEN'; end if;
    select jsonb_agg(h || jsonb_build_object('normalized_payload',s.normalized_payload,'raw_payload',null) order by n)
      into private_rows from jsonb_array_elements(parts) with ordinality t(h,n)
      join public.data_snapshots s on s.id=(h->>'snapshot_id')::uuid
        and s.case_id=(m->>'case_id')::uuid and s.binding_id=(h->>'binding_id')::uuid
        and s.source_type=h->>'source_type' and s.payload_checksum=h->>'payload_checksum'
      join public.client_cases c on c.id=s.case_id and c.user_id=(m->>'user_id')::uuid;
    if jsonb_array_length(private_rows) is distinct from 2 then raise exception 'CAPABILITY_RECIPE_SOURCE_INVALID'; end if;
    req=jsonb_set(jsonb_set(req,'{public_input}',pub),'{first_party_input,snapshots}',private_rows);
  else
    req=pub;
  end if;
  generation=public.v22_review_canonical(req);
  perform freeze_private.attest(m,'generation',m->>'generation_input_checksum',
      'sha256:'||encode(sha256(convert_to(generation,'UTF8')),'hex'),auth->>'generation');
  assembled=(p_input-'p_archive')||jsonb_build_object('p_generation_canonical',generation);
  if p_kind='first_service' then
    return public.freeze_v22_first_service_preparation(p_lease_token,p_cost_counters,assembled);
  end if;
  return public.freeze_v22_acquisition_preparation(p_lease_token,p_cost_counters,assembled);
end $$;


revoke all on function freeze_private.freeze(uuid,jsonb,jsonb,text) from public,anon,authenticated,service_role;

create function public.freeze_v22_archived_acquisition(p_lease_token uuid,p_cost_counters jsonb,p_input jsonb)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select freeze_private.freeze(p_lease_token,p_cost_counters,p_input,'acquisition')
$$;

create function public.freeze_v22_archived_first_service(p_lease_token uuid,p_cost_counters jsonb,p_input jsonb)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select freeze_private.freeze(p_lease_token,p_cost_counters,p_input,'first_service')
$$;

create function public.prepare_v22_archived_reassessment(p_user_id uuid,p_case_id uuid,p_report_id uuid,
  p_request_id uuid,p_preview jsonb,p_canonical text,p_archive_signature text,p_archive_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m jsonb=p_preview#>'{report,input_manifest}';
begin
  if (m->>'user_id')::uuid is distinct from p_user_id or (m->>'case_id')::uuid is distinct from p_case_id
     or m->>'execution_type' is distinct from 'public_reassessment' then raise exception 'IDENTITY_INVALID'; end if;
  perform freeze_private.attest(m,'generation',m->>'generation_input_checksum',p_archive_digest,p_archive_signature);
  return public.prepare_v22_public_reassessment(p_user_id,p_case_id,p_report_id,p_request_id,p_preview,p_canonical);
end $$;
revoke all on function public.freeze_v22_archived_acquisition(uuid,jsonb,jsonb),
  public.freeze_v22_archived_first_service(uuid,jsonb,jsonb),
  public.inspect_v22_freeze_state(uuid,uuid,uuid,integer,uuid,text),
  public.prepare_v22_archived_reassessment(uuid,uuid,uuid,uuid,jsonb,text,text,text)
  from public,anon,authenticated;
grant execute on function public.freeze_v22_archived_acquisition(uuid,jsonb,jsonb),
  public.freeze_v22_archived_first_service(uuid,jsonb,jsonb),
  public.inspect_v22_freeze_state(uuid,uuid,uuid,integer,uuid,text),
  public.prepare_v22_archived_reassessment(uuid,uuid,uuid,uuid,jsonb,text,text,text)
  to service_role;
commit;
