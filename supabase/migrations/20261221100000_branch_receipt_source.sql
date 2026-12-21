-- No historical payload changes or changes to grants.
begin;
do $patch$
declare fn text;
begin
  if not exists (select 1 from pg_proc where oid='public.v22_a3_manifest_shape(jsonb)'::regprocedure
    and md5(prosrc)='43b33597565313f78cf6f652d951bdf1' and md5(pg_get_functiondef(oid))='6ebb3c7e5a3b2bd56a13cc1dc98fd7a8'
    and proacl::text='{postgres=X/postgres,service_role=X/postgres}') then raise exception 'RECEIPT_BASELINE_MISMATCH: public.v22_a3_manifest_shape(jsonb)'; end if;
  if not exists (select 1 from pg_proc where oid='public.validate_v24_customer_narrative(jsonb,boolean)'::regprocedure
    and md5(prosrc)='8b2e751e4fe5c507edfeada38a74d674' and md5(pg_get_functiondef(oid))='c570e7df932b046790249578c7034a76'
    and proacl::text='{postgres=X/postgres}') then raise exception 'RECEIPT_BASELINE_MISMATCH: public.validate_v24_customer_narrative(jsonb,boolean)'; end if;
  fn = pg_get_functiondef('public.v22_a3_manifest_shape(jsonb)'::regprocedure);
  execute replace(fn,$old$ if (m->>'ruleset_version' in ('v22_capability_public_v23'$old$,$new$ if m ? 'branch_receipt_source' then
   if m->>'ruleset_version' is distinct from 'v22_capability_public_v26'
      or coalesce(m->>'branch_receipt_source','') not in ('automatic','manual','none')
      or ((m->>'branch_receipt_source'='none') = (m ? 'identity_inheritance'))
   then raise exception 'CAPABILITY_RECEIPT_SOURCE_INVALID'; end if;
   -- Reduce the compatibility view only; the full manifest remains checksum-bound.
   m = m - 'branch_receipt_source';
 end if;
 if (m->>'ruleset_version' in ('v22_capability_public_v23'$new$);
  fn = pg_get_functiondef('public.validate_v24_customer_narrative(jsonb,boolean)'::regprocedure);
  execute replace(fn,$old$  if p_report->>'schema_version' = '2.2.20' then$old$,$new$  if manifest ? 'branch_receipt_source' then
    if p_report->>'schema_version' is distinct from '2.2.20'
       or manifest->>'branch_receipt_source' is distinct from
         (case when manifest ? 'identity_inheritance' then public.v26_branch_source(
            (manifest->>'user_id')::uuid, (manifest->>'case_id')::uuid,
            (manifest#>>'{identity_inheritance,source_identity_version_id}')::uuid)
          else 'none' end)
       or (narrative#>>'{customer_profile,match_kind}' <> 'unresolved'
           and narrative#>>'{customer_profile,match_kind}' is distinct from
           (case when manifest->>'execution_type'='public_reassessment' then 'human_confirmed'
                 when manifest#>>'{identity_inheritance,branch}' is distinct from 'retained' then 'machine_matched'
                 when manifest->>'branch_receipt_source'='automatic' then 'automatic'
                 else 'human_confirmed' end))
    then raise exception 'CAPABILITY_RECEIPT_SOURCE_INVALID'; end if;
  end if;
  if p_report->>'schema_version' = '2.2.20' then$new$);
  fn = pg_get_functiondef('public.validate_v24_customer_narrative(jsonb,boolean)'::regprocedure);
  execute replace(fn,$old$or coalesce(narrative#>>'{customer_profile,match_kind}','') not in ('unresolved','machine_matched','human_confirmed')$old$,$new$or (coalesce(narrative#>>'{customer_profile,match_kind}','') not in ('unresolved','machine_matched','human_confirmed')
         and not (manifest->>'branch_receipt_source' is not distinct from 'automatic'
                  and narrative#>>'{customer_profile,match_kind}' is not distinct from 'automatic'))$new$);
  if not exists (select 1 from pg_proc where oid='public.v22_a3_manifest_shape(jsonb)'::regprocedure
    and md5(prosrc)='b5d43b75c2bcbde9964d97b361e1c640' and md5(pg_get_functiondef(oid))='d8feefd731a61a18e2df1a7688361106'
    and proacl::text='{postgres=X/postgres,service_role=X/postgres}') then raise exception 'RECEIPT_BASELINE_MISMATCH: public.v22_a3_manifest_shape(jsonb)'; end if;
  if not exists (select 1 from pg_proc where oid='public.validate_v24_customer_narrative(jsonb,boolean)'::regprocedure
    and md5(prosrc)='905b8960c690b0acf9a3c5d5a18052fa' and md5(pg_get_functiondef(oid))='9b795453a895800c34d0e6af60ac76cf'
    and proacl::text='{postgres=X/postgres}') then raise exception 'RECEIPT_BASELINE_MISMATCH: public.validate_v24_customer_narrative(jsonb,boolean)'; end if;
end;
$patch$;
commit;
