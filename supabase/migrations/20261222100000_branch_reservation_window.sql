begin;
do $guard$
begin
  if not exists (select 1 from pg_proc
    where oid='public.validate_v22_preflight_branch_pin(jsonb,jsonb,jsonb)'::regprocedure
    and md5(prosrc)='8f50bf663e9b7cc13a5d537fea7c6138'
    and md5(pg_get_functiondef(oid))='3646630c1de42272a01c40273aad0c3e'
    and proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  then raise exception 'BRANCH_RESERVATION_BASELINE_MISMATCH'; end if;
end $guard$;

create or replace function public.validate_v22_preflight_branch_pin(pin jsonb,m jsonb,pub jsonb) returns void
language plpgsql stable set search_path=public as $$
declare proof jsonb=m->'identity_inheritance'; identity jsonb=pub->'business_identity';
  mode_ref jsonb=identity#>'{operating_model,confirmation_ref}'; visit_ref jsonb=identity#>'{operating_location,confirmation_ref}';
  source_ref text='preflight-branch-confirmation:'||(pin->>'id');
begin
  if proof->>'source_identity_version_id' is distinct from pin->>'id'
    or proof->>'source_identity_checksum' is distinct from pin->>'confirmation_checksum'
    or proof->>'source_revision' is distinct from pin->>'revision'
    or proof->>'confirmed_at' is distinct from pin->>'confirmed_at'
    or public.v22_review_hash(identity) is distinct from m->>'identity_checksum'
    or (proof->>'branch'='retained' and (identity->>'selected_branch_ref' is distinct from pin#>>'{evidence,branch_ref}'
      or identity->>'normalized_domain' is distinct from pin#>>'{evidence,domain}'
      or not exists (
        -- Admission, not completion, must be inside the proof's validity window.
        -- The getter joins the preparation with its charge, immutable binding and receipt.
        select 1 from public.workflow_charges w
        where (w.analysis_job_id,w.user_id,w.case_id)=
          ((m->>'job_id')::uuid,(m->>'user_id')::uuid,(m->>'case_id')::uuid)
          and w.workflow_kind='prospect'
          and w.created_at >= (pin#>>'{evidence,observed_at}')::timestamptz
          and w.created_at < (pin#>>'{evidence,expires_at}')::timestamptz
          and w.created_at <= (m->>'evaluated_at')::timestamptz
          and public.get_v22_acquisition_preflight_branch_pin(w.user_id,w.case_id,w.analysis_job_id)=pin
      )))
    or (proof->>'operating_model'='retained') is distinct from (mode_ref->>'confirmed_at' is not null)
    or (proof->>'operating_model'='retained' and (pin->>'operating_mode' is null
      or mode_ref->>'value' is distinct from pin->>'operating_mode'
      or mode_ref->>'confirmed_at' is distinct from pin->>'confirmed_at'
      or mode_ref->>'confirmed_by' is distinct from pin->>'confirmed_by'
      or mode_ref->>'reason' is distinct from pin->>'reason'
      or mode_ref->>'source_ref' is distinct from source_ref))
    or (proof->>'visits'='retained') is distinct from (visit_ref->>'confirmed_at' is not null)
    or (proof->>'visits'='retained' and (pin->>'customers_can_visit' is distinct from 'true'
      or visit_ref->>'confirmed_at' is distinct from pin->>'confirmed_at'
      or visit_ref->>'confirmed_by' is distinct from pin->>'confirmed_by'
      or visit_ref->>'source_ref' is distinct from source_ref
      or visit_ref->>'source_identity_version_id' is distinct from pin->>'id'))
  then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
end $$;

do $guard$
begin
  if not exists (select 1 from pg_proc
    where oid='public.validate_v22_preflight_branch_pin(jsonb,jsonb,jsonb)'::regprocedure
    and md5(prosrc)='007c60442e27b1ec8f8b0c534f4dc5e3'
    and md5(pg_get_functiondef(oid))='0102d876d7fb2fb46a5152a38da9631c'
    and proacl::text='{postgres=X/postgres,service_role=X/postgres}')
  then raise exception 'BRANCH_RESERVATION_BASELINE_MISMATCH'; end if;
end $guard$;
commit;
