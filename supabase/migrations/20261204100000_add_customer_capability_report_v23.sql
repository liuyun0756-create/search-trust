-- v23 report support. Existing frozen reports and inputs are never rewritten.

begin;

do $v23_guard$
declare entry record;
begin
 for entry in select * from (values
  ('public.v22_a3_manifest_shape(jsonb)','fb51cdfa5ddd12d303bcc5697c447e4c','9f4986549a9594ca62880b82d5c35bbe','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.v22_a3_report_shape(jsonb)','fbf8ca15345158e603c0f86b99244f0e','71651369f909486795bf207f1cf7a2fe','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.freeze_v22_analysis_manifest(uuid,uuid,uuid,jsonb,text,text)','21b652dffff62bbc234450c19fd703cc','8a73e0e6b841a04d6f44e3aecea41248','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.prepare_v22_capability_analysis_input_core(uuid,uuid,uuid,jsonb,text,jsonb,text,jsonb,text,integer)','95c5c5815ff5a6977f158feeac96c878','86f2ed577f195ea4ec8c490ea29c5636','{postgres=X/postgres}'),
  ('public.store_v22_capability_report(uuid,uuid,uuid,jsonb,text,integer)','06d3d0d1b6d85a7e9ac13f097f3a5ead','9fb6881aa61bec49015c6f38114b0d8f','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.validate_v22_keyword_visibility(jsonb)','57d513bf0c132a85a42bc105182c443e','8d0b4a2dbe932cffd3bd395839defba0','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.validate_v22_gbp_comparison(jsonb,boolean)','976144ff4efc3e323e87cccd6a5a2ffd','2b0cea2d6cf3c8821318d2abe0d3f57d','{postgres=X/postgres}'),
  ('public.validate_v22_possible_reasons(jsonb,boolean)','a8ac1e1eeb5fceb6fe795d2f46071344','8320775098a2358a01f61dfde0363c1b','{postgres=X/postgres}'),
  ('public.enforce_v22_delivery_prerequisites()','5e996b873d4715831777df5be4e1399a','16978eaaf5bf35d8cbfc63e8924c8523','{postgres=X/postgres}'),
  ('public.get_v22_completed_plan_source(uuid,uuid,uuid)','cfd75d927271ddf2167ee3d232b24080','b32a1cba1877e1902463785b8f20e133','{postgres=X/postgres}'),
  ('public.list_v22_completed_capability_reports(uuid)','73b3bbd5d26d4bc69fa597e6306b7e23','de05e6e93b8eca70f0fc60fb61313a9a','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.save_v22_report_content_revision(uuid,uuid,uuid,jsonb)','bae42543b0061e36b130280b78adeba4','d032a96b89e46f88b3bbab43d74d9a24','{postgres=X/postgres}'),
  ('public.check_v22_acquisition_preparation_binding()','c9acc339bc049f4e8779295309e7b78a','6c0a9241218830a329193aeebf710221','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.get_v22_acquisition_identity_pin(uuid,uuid,uuid)','d572b6578ca32dcfe1e27b84e6c125b3','49473d1b845f377ef2bfab8915f5ea8e','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.resolve_v22_report_recipe(jsonb,boolean)','07a5397343a9b876fea84356a83b2bab','8949f520781dce152a60f3afbf72b2ab','{postgres=X/postgres}'),
  ('public.prepare_v22_public_reassessment(uuid,uuid,uuid,uuid,jsonb,text)','4fe1e3024bf74354f51f86fbbec1f6e9','03e5f96ebd8d103b9868bfee26feec60','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.commit_v22_public_reassessment(uuid,uuid,uuid,uuid)','7a79d22d2cc218ea43b98c053c62170d','b23b449ce3029f2b01b53a10140fb3f0','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.validate_v22_reassessment_report(jsonb,boolean)','27182b1590d1401ee5071e96b8487b08','b32deab68d5b13d7916a86dbfbe2afa3','{postgres=X/postgres}')
 ) expected(signature, source_md5, definition_md5, acl) loop
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(entry.signature)
    and md5(p.prosrc)=entry.source_md5 and md5(pg_get_functiondef(p.oid))=entry.definition_md5
    and p.proacl::text is not distinct from entry.acl)
  then raise exception 'V23_BASELINE_MISMATCH: %', entry.signature; end if;
 end loop;
end $v23_guard$;


do $v23_constraints$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.capability_report_versions'::regclass
    and conname='capability_report_input_variant' and md5(pg_get_constraintdef(oid))='257b4727e1067bed05e15cf2e530b14e')
  then raise exception 'V23_BASELINE_MISMATCH: capability_report_input_variant'; end if;
  if not exists(select 1 from pg_constraint where conrelid='public.capability_report_versions'::regclass
    and conname='capability_report_versions_schema_version_check' and md5(pg_get_constraintdef(oid))='7343c61ba462f5ead01919722848e889')
  then raise exception 'V23_BASELINE_MISMATCH: capability_report_versions_schema_version_check'; end if;
end $v23_constraints$;

alter table public.capability_report_versions
  drop constraint capability_report_input_variant,
  add constraint capability_report_input_variant CHECK ((((schema_version = ANY (ARRAY['2.2.2'::text, '2.2.4'::text, '2.2.5'::text, '2.2.6'::text, '2.2.7'::text, '2.2.8'::text, '2.2.9'::text, '2.2.10'::text, '2.2.11'::text, '2.2.12'::text, '2.2.13'::text, '2.2.15'::text, '2.2.16'::text, '2.2.17'::text, '2.2.18'::text])) AND (manifest_id IS NOT NULL) AND (review_input_job_id IS NULL)) OR ((schema_version = '2.2.3'::text) AND (manifest_id IS NULL) AND (review_input_job_id IS NOT NULL) AND (review_input_job_id = id)))),
  drop constraint capability_report_versions_schema_version_check,
  add constraint capability_report_versions_schema_version_check CHECK ((schema_version = ANY (ARRAY['2.2.2'::text, '2.2.3'::text, '2.2.4'::text, '2.2.5'::text, '2.2.6'::text, '2.2.7'::text, '2.2.8'::text, '2.2.9'::text, '2.2.10'::text, '2.2.11'::text, '2.2.12'::text, '2.2.13'::text, '2.2.15'::text, '2.2.16'::text, '2.2.17'::text, '2.2.18'::text])));


create function public.v22_capability_versions()
returns table (
  ruleset_version text, manifest_version text, report_version text, status text, envelope text, review_method text,
  binds_identity boolean, binds_keywords boolean, labelled_findings boolean, contact_fields integer,
  inventory_version integer, rendered_sources text, supports_gbp boolean
)
language sql immutable
set search_path = public
as $versions$
  values
    ('v22_capability_public_v1', 'v22_analysis_input_v1', '2.2.2', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'none', false),
    ('v22_capability_public_v2', 'v22_analysis_input_v1', '2.2.2', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'none', false),
    ('v22_capability_public_v3', 'v22_analysis_input_v1', '2.2.2', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'none', false),
    ('v22_capability_public_v4', 'v22_analysis_input_v1', '2.2.2', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'none', false),
    ('v22_capability_public_v5', 'v22_analysis_input_v1', '2.2.2', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'none', false),
    ('v22_capability_public_v6', 'v22_analysis_input_v1', '2.2.2', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'none', false),
    ('v22_capability_public_v7', 'v22_analysis_input_v2', '2.2.4', 'historical', 'direct', 'historical', false, false, false, 0, 1, 'required', false),
    ('v22_capability_public_v8', 'v22_analysis_input_v1', '2.2.5', 'historical', 'direct', 'historical', false, false, true, 4, 1, 'none', false),
    ('v22_capability_public_v8', 'v22_analysis_input_v2', '2.2.5', 'historical', 'direct', 'historical', false, false, true, 4, 1, 'required', false),
    ('v22_capability_public_v9', 'v22_analysis_input_v1', '2.2.5', 'historical', 'direct', 'historical', false, false, true, 4, 2, 'none', false),
    ('v22_capability_public_v9', 'v22_analysis_input_v2', '2.2.5', 'historical', 'direct', 'historical', false, false, true, 4, 2, 'required', false),
    ('v22_capability_public_v10', 'v22_analysis_input_v1', '2.2.5', 'historical', 'direct', 'historical', false, false, true, 4, 2, 'none', false),
    ('v22_capability_public_v10', 'v22_analysis_input_v2', '2.2.5', 'historical', 'direct', 'historical', false, false, true, 4, 2, 'required', false),
    ('v22_capability_public_v11', 'v22_analysis_input_v1', '2.2.6', 'historical', 'direct', 'historical', false, false, true, 5, 3, 'none', false),
    ('v22_capability_public_v11', 'v22_analysis_input_v2', '2.2.6', 'historical', 'direct', 'historical', false, false, true, 5, 3, 'required', false),
    ('v22_capability_public_v12', 'v22_analysis_input_v1', '2.2.7', 'historical', 'direct', 'historical', false, false, true, 5, 3, 'none', false),
    ('v22_capability_public_v12', 'v22_analysis_input_v2', '2.2.7', 'historical', 'direct', 'historical', false, false, true, 5, 3, 'required', false),
    ('v22_capability_public_v13', 'v22_analysis_input_v3', '2.2.8', 'historical', 'direct', 'historical', true, false, true, 5, 3, 'optional', false),
    ('v22_capability_public_v14', 'v22_analysis_input_v4', '2.2.9', 'historical', 'direct', 'historical', true, true, true, 5, 3, 'optional', false),
    ('v22_capability_public_v15', 'v22_analysis_input_v5', '2.2.10', 'historical', 'direct', 'historical', true, true, true, 5, 3, 'optional', true),
    ('v22_capability_public_v16', 'v22_analysis_input_v6', '2.2.11', 'historical', 'direct', 'historical', true, true, true, 5, 3, 'optional', true),
    ('v22_capability_public_v17', 'v22_analysis_input_v7', '2.2.12', 'historical', 'direct', 'historical', true, true, true, 5, 3, 'optional', true),
    ('v22_capability_public_v18', 'v22_analysis_input_v8', '2.2.13', 'active', 'direct', 'historical', true, true, true, 5, 3, 'optional', true),
    ('v22_capability_public_v19', 'v22_analysis_input_v9', '2.2.14', 'reserved', 'direct', 'unsupported', true, true, true, 5, 3, 'optional', false),
    ('v22_capability_public_v20', 'v22_analysis_input_v10', '2.2.15', 'active', 'direct', 'historical', true, true, true, 5, 3, 'optional', true),
    ('v22_capability_public_v21', 'v22_analysis_input_v11', '2.2.16', 'active', 'inherited', 'historical', true, true, true, 5, 3, 'optional', false),
    ('v22_capability_public_v22', 'v22_analysis_input_v12', '2.2.17', 'active', 'reviews', 'preview', true, true, true, 5, 3, 'optional', false),
    ('v22_capability_public_v23', 'v22_analysis_input_v13', '2.2.18', 'active', 'customer', 'preview', true, true, true, 5, 3, 'optional', false),
    ('v22_capability_service_v1', 'v22_analysis_input_v1', '2.2.2', 'historical', 'service', 'unsupported', false, false, false, 0, 1, 'none', false),
    ('v22_capability_service_v2', 'v22_analysis_input_v1', '2.2.2', 'historical', 'service', 'unsupported', false, false, false, 0, 1, 'none', false),
    ('v22_capability_service_v3', 'v22_analysis_input_v1', '2.2.2', 'historical', 'service', 'unsupported', false, false, false, 0, 1, 'none', false),
    ('v22_capability_service_v4', 'v22_analysis_input_v1', '2.2.2', 'historical', 'service', 'unsupported', false, false, false, 0, 1, 'none', false),
    ('v22_capability_service_v5', 'v22_analysis_input_v1', '2.2.5', 'historical', 'service', 'unsupported', false, false, true, 0, 1, 'none', false)
$versions$;
revoke all on function public.v22_capability_versions() from public, anon, authenticated;
grant execute on function public.v22_capability_versions() to service_role;


CREATE OR REPLACE FUNCTION public.validate_v22_gbp_comparison(p jsonb, p_allow_preview boolean, p_legacy_business_name text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m jsonb; saved_manifest jsonb=p->'input_manifest'; review_version boolean=coalesce(((p->'input_manifest')->>'ruleset_version'='v22_capability_public_v22' or
      ((p->'input_manifest')->>'ruleset_version'='v22_capability_public_v23' and exists(select 1 from jsonb_array_elements((p->'input_manifest')->'snapshots') as snapshot_ref(value)
          where snapshot_ref.value->>'source_kind'='public_gbp' and snapshot_ref.value->>'schema_version'='customer_public_gbp_snapshot_v3'))),false); v jsonb=p->'gbp_comparison'; customer jsonb; rivals jsonb; market jsonb; run jsonb; record jsonb; call jsonb; profile_time timestamptz; customer_time timestamptz;
 row jsonb; item jsonb; original jsonb; profile jsonb; review jsonb; d jsonb; other jsonb; val jsonb;
 source_id text; customer_id text; rival_id text; field text; path text; idx integer=0; n integer; r integer; count90 integer;
 ts timestamptz; latest timestamptz; bad_dates boolean; min_at timestamptz; max_at timestamptz; i integer;
begin
 if p_legacy_business_name is not null then
   if coalesce(p_allow_preview,false) or saved_manifest->>'execution_type' is distinct from 'public_reassessment'
    or (select v.review_method from public.v22_capability_versions() v
        where v.ruleset_version=saved_manifest->>'ruleset_version'
          and v.manifest_version=saved_manifest->>'schema_version'
          and v.status<>'reserved') is distinct from 'historical'
 then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
 end if;
  p=public.v22_a3_report_shape(p);
  m := p->'input_manifest';
 if coalesce(p->>'schema_version','') not in ('2.2.10','2.2.11','2.2.12','2.2.13','2.2.15') then
  if p ? 'gbp_comparison' then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if; return;
 end if;
 if m->>'ruleset_version' is distinct from (case when p->>'schema_version'='2.2.15' then 'v22_capability_public_v20' when p->>'schema_version'='2.2.13' then 'v22_capability_public_v18' when p->>'schema_version'='2.2.12' then 'v22_capability_public_v17' when p->>'schema_version'='2.2.11' then 'v22_capability_public_v16' else 'v22_capability_public_v15' end) or m->>'schema_version' is distinct from (case when p->>'schema_version'='2.2.15' then 'v22_analysis_input_v10' when p->>'schema_version'='2.2.13' then 'v22_analysis_input_v8' when p->>'schema_version'='2.2.12' then 'v22_analysis_input_v7' when p->>'schema_version'='2.2.11' then 'v22_analysis_input_v6' else 'v22_analysis_input_v5' end)
  or v->>'schema_version' is distinct from (case when review_version then 'gbp_comparison_v2' else 'gbp_comparison_v1' end) or jsonb_typeof(v->'rows') is distinct from 'array'
  or jsonb_array_length(v->'rows') not between 1 and 4 or jsonb_typeof(v->'differences') is distinct from 'array'
  or jsonb_array_length(v->'differences')<>6 or (v-array['schema_version','rows','differences']-case when review_version then 'customer_sampling' else '' end)<>'{}'::jsonb
 then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
 select s.normalized_payload,s.id::text into customer,customer_id from public.data_snapshots s
 join jsonb_array_elements(m->'snapshots') ref on s.id=(ref->>'snapshot_id')::uuid
 where ref->>'source_kind'='public_gbp' and s.case_id=(m->>'case_id')::uuid and s.payload_checksum=ref->>'payload_checksum';
 select s.normalized_payload,s.id::text into rivals,rival_id from public.data_snapshots s
 join jsonb_array_elements(m->'snapshots') ref on s.id=(ref->>'snapshot_id')::uuid
 where ref->>'source_kind'='competitor' and s.case_id=(m->>'case_id')::uuid and s.payload_checksum=ref->>'payload_checksum';
 select s.normalized_payload into market from public.data_snapshots s join jsonb_array_elements(m->'snapshots') ref on s.id=(ref->>'snapshot_id')::uuid where ref->>'source_kind'='serp';
 select (ref->>'fetched_at')::timestamptz into customer_time from jsonb_array_elements(m->'snapshots') ref where ref->>'source_kind'='public_gbp';
 if customer is null or rivals is null or jsonb_array_length(v->'rows')<>1+jsonb_array_length(rivals->'competitors') then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
 if review_version and v->'customer_sampling' is distinct from (
  select jsonb_build_object('sampled_at',s->'sampled_at','page_count',jsonb_array_length(s->'pages'),
    'returned_count',(select coalesce(sum((page->>'returned')::int),0) from jsonb_array_elements(s->'pages') page),
    'sort_verified',jsonb_array_length(s->'pages')>0 and not exists (
      select 1 from jsonb_array_elements(s->'pages') page where page->>'sort_verified' is distinct from 'true'),
    'stop',s->'stop','invalid_records',s->'invalid_records','discarded_recent_or_invalid',s->'discarded_recent_or_invalid')
  from (select customer->'review_sample' s) sample
 ) then raise exception 'CAPABILITY_CUSTOMER_REVIEWS_VALUE_INVALID'; end if;
 for row in select value from jsonb_array_elements(v->'rows') loop
  if row->>'subject' is distinct from (case when idx=0 then 'customer' else 'competitor' end)
   or jsonb_typeof(row->'metrics') is distinct from 'object' or row-array['subject','name','metrics']<>'{}'::jsonb
   or (row->'metrics')-array['categories','rating','review_count','reviews_90d','latest_review','visible_replies']<>'{}'::jsonb
   or (select count(*) from jsonb_object_keys(row->'metrics'))<>6 then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
  original=case when idx=0 then customer else rivals#>array['competitors',(idx-1)::text] end;
  profile=original->'public_gbp';
  if idx>0 and row->>'name' is distinct from original#>>'{competitor,business_name}' then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
  if idx=0 and row->>'name' is distinct from m#>>'{business,business_name}' then
   -- BusinessScope does not carry a name in every historical source. Bind via recipe instead.
   if row->>'name' is distinct from (case when p_legacy_business_name is not null then p_legacy_business_name
       else public.resolve_v22_report_recipe(saved_manifest,p_allow_preview)#>>'{request,business_identity,business_name}' end)
   then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
  end if;
  profile_time=null;
  if idx>0 then
   if profile->>'request_record_id' is not null then profile_time=(profile->>'collected_at')::timestamptz;
   else
    <<source_time>>
    for run in select value from jsonb_array_elements(market->'query_runs') loop
     for record in select value from jsonb_array_elements(run->'results') loop
      if exists(select 1 from unnest(array['provider_cid','provider_data_id','provider_place_id']) k where record->>k is not null and record->k=profile->k)
       and record->'rating'=profile->'rating' and record->'review_count'=profile->'review_count' and record->'categories'=profile->'categories' then
       call=case when record->>'result_type'='maps' then run->'maps_call' else run->'google_call' end;
       if call->>'status'='succeeded' and call->>'checkpoint_hit'='false' then profile_time=(call->>'completed_at')::timestamptz; exit source_time; end if;
      end if;
     end loop;
    end loop;
   end if;
   select count(*),count(*) filter(where length(btrim(coalesce(x->>'owner_response_text','')))>0),
      min((x->>'collected_at')::timestamptz),max((x->>'iso_date')::timestamptz),
      coalesce(bool_or(x->>'iso_date' is null or (x->>'iso_date')::timestamptz>(x->>'collected_at')::timestamptz),false)
     into n,r,ts,latest,bad_dates from (
       select distinct on (coalesce(x->>'provider_review_id',x->>'review_record_id')) x
       from jsonb_array_elements(original->'reviews') with ordinality t(x,num)
       order by coalesce(x->>'provider_review_id',x->>'review_record_id'),num desc
     ) reviews;
   select count(*) into count90 from (
    select distinct on (coalesce(x->>'provider_review_id',x->>'review_record_id')) x
    from jsonb_array_elements(original->'reviews') with ordinality t(x,num)
    order by coalesce(x->>'provider_review_id',x->>'review_record_id'),num desc
   ) reviews where (x->>'iso_date')::timestamptz between ts-interval '90 days' and ts;
  end if;
  foreach field in array array['categories','rating','review_count','reviews_90d','latest_review','visible_replies'] loop
   item=row#>array['metrics',field];
   if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'status','') not in ('observed','not_checked','not_applicable')
    or jsonb_typeof(item->'source_refs') is distinct from 'array'
    or item-array['status','value','lower_bound','numerator','denominator','reason','sampled_at','source_refs']<>'{}'::jsonb
   then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
   if review_version and idx=0 and field in ('reviews_90d','latest_review','visible_replies') then
    perform public.validate_v22_customer_review_metric(customer,customer_id,customer_time,field,item);
    continue;
   end if;
   if idx=0 and field in ('reviews_90d','latest_review','visible_replies') then
    if item->>'status' is distinct from 'not_checked' or item->>'reason' is distinct from 'customer_reviews_not_collected'
     or item->'source_refs' is distinct from '[]'::jsonb then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
   else
    path=case when idx=0 then customer_id||':/payload/record/fields/'||field else rival_id||':/payload/competitors/'||(idx-1)::text||case when field in ('categories','rating','review_count') then '/public_gbp/'||field else '/reviews' end end;
    if item->'source_refs' is distinct from jsonb_build_array(path) then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
   end if;
   if item->>'status'='observed' then
    if idx>0 and (profile is null or lower((regexp_match(profile->>'website_url','^https?://(?:www\.)?([^/:?#@]+)'))[1]) is distinct from lower((regexp_match(original#>>'{competitor,website_url}','^https?://(?:www\.)?([^/:?#@]+)'))[1])
       or (field in ('categories','rating','review_count') and original->>'public_gbp_status'='unavailable')
       or (field in ('reviews_90d','latest_review','visible_replies') and n>0 and original->>'reviews_status'='unavailable')) then raise exception 'CAPABILITY_GBP_COMPARISON_IDENTITY_INVALID'; end if;
    if item->'value' is null or item->'value'='null'::jsonb then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
    if field in ('categories','rating','review_count') then
     if (item->>'sampled_at')::timestamptz is distinct from (case when idx=0 then customer_time else profile_time end) then raise exception 'CAPABILITY_GBP_COMPARISON_TIME_INVALID'; end if;
     val=case when idx=0 then customer#>array['record','fields',field,'value'] else profile->field end;
     if item->'value' is distinct from val or (idx=0 and customer#>>array['record','fields',field,'state'] is distinct from 'observed') then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    elsif field='reviews_90d' then
     if n>0 and (item->>'sampled_at')::timestamptz is distinct from ts then raise exception 'CAPABILITY_GBP_COMPARISON_TIME_INVALID'; end if;
     if item->'value' is distinct from to_jsonb(case when n=0 and (profile->>'review_count')::integer=0 then 0 else count90 end)
      or (n>0 and (bad_dates or item->>'lower_bound' is distinct from 'true')) then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    elsif field='latest_review' then
     if (item->>'sampled_at')::timestamptz is distinct from ts then raise exception 'CAPABILITY_GBP_COMPARISON_TIME_INVALID'; end if;
     if bad_dates or n=0 or (item->>'value')::timestamptz is distinct from latest then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    elsif field='visible_replies' then
     if (item->>'sampled_at')::timestamptz is distinct from ts then raise exception 'CAPABILITY_GBP_COMPARISON_TIME_INVALID'; end if;
     if n=0 or (item->>'numerator')::integer is distinct from r or (item->>'denominator')::integer is distinct from n
      or abs((item->>'value')::double precision-r::double precision/n)>1e-12 then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    end if;
   elsif item->'value' is distinct from 'null'::jsonb or item->>'lower_bound' is distinct from 'false'
     or item->'numerator' is distinct from 'null'::jsonb or item->'denominator' is distinct from 'null'::jsonb then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID';
   end if;
  end loop;
  idx=idx+1;
 end loop;
 idx=0;
 foreach field in array array['categories','rating','review_count','reviews_90d','latest_review','visible_replies'] loop
  d=v#>array['differences',idx::text];item=v#>array['rows','0','metrics',field];
  if d->>'metric' is distinct from field or coalesce(d->>'status','') not in ('observed','not_checked') or jsonb_typeof(d->'competitor_indices') is distinct from 'array' then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
  if d->>'status'='observed' then
   if (field not in ('categories','rating','review_count') and not (review_version and field in ('reviews_90d','latest_review'))) or item->>'status' is distinct from 'observed' or item->>'sampled_at' is null
    or jsonb_array_length(d->'competitor_indices')<2 or jsonb_array_length(d->'competitor_indices')>3 or d->>'reason' is distinct from 'same_direction'
    or (select count(distinct x) from jsonb_array_elements(d->'competitor_indices') x)<>jsonb_array_length(d->'competitor_indices') then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
   min_at=(item->>'sampled_at')::timestamptz;max_at=min_at;
   for i in select value::integer from jsonb_array_elements_text(d->'competitor_indices') loop
    other=v#>array['rows',i::text,'metrics',field];
    if i<1 or i>=jsonb_array_length(v->'rows') or other->>'status' is distinct from 'observed' or other->>'sampled_at' is null
     or ((not review_version or field<>'reviews_90d') and (other->>'lower_bound' is distinct from 'false' or item->>'lower_bound' is distinct from 'false')) then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
    if field='categories' and (d->>'direction' is distinct from 'different_categories' or not exists(
      select 1 from jsonb_array_elements_text(other->'value') category where not (item->'value' ? category)
      and (select count(*) from jsonb_array_elements_text(d->'competitor_indices') ci where v#>array['rows',ci,'metrics','categories','value'] ? category)>=2))
     then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    if review_version and field='latest_review' then
     if not ((d->>'direction'='higher' and (other->>'value')::timestamptz>(item->>'value')::timestamptz)
       or (d->>'direction'='lower' and (other->>'value')::timestamptz<(item->>'value')::timestamptz)) then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    elsif review_version and field='reviews_90d' then
     if not ((d->>'direction'='higher' and item->>'lower_bound'='false' and (other->>'value')::numeric>(item->>'value')::numeric)
       or (d->>'direction'='lower' and other->>'lower_bound'='false' and (other->>'value')::numeric<(item->>'value')::numeric)) then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    elsif field<>'categories' and not ((d->>'direction'='higher' and (other->>'value')::numeric>(item->>'value')::numeric)
       or (d->>'direction'='lower' and (other->>'value')::numeric<(item->>'value')::numeric)) then raise exception 'CAPABILITY_GBP_COMPARISON_VALUE_INVALID'; end if;
    min_at=least(min_at,(other->>'sampled_at')::timestamptz);max_at=greatest(max_at,(other->>'sampled_at')::timestamptz);
   end loop;
   if max_at-min_at>interval '24 hours' then raise exception 'CAPABILITY_GBP_COMPARISON_TIME_INVALID'; end if;
  elsif d->'direction' is distinct from 'null'::jsonb or d->'competitor_indices' is distinct from '[]'::jsonb then raise exception 'CAPABILITY_GBP_COMPARISON_INVALID'; end if;
  idx=idx+1;
 end loop;
end $function$;

revoke all on function public.validate_v22_gbp_comparison(jsonb,boolean,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_v22_possible_reasons(p jsonb, p_allow_preview boolean, p_legacy_business_name text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m jsonb; g jsonb=p->'gbp_comparison'; original_report jsonb=p;
 review_version boolean=coalesce(((p->'input_manifest')->>'ruleset_version'='v22_capability_public_v22' or
      ((p->'input_manifest')->>'ruleset_version'='v22_capability_public_v23' and exists(select 1 from jsonb_array_elements((p->'input_manifest')->'snapshots') as snapshot_ref(value)
          where snapshot_ref.value->>'source_kind'='public_gbp' and snapshot_ref.value->>'schema_version'='customer_public_gbp_snapshot_v3'))),false); dates text; d jsonb; item jsonb; items jsonb='[]'; refs jsonb; indices jsonb;
 metric text; label text; own text; nums text; own_value text; i integer; idx integer; wanted jsonb;
begin
  p=public.v22_a3_report_shape(p);
  m := p->'input_manifest';
 if coalesce(p->>'schema_version','') not in ('2.2.12','2.2.13','2.2.15') then
  if p ? 'possible_reasons' then raise exception 'CAPABILITY_REASONS_VERSION_INVALID';end if;return;
 end if;
 if m->>'ruleset_version' is distinct from (case when p->>'schema_version'='2.2.15' then 'v22_capability_public_v20' when p->>'schema_version'='2.2.13' then 'v22_capability_public_v18' else 'v22_capability_public_v17' end) or m->>'schema_version' is distinct from (case when p->>'schema_version'='2.2.15' then 'v22_analysis_input_v10' when p->>'schema_version'='2.2.13' then 'v22_analysis_input_v8' else 'v22_analysis_input_v7' end) then raise exception 'CAPABILITY_REASONS_VERSION_INVALID';end if;
 perform public.validate_v22_gbp_comparison(case when review_version or original_report->>'schema_version'='2.2.18' then original_report else p end,p_allow_preview,p_legacy_business_name);
 perform public.validate_v22_landing_comparison(p);
 foreach metric in array array['rating','review_count'] loop
  select value,(ordinality-1)::integer into d,idx from jsonb_array_elements(g->'differences') with ordinality where value->>'metric'=metric;
  if d->>'status'<>'observed' or d->>'direction'<>'higher' then continue;end if;
  indices=d->'competitor_indices';refs=jsonb_build_array('/gbp_comparison/differences/'||idx)||(g#>array['rows','0','metrics',metric,'source_refs']);
  if jsonb_array_length(g#>array['rows','0','metrics',metric,'source_refs'])=0 then continue;end if;
  nums='';
  for i in select value::integer from jsonb_array_elements_text(indices) loop
   if jsonb_array_length(g#>array['rows',i::text,'metrics',metric,'source_refs'])=0 then nums=null;exit;end if;
   nums=nums||case when nums='' then '' else ', ' end||trim_scale((g#>>array['rows',i::text,'metrics',metric,'value'])::numeric)::text;
   refs=refs||(g#>array['rows',i::text,'metrics',metric,'source_refs']);
  end loop;
  if nums is null then continue;end if;
  own_value=trim_scale((g#>>array['rows','0','metrics',metric,'value'])::numeric)::text;
  label=case when metric='rating' then 'ratings' else 'review totals' end;own=case when metric='rating' then 'rating' else 'review total' end;
  item=jsonb_build_object('metric',metric,'classification','inference','basis_refs',refs,'competitor_indices',indices,'customer_text',
    'Sample competitor '||label||': '||nums||'; your '||own||': '||own_value||'. This difference may be one contributing factor. These observations do not establish ranking causation.');
  items=items||jsonb_build_array(item);
 end loop;
 if review_version and g#>>'{differences,3,direction}'='higher' and g#>>'{differences,4,direction}'='higher' then
  select to_jsonb(array_agg(x::int order by x::int)) into indices
   from jsonb_array_elements_text(g#>'{differences,3,competitor_indices}') x
   where (g#>'{differences,4,competitor_indices}') @> jsonb_build_array(x::int);
  if jsonb_array_length(indices)>=2 then
   refs=jsonb_build_array('/gbp_comparison/differences/3','/gbp_comparison/differences/4');
   foreach metric in array array['reviews_90d','latest_review'] loop
    refs=refs||(g#>array['rows','0','metrics',metric,'source_refs']);
    for i in select value::int from jsonb_array_elements_text(indices) loop
     refs=refs||(g#>array['rows',i::text,'metrics',metric,'source_refs']);
    end loop;
   end loop;
   nums='';dates='';
   for i in select value::int from jsonb_array_elements_text(indices) loop
    nums=concat_ws(', ',nullif(nums,''),(case when g#>>array['rows',i::text,'metrics','reviews_90d','lower_bound']='true' then 'at least ' else '' end)
       ||trim_scale((g#>>array['rows',i::text,'metrics','reviews_90d','value'])::numeric)::text);
    dates=concat_ws(', ',nullif(dates,''),left(g#>>array['rows',i::text,'metrics','latest_review','value'],10));
   end loop;
   item=jsonb_build_object('metric','recent_review_activity','classification','inference','basis_refs',refs,'competitor_indices',indices,'customer_text',
     'Sample competitors had '||nums||' reviews in their 90-day windows and sample latest dates of '||dates||'. Your profile had '
     ||trim_scale((g#>>'{rows,0,metrics,reviews_90d,value}')::numeric)::text||' reviews in its sampled 90-day window and a sample latest date of '
     ||left(g#>>'{rows,0,metrics,latest_review,value}',10)||'. This difference may be one contributing factor. These observations do not establish ranking causation.');
   items=items||jsonb_build_array(item);
  end if;
 end if;
 wanted=jsonb_build_object('schema_version',case when review_version then 'possible_reasons_v2' else 'possible_reasons_v1' end,'status',case when jsonb_array_length(items)>0 then 'assessed' else 'not_assessed' end,'items',items);
 if p->'possible_reasons' is distinct from wanted then raise exception 'CAPABILITY_REASONS_BINDING_INVALID';end if;
end $function$;

revoke all on function public.validate_v22_possible_reasons(jsonb,boolean,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_v22_reassessment_report(p jsonb, p_allow_preview boolean, p_legacy_business_name text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare manifest jsonb=p->'input_manifest'; gbp jsonb; recipe jsonb;
begin
 if p->>'schema_version'='2.2.18' and (
  jsonb_typeof(p->'contact_checks') is distinct from 'array'
  or exists (select 1 from jsonb_array_elements(p->'contact_checks') check_row
    where (check_row ? 'not_checked_reason') is distinct from (check_row->>'status'='not_checked')
    or (check_row ? 'not_checked_reason' and coalesce(check_row->>'not_checked_reason','') not in ('source_missing','source_ineligible','identity_unresolved','site_content_not_checked','comparison_time_gap','comparator_unsupported','operating_model_unresolved','operating_location_unresolved','public_profile_field_not_readable','field_not_observed','hours_not_comparable','conflicting_hours_sources')))
 ) then raise exception 'CAPABILITY_CONTACT_CHECKS_INVALID'; end if;
 if (manifest->>'ruleset_version'='v22_capability_public_v22' or
      (manifest->>'ruleset_version'='v22_capability_public_v23' and exists(select 1 from jsonb_array_elements(manifest->'snapshots') as snapshot_ref(value)
          where snapshot_ref.value->>'source_kind'='public_gbp' and snapshot_ref.value->>'schema_version'='customer_public_gbp_snapshot_v3'))) then
   recipe=public.resolve_v22_report_recipe(manifest,p_allow_preview);
   select s.normalized_payload into gbp
     from jsonb_array_elements(manifest->'snapshots') ref
     join public.data_snapshots s on s.id=(ref->>'snapshot_id')::uuid
     where ref->>'source_kind'='public_gbp' and s.case_id=(manifest->>'case_id')::uuid
       and s.payload_checksum=ref->>'payload_checksum';
   perform public.validate_v22_customer_review_sample(gbp,manifest,recipe#>>'{request,business_identity,selected_branch_ref}');
 end if;
 perform public.validate_v22_keyword_visibility(p);
 perform public.validate_v22_gbp_comparison(p,p_allow_preview,p_legacy_business_name);
 perform public.validate_v22_landing_comparison(p);
 perform public.validate_v22_possible_reasons(p,p_allow_preview,p_legacy_business_name);
 perform public.validate_v22_local_entity_coverage(p);
 perform public.validate_v22_action_advice(p);
 perform public.validate_v22_candidate_pool(p);
end
$function$;

revoke all on function public.validate_v22_reassessment_report(jsonb,boolean,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_v22_acquisition_version(m jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare release_number text; registered text;
begin
 release_number=substring(m->>'ruleset_version' from '^v22_capability_public_v([0-9]{1,4})$');
 if m->>'mode' is distinct from 'acquisition'
   or m->>'execution_type'='public_reassessment'
   or release_number is null or release_number::integer<18
 then return; end if;
 select v.status into registered from public.v22_capability_versions() v
 where v.ruleset_version=m->>'ruleset_version' and v.manifest_version=m->>'schema_version';
 if registered is distinct from 'active' then
   raise exception 'CAPABILITY_VERSION_UNSUPPORTED';
 end if;
end
$function$;

revoke all on function public.check_v22_acquisition_version(jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.v22_a3_manifest_shape(m jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare shape jsonb; proof jsonb; manifest_version text; ruleset text;
begin
 if (m->>'ruleset_version'='v22_capability_public_v23' or m->>'schema_version'='v22_analysis_input_v13') then
   ruleset=m->>'customer_report_base_ruleset';
   manifest_version=case ruleset when 'v22_capability_public_v15' then 'v22_analysis_input_v5' when 'v22_capability_public_v16' then 'v22_analysis_input_v6' when 'v22_capability_public_v17' then 'v22_analysis_input_v7' when 'v22_capability_public_v18' then 'v22_analysis_input_v8' when 'v22_capability_public_v20' then 'v22_analysis_input_v10' end;
   if m->>'ruleset_version' is distinct from 'v22_capability_public_v23' or m->>'schema_version' is distinct from 'v22_analysis_input_v13'
     or manifest_version is null or m->>'mode' is distinct from 'acquisition'
     or (m ? 'identity_inheritance' and m#>>'{identity_inheritance,base_ruleset}' is distinct from ruleset)
     or (m ? 'execution_type' and (
       m->>'execution_type' is distinct from 'public_reassessment'
       or jsonb_typeof(m->'base_report_ref') is distinct from 'object'
       or m#>>'{base_report_ref,case_id}' is distinct from m->>'case_id'
       or m#>>'{base_report_ref,report_type}' is distinct from 'prospect'
       or m#>>'{base_report_ref,report_id}' is null
       or m#>>'{base_report_ref,report_id}' is not distinct from m->>'job_id'
       or coalesce(m#>>'{base_report_ref,payload_checksum}','') !~ '^sha256:[a-f0-9]{64}$'
       or nullif(m->>'evidence_as_of','') is null
       or (m->>'evidence_as_of')::timestamptz>(m->>'evaluated_at')::timestamptz))
     or (m ? 'base_report_ref' and not m ? 'execution_type')
   then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
   if exists(select 1 from jsonb_array_elements(m->'snapshots') as snapshot_ref(value)
          where snapshot_ref.value->>'source_kind'='public_gbp' and snapshot_ref.value->>'schema_version'='customer_public_gbp_snapshot_v3') then
     return public.v22_a3_manifest_shape((m-'customer_report_base_ruleset')
       || jsonb_build_object('schema_version','v22_analysis_input_v12','ruleset_version','v22_capability_public_v22'));
   end if;
   if m ? 'identity_inheritance' then
     -- The outer version validates review provenance. The inherited identity
     -- shape checks the proof using the v21 rules for acquisitions without reviews.
     perform public.v22_a3_manifest_shape((m-array['customer_report_base_ruleset','execution_type','base_report_ref'])
       || jsonb_build_object('schema_version','v22_analysis_input_v11','ruleset_version','v22_capability_public_v21'));
   end if;
   return (m-array['customer_report_base_ruleset','identity_inheritance'])
     || jsonb_build_object('schema_version',manifest_version,'ruleset_version',ruleset);
 end if;
 if m ? 'customer_report_base_ruleset' then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
 if coalesce(m->>'schema_version','') not in ('v22_analysis_input_v11','v22_analysis_input_v12') and coalesce(m->>'ruleset_version','') not in ('v22_capability_public_v21','v22_capability_public_v22') then
   if m ? 'identity_inheritance' then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
   return m;
 end if;
 proof=m->'identity_inheritance'; ruleset=proof->>'base_ruleset';
 manifest_version=case ruleset when 'v22_capability_public_v13' then 'v22_analysis_input_v3' when 'v22_capability_public_v14' then 'v22_analysis_input_v4' when 'v22_capability_public_v15' then 'v22_analysis_input_v5' when 'v22_capability_public_v16' then 'v22_analysis_input_v6' when 'v22_capability_public_v17' then 'v22_analysis_input_v7' when 'v22_capability_public_v18' then 'v22_analysis_input_v8' when 'v22_capability_public_v20' then 'v22_analysis_input_v10' end;
 if coalesce(m->>'schema_version','') not in ('v22_analysis_input_v11','v22_analysis_input_v12') or coalesce(m->>'ruleset_version','') not in ('v22_capability_public_v21','v22_capability_public_v22')
   or (m->>'schema_version'='v22_analysis_input_v12') is distinct from (m->>'ruleset_version'='v22_capability_public_v22')
   or (m->>'ruleset_version'='v22_capability_public_v22' and (
     coalesce(proof->>'branch','')<>'retained' or coalesce(ruleset,'') in ('','v22_capability_public_v13','v22_capability_public_v14')
     or not exists(select 1 from jsonb_array_elements(m->'snapshots') s
                   where s->>'source_kind'='public_gbp' and s->>'schema_version'='customer_public_gbp_snapshot_v3')))
   or m->>'mode' is distinct from 'acquisition' or manifest_version is null
   or (m ? 'execution_type' and (
       m->>'ruleset_version' is distinct from 'v22_capability_public_v22'
       or m->>'execution_type' is distinct from 'public_reassessment'
       or jsonb_typeof(m->'base_report_ref') is distinct from 'object'
       or m#>>'{base_report_ref,case_id}' is distinct from m->>'case_id'
       or m#>>'{base_report_ref,report_type}' is distinct from 'prospect'
       or m#>>'{base_report_ref,report_id}' is null
       or m#>>'{base_report_ref,report_id}' is not distinct from m->>'job_id'
       or coalesce(m#>>'{base_report_ref,payload_checksum}','') !~ '^sha256:[a-f0-9]{64}$'
       or nullif(m->>'evidence_as_of','') is null
       or (m->>'evidence_as_of')::timestamptz>(m->>'evaluated_at')::timestamptz))
   or (m->>'ruleset_version'='v22_capability_public_v22' and m ? 'base_report_ref' and not m ? 'execution_type')
   or jsonb_typeof(proof) is distinct from 'object'
   or not (proof ?& array['base_ruleset','source_identity_version_id','source_identity_checksum','source_revision','confirmed_at','branch','operating_model','visits'])
   or proof-array['base_ruleset','source_identity_version_id','source_identity_checksum','source_revision','confirmed_at','branch','operating_model','visits']<>'{}'::jsonb
   or coalesce(proof->>'source_identity_version_id','') !~ '^[a-f0-9-]{36}$'
   or coalesce(proof->>'source_identity_checksum','') !~ '^sha256:[a-f0-9]{64}$'
   or jsonb_typeof(proof->'source_revision')<>'number' or coalesce(proof->>'source_revision','') !~ '^[1-9][0-9]*$'
   or coalesce(proof->>'confirmed_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$'
   or (proof->>'confirmed_at')::timestamptz>(m->>'evaluated_at')::timestamptz
   or coalesce(proof->>'branch','') not in ('retained','needs_confirmation')
   or coalesce(proof->>'operating_model','') not in ('retained','needs_confirmation')
   or coalesce(proof->>'visits','') not in ('retained','needs_confirmation','not_previously_confirmed')
   or (proof->>'branch'='needs_confirmation' and (proof->>'operating_model'='retained' or proof->>'visits'='retained'))
 then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
 return (m-'identity_inheritance') || jsonb_build_object('schema_version',manifest_version,'ruleset_version',ruleset);
end $function$;

CREATE OR REPLACE FUNCTION public.v22_a3_report_shape(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare shape jsonb; version text;
begin
 shape=public.v22_a3_manifest_shape(p->'input_manifest');
 if (coalesce(p->>'schema_version'='2.2.16',false) is distinct from
    (coalesce(p#>>'{input_manifest,ruleset_version}','')='v22_capability_public_v21'))
    or (coalesce(p->>'schema_version'='2.2.17',false) is distinct from
    (coalesce(p#>>'{input_manifest,ruleset_version}','')='v22_capability_public_v22'))
    or (coalesce(p->>'schema_version'='2.2.18',false) is distinct from
    (coalesce(p#>>'{input_manifest,ruleset_version}','')='v22_capability_public_v23')) then
   raise exception 'CAPABILITY_REPORT_INVALID';
 end if;
 if coalesce(p->>'schema_version','') not in ('2.2.16','2.2.17','2.2.18') then return p; end if;
 version=case shape->>'ruleset_version' when 'v22_capability_public_v13' then '2.2.8' when 'v22_capability_public_v14' then '2.2.9' when 'v22_capability_public_v15' then '2.2.10' when 'v22_capability_public_v16' then '2.2.11' when 'v22_capability_public_v17' then '2.2.12' when 'v22_capability_public_v18' then '2.2.13' when 'v22_capability_public_v20' then '2.2.15' end;
 return p || jsonb_build_object('schema_version',version,'input_manifest',shape);
end $function$;

CREATE OR REPLACE FUNCTION public.freeze_v22_analysis_manifest(p_user_id uuid, p_case_id uuid, p_job_id uuid, p_manifest jsonb, p_canonical_content text, p_previous_canonical text DEFAULT NULL::text)
 RETURNS analysis_input_manifests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  saved public.analysis_input_manifests;
  job public.analysis_jobs;
  charge public.workflow_charges;
  business public.case_business_scope_versions;
  source jsonb; snapshot public.data_snapshots; binding public.case_source_bindings;
  evaluation timestamptz; kind text; kinds text[]; required text[]; expected_schema text;
  a3_shape jsonb;
  previous_payload jsonb; previous_legacy uuid; previous_capability uuid;
begin
  perform 1 from public.client_cases where id=p_case_id and user_id=p_user_id and status='active' for update;
  if not found then raise exception 'CAPABILITY_CASE_NOT_FOUND'; end if;
  select * into job from public.analysis_jobs where id=p_job_id and case_id=p_case_id for update;
  if not found then raise exception 'CAPABILITY_JOB_NOT_FOUND'; end if;
  select * into charge from public.workflow_charges where analysis_job_id=p_job_id
    and case_id=p_case_id and user_id=p_user_id for update;
  if not found then raise exception 'CAPABILITY_CHARGE_NOT_FOUND'; end if;
  select * into saved from public.analysis_input_manifests where job_id=p_job_id;
  if found then
    if saved.payload is distinct from p_manifest then raise exception 'CAPABILITY_INPUT_CONFLICT' using errcode='40001'; end if;
    return saved;
  end if;
  if job.status not in ('queued','running') or charge.state <> 'reserved'
    or not exists (select 1 from public.credit_ledger l where l.workflow_charge_id=charge.id and l.user_id=p_user_id
      and l.case_id=p_case_id and l.delta=-1 and l.kind=charge.workflow_kind||'_debit') then
    raise exception 'CAPABILITY_WORKFLOW_NOT_RESERVED';
  end if;
  perform public.check_v22_acquisition_version(p_manifest);
  a3_shape=public.v22_a3_manifest_shape(p_manifest);
  if jsonb_typeof(p_manifest) is distinct from 'object' or octet_length(p_manifest::text)>100000
    or coalesce(a3_shape->>'schema_version','') not in ('v22_analysis_input_v1','v22_analysis_input_v2','v22_analysis_input_v3','v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10')
    or p_manifest->>'user_id' is distinct from p_user_id::text or p_manifest->>'case_id' is distinct from p_case_id::text
    or p_manifest->>'job_id' is distinct from p_job_id::text
    or (p_manifest-'input_checksum') is distinct from p_canonical_content::jsonb
    or p_manifest->>'input_checksum' is distinct from 'sha256:'||encode(sha256(convert_to(p_canonical_content,'UTF8')),'hex') then
    raise exception 'CAPABILITY_MANIFEST_INVALID';
  end if;
  if (a3_shape->>'schema_version' in ('v22_analysis_input_v3','v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10')) is distinct from (a3_shape->>'ruleset_version' in ('v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20')) then raise exception 'CAPABILITY_IDENTITY_VERSION_INVALID'; end if;
  if a3_shape->>'schema_version' in ('v22_analysis_input_v3','v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10') then
    if p_manifest->>'mode' is distinct from 'acquisition'
      or coalesce(p_manifest->>'identity_version_id','') !~ '^[a-f0-9-]{36}$'
      or coalesce(p_manifest->>'identity_checksum','') !~ '^sha256:[a-f0-9]{64}$'
      or p_manifest->>'evidence_as_of' is distinct from p_manifest->>'evaluated_at'
      or jsonb_typeof(p_manifest->'target_market') is distinct from 'object'
      or p_manifest#>>'{target_market,display_name}' is distinct from p_manifest#>>'{business,target_market}'
      or p_manifest->'target_market' is distinct from (select target_market from public.client_cases where id=p_case_id)
    then raise exception 'CAPABILITY_IDENTITY_BINDING_INVALID'; end if;
  elsif p_manifest ?| array['identity_version_id','identity_checksum','target_market','evidence_as_of'] then
    raise exception 'CAPABILITY_IDENTITY_VERSION_INVALID';
  end if;
  if (a3_shape->>'schema_version'='v22_analysis_input_v10') is distinct from (a3_shape->>'ruleset_version'='v22_capability_public_v20') then raise exception 'CAPABILITY_ACTION_ADVICE_VERSION_INVALID'; end if;
  if (a3_shape->>'schema_version'='v22_analysis_input_v8') is distinct from (a3_shape->>'ruleset_version'='v22_capability_public_v18') then raise exception 'CAPABILITY_LOCAL_ENTITY_VERSION_INVALID'; end if;
  if (a3_shape->>'schema_version'='v22_analysis_input_v7') is distinct from (a3_shape->>'ruleset_version'='v22_capability_public_v17') then raise exception 'CAPABILITY_REASONS_VERSION_INVALID'; end if;
  if (a3_shape->>'schema_version'='v22_analysis_input_v6') is distinct from (a3_shape->>'ruleset_version'='v22_capability_public_v16') then raise exception 'CAPABILITY_LANDING_VERSION_INVALID'; end if;
  if (a3_shape->>'schema_version'='v22_analysis_input_v5') is distinct from (a3_shape->>'ruleset_version'='v22_capability_public_v15') then raise exception 'CAPABILITY_GBP_VERSION_INVALID'; end if;
  if (a3_shape->>'schema_version' in ('v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10')) is distinct from (a3_shape->>'ruleset_version' in ('v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20')) then raise exception 'CAPABILITY_KEYWORDS_VERSION_INVALID'; end if;
  if a3_shape->>'schema_version' in ('v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10') then
    if jsonb_typeof(p_manifest->'keyword_queries') is distinct from 'array' or jsonb_array_length(p_manifest->'keyword_queries') not between 3 and 5
      or exists(select 1 from jsonb_array_elements(p_manifest->'keyword_queries') q where jsonb_typeof(q)<>'string' or length(btrim(q#>>'{}')) not between 1 and 300)
      or (select count(distinct lower(q#>>'{}')) from jsonb_array_elements(p_manifest->'keyword_queries') q)<>jsonb_array_length(p_manifest->'keyword_queries') then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if;
  elsif p_manifest ? 'keyword_queries' then raise exception 'CAPABILITY_KEYWORDS_VERSION_INVALID'; end if;
  kind=p_manifest->>'mode';
  if a3_shape->>'schema_version'='v22_analysis_input_v2' and
    (kind is distinct from 'acquisition' or coalesce(a3_shape->>'ruleset_version','') not in ('v22_capability_public_v7','v22_capability_public_v8','v22_capability_public_v9','v22_capability_public_v10','v22_capability_public_v11','v22_capability_public_v12','v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20'))
    or a3_shape->>'schema_version'='v22_analysis_input_v1' and a3_shape->>'ruleset_version'='v22_capability_public_v7'
    then raise exception 'CAPABILITY_RENDER_VERSION_INVALID'; end if;
  if kind not in ('acquisition','after_acquisition','first_service') then
    -- Review needs implementation ownership/qualification added in P5.
    raise exception 'CAPABILITY_MODE_NOT_ENABLED';
  end if;
  if charge.workflow_kind is distinct from (case when kind='acquisition' then 'prospect' else 'verified' end)
    or job.job_type is distinct from (case when kind='acquisition' then 'prospect_report' else 'verified_report' end) then
    raise exception 'CAPABILITY_WORKFLOW_MISMATCH';
  end if;
  evaluation=(p_manifest->>'evaluated_at')::timestamptz;
  if evaluation is null or evaluation>now() or evaluation<now()-interval '5 minutes' then raise exception 'CAPABILITY_EVALUATION_STALE'; end if;
  select * into business from public.case_business_scope_versions where id=(p_manifest#>>'{business,id}')::uuid
    and user_id=p_user_id and case_id=p_case_id;
  if not found or business.scope is distinct from p_manifest->'business' then raise exception 'CAPABILITY_BUSINESS_MISMATCH'; end if;
  if (business.scope->>'confirmed_at')::timestamptz > evaluation then raise exception 'CAPABILITY_BUSINESS_MISMATCH'; end if;
  if kind in ('acquisition','first_service') and ((p_manifest->'previous_report') is distinct from 'null'::jsonb or p_previous_canonical is not null) then
    raise exception 'CAPABILITY_INITIAL_HISTORY_FORBIDDEN';
  end if;
  if (p_manifest->'implementation') is distinct from 'null'::jsonb then raise exception 'CAPABILITY_IMPLEMENTATION_UNSUPPORTED'; end if;
  if kind='after_acquisition' then
    select report_v2_2,id into previous_payload,previous_legacy from public.reports
      where id=(p_manifest#>>'{previous_report,report_id}')::uuid and user_id=p_user_id and case_id=p_case_id
        and report_type='prospect' and status='paid_full' and version_number=(p_manifest#>>'{previous_report,version}')::integer;
    if not found then
      select payload,id into previous_payload,previous_capability from public.capability_report_versions
        where id=(p_manifest#>>'{previous_report,report_id}')::uuid and user_id=p_user_id and case_id=p_case_id
          and payload->>'report_type'='prospect' and (payload->>'version')::integer=(p_manifest#>>'{previous_report,version}')::integer;
    end if;
    if previous_payload is null or p_previous_canonical is null or previous_payload is distinct from p_previous_canonical::jsonb
      or p_manifest#>>'{previous_report,case_id}' is distinct from p_case_id::text
      or p_manifest#>>'{previous_report,report_type}' is distinct from 'prospect'
      or p_manifest#>>'{previous_report,payload_checksum}' is distinct from 'sha256:'||encode(sha256(convert_to(p_previous_canonical,'UTF8')),'hex') then
      raise exception 'CAPABILITY_HISTORY_INVALID';
    end if;
  end if;
  if jsonb_typeof(p_manifest->'snapshots') is distinct from 'array' then raise exception 'CAPABILITY_SOURCES_INVALID'; end if;
  select array_agg(value->>'source_kind' order by ordinal) into kinds from jsonb_array_elements(p_manifest->'snapshots') with ordinality t(value,ordinal);
  required=case when kind='acquisition' then array['site','serp','competitor','public_gbp'] else array['site','serp','competitor','public_gbp','gsc','ga4'] end;
  if a3_shape->>'schema_version'='v22_analysis_input_v2' or (a3_shape->>'schema_version' in ('v22_analysis_input_v3','v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10') and 'rendered'=any(kinds)) then required=required||array['rendered']; end if;
  if kinds is distinct from required and (kind='acquisition' or kinds is distinct from required||array['official_gbp']) then raise exception 'CAPABILITY_SOURCES_INVALID'; end if;
  for source in select value from jsonb_array_elements(p_manifest->'snapshots') loop
    select * into snapshot from public.data_snapshots where id=(source->>'snapshot_id')::uuid and case_id=p_case_id;
    expected_schema=case source->>'source_kind'
      when 'rendered' then 'site_rendered_snapshot_v1' when 'site' then case
        when a3_shape->>'ruleset_version' in ('v22_capability_public_v11','v22_capability_public_v12','v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20') and source->>'schema_version'='site_inventory_snapshot_v3' then 'site_inventory_snapshot_v3'
        when a3_shape->>'ruleset_version' in ('v22_capability_public_v9','v22_capability_public_v10','v22_capability_public_v11','v22_capability_public_v12','v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20')
          and source->>'schema_version'='site_inventory_snapshot_v2'
        then 'site_inventory_snapshot_v2' else 'site_inventory_snapshot_v1' end when 'serp' then 'serp_market_snapshot_v1'
      when 'competitor' then 'competitor_collection_snapshot_v1' when 'public_gbp' then case
        when (p_manifest->>'ruleset_version'='v22_capability_public_v22' or
      (p_manifest->>'ruleset_version'='v22_capability_public_v23' and exists(select 1 from jsonb_array_elements(p_manifest->'snapshots') as snapshot_ref(value)
          where snapshot_ref.value->>'source_kind'='public_gbp' and snapshot_ref.value->>'schema_version'='customer_public_gbp_snapshot_v3')))
        then 'customer_public_gbp_snapshot_v3'
        when source->>'schema_version'='customer_public_gbp_snapshot_v2'
        then 'customer_public_gbp_snapshot_v2' else 'customer_public_gbp_snapshot_v1' end
      when 'gsc' then 'gsc_sync_v1' when 'ga4' then 'ga4_sync_v1' when 'official_gbp' then 'gbp_sync_v1' end;
    if snapshot.id is null or snapshot.payload_checksum is distinct from source->>'payload_checksum'
      or snapshot.schema_version is distinct from expected_schema or source->>'schema_version' is distinct from expected_schema
      or snapshot.source_type is distinct from (case when source->>'source_kind' in ('public_gbp','official_gbp') then 'gbp' when source->>'source_kind'='rendered' then 'site' else source->>'source_kind' end)
      or source->>'case_id' is distinct from p_case_id::text or snapshot.health_status <> 'healthy'
      or source->>'health' is distinct from 'healthy' or source->>'identity_match' is distinct from 'matched'
      or snapshot.fetched_at is distinct from (source->>'fetched_at')::timestamptz
      or snapshot.expires_at is null or snapshot.expires_at is distinct from (source->>'expires_at')::timestamptz
      or snapshot.fetched_at>evaluation or snapshot.expires_at<=now()
      or snapshot.binding_id is distinct from (source->>'binding_id')::uuid then
      raise exception 'CAPABILITY_SNAPSHOT_INVALID';
    end if;
    if source->>'source_kind'='rendered' and (
      snapshot.normalized_payload->>'source_kind' is distinct from 'rendered'
      or snapshot.normalized_payload->>'root_url' is distinct from p_manifest#>>'{business,site_url}'
      or snapshot.normalized_payload->>'static_payload_checksum' is distinct from
        (select value->>'payload_checksum' from jsonb_array_elements(p_manifest->'snapshots') where value->>'source_kind'='site'))
      then raise exception 'CAPABILITY_RENDER_BINDING_INVALID'; end if;
    if source->>'source_kind'='public_gbp' and (
      snapshot.normalized_payload->>'identity_match_status' is distinct from 'matched'
      or snapshot.normalized_payload->>'health_status' is distinct from 'healthy') then raise exception 'CAPABILITY_GBP_INVALID'; end if;
    if source->>'source_kind' in ('gsc','ga4','official_gbp') then
      select * into binding from public.case_source_bindings where id=snapshot.binding_id and case_id=p_case_id;
      if binding.id is null or not binding.is_active or binding.identity_match_status<>'matched' or binding.health_status<>'healthy'
        or binding.source_type is distinct from snapshot.source_type
        or not exists (select 1 from public.google_connections where id=binding.connection_id and user_id=p_user_id and status='active') then
        raise exception 'CAPABILITY_AUTHORIZATION_INVALID';
      end if;
    elsif snapshot.binding_id is not null then raise exception 'CAPABILITY_PUBLIC_BINDING_INVALID'; end if;
  end loop;
  insert into public.analysis_input_manifests(id,user_id,case_id,job_id,business_version_id,mode,input_checksum,payload,previous_legacy_report_id,previous_capability_report_id)
    values ((p_manifest->>'id')::uuid,p_user_id,p_case_id,p_job_id,business.id,kind,p_manifest->>'input_checksum',p_manifest,previous_legacy,previous_capability) returning * into saved;
  insert into public.analysis_manifest_snapshots(manifest_id,snapshot_id,source_kind)
    select saved.id,(value->>'snapshot_id')::uuid,value->>'source_kind' from jsonb_array_elements(p_manifest->'snapshots');
  return saved;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prepare_v22_capability_analysis_input_core(p_user_id uuid, p_case_id uuid, p_job_id uuid, p_manifest jsonb, p_manifest_canonical text, p_recipe jsonb, p_generation_canonical text, p_public_source_canonicals jsonb, p_previous_canonical text, p_run_generation integer)
 RETURNS TABLE(manifest_id uuid, input_checksum text, generation_input_checksum text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a3_shape jsonb; job public.analysis_jobs; saved public.analysis_input_manifests; previous public.capability_generation_recipes;
  full_input jsonb; pub jsonb; src jsonb; ref jsonb; kind text; canonical text; snapshot public.data_snapshots; seen text[]='{}';
begin
  perform public.check_v22_acquisition_version(p_manifest);
  a3_shape=public.v22_a3_manifest_shape(p_manifest);
  perform 1 from public.client_cases where id=p_case_id and user_id=p_user_id and status='active' for no key update;
  if not found then raise exception 'CAPABILITY_CASE_NOT_FOUND'; end if;
  select * into job from public.analysis_jobs where id=p_job_id and case_id=p_case_id for update;
  if job.id is null or p_run_generation is null or job.run_generation is distinct from p_run_generation
    or job.status not in ('queued','running') then raise exception 'CAPABILITY_GENERATION_NOT_ACTIVE'; end if;
  if p_manifest->>'job_id' is distinct from p_job_id::text or p_manifest->>'case_id' is distinct from p_case_id::text
    or p_manifest->>'user_id' is distinct from p_user_id::text or octet_length(p_generation_canonical)>20000000
    or p_generation_canonical is null or p_manifest->>'generation_input_checksum' is distinct from
      'sha256:'||encode(sha256(convert_to(p_generation_canonical,'UTF8')),'hex')
    or jsonb_typeof(p_public_source_canonicals) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_public_source_canonicals))<>(case when a3_shape->>'schema_version'='v22_analysis_input_v2' or (((a3_shape ? 'identity_inheritance' and a3_shape->>'ruleset_version'='v22_capability_public_v21')
        or p_manifest->>'ruleset_version' in ('v22_capability_public_v22','v22_capability_public_v23')) and exists(select 1 from jsonb_array_elements(p_manifest->'snapshots') s where s->>'source_kind'='rendered')) then 5 else 4 end) then raise exception 'CAPABILITY_GENERATION_INPUT_INVALID'; end if;
  full_input=p_generation_canonical::jsonb;
  pub=case when p_manifest->>'mode'='acquisition' then full_input else full_input->'public_input' end;
  if a3_shape->>'schema_version' in ('v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10') and exists(
    select 1 from public.capability_acquisition_preparations p where p.job_id=(p_manifest->>'job_id')::uuid and p.request ? 'target_keywords'
      and p.request#>'{target_keywords,queries}' is distinct from p_manifest->'keyword_queries') then raise exception 'TARGET_KEYWORDS_DISCOVERY_CONFLICT'; end if;
  if a3_shape->>'schema_version' in ('v22_analysis_input_v4','v22_analysis_input_v5','v22_analysis_input_v6','v22_analysis_input_v7','v22_analysis_input_v8','v22_analysis_input_v10') and (p_manifest->'keyword_queries' is distinct from pub#>'{evidence_input,context,queries}'
    or pub#>>'{business_identity,schema_version}' is distinct from 'business_identity_v2') then raise exception 'CAPABILITY_KEYWORDS_BINDING_INVALID'; end if;
  if jsonb_typeof(pub#>'{evidence_input,sources}') is distinct from 'array' or jsonb_array_length(pub#>'{evidence_input,sources}')<>(case when a3_shape->>'schema_version'='v22_analysis_input_v2' or (((a3_shape ? 'identity_inheritance' and a3_shape->>'ruleset_version'='v22_capability_public_v21')
        or p_manifest->>'ruleset_version' in ('v22_capability_public_v22','v22_capability_public_v23')) and exists(select 1 from jsonb_array_elements(p_manifest->'snapshots') s where s->>'source_kind'='rendered')) then 5 else 4 end) then
    raise exception 'CAPABILITY_GENERATION_INPUT_INVALID'; end if;
  for src in select value from jsonb_array_elements(pub#>'{evidence_input,sources}') loop
    kind=src->>'kind'; canonical=p_public_source_canonicals->>kind;
    if kind is null or kind not in ('site','serp','competitor','public_gbp','rendered') or kind=any(seen) or canonical is null
      or src->'payload' is distinct from canonical::jsonb then raise exception 'CAPABILITY_SOURCE_INVALID'; end if;
    seen=array_append(seen,kind);
    select value into ref from jsonb_array_elements(p_manifest->'snapshots') where value->>'source_kind'=kind;
    if ref is null or ref->>'payload_checksum' is distinct from 'sha256:'||encode(sha256(convert_to(canonical,'UTF8')),'hex')
      or src#>>'{payload,schema_version}' is distinct from ref->>'schema_version'
      or (src#>>'{payload,completed_at}')::timestamptz is distinct from (ref->>'fetched_at')::timestamptz then
      raise exception 'CAPABILITY_SOURCE_INVALID'; end if;
    if kind='public_gbp' and (p_manifest->>'ruleset_version'='v22_capability_public_v22' or
      (p_manifest->>'ruleset_version'='v22_capability_public_v23' and exists(select 1 from jsonb_array_elements(p_manifest->'snapshots') as snapshot_ref(value)
          where snapshot_ref.value->>'source_kind'='public_gbp' and snapshot_ref.value->>'schema_version'='customer_public_gbp_snapshot_v3'))) then
      perform public.validate_v22_customer_review_sample(src->'payload',p_manifest,pub#>>'{business_identity,selected_branch_ref}');
    end if;
    insert into public.data_snapshots(id,case_id,source_type,schema_version,fetched_at,expires_at,
      sync_trigger,health_status,health_reasons,normalized_payload,payload_checksum,provider_request_context)
    values((ref->>'snapshot_id')::uuid,p_case_id,case when kind='public_gbp' then 'gbp' when kind='rendered' then 'site' else kind end,ref->>'schema_version',
      (ref->>'fetched_at')::timestamptz,(ref->>'expires_at')::timestamptz,'report_generation','healthy',
      coalesce(src#>'{payload,limitations}','[]'::jsonb),src->'payload',ref->>'payload_checksum',
      case when kind='public_gbp' then jsonb_build_object('job_id',p_job_id,
        'customer_public_gbp_reference',pub#>'{evidence_input,context,customer_public_gbp}',
        'subject_reference_checksum',src#>>'{payload,subject_reference_checksum}') else jsonb_build_object('job_id',p_job_id) end)
    on conflict(id) do nothing;
    select * into snapshot from public.data_snapshots where id=(ref->>'snapshot_id')::uuid;
    if snapshot.case_id is distinct from p_case_id or snapshot.payload_checksum is distinct from ref->>'payload_checksum'
      or snapshot.normalized_payload is distinct from src->'payload' then raise exception 'CAPABILITY_SOURCE_CONFLICT'; end if;
  end loop;
  select * into saved from public.freeze_v22_analysis_manifest(p_user_id,p_case_id,p_job_id,p_manifest,p_manifest_canonical,p_previous_canonical);
  if public.hydrate_v22_capability_generation_input(saved.payload,p_recipe) is distinct from full_input then
    raise exception 'CAPABILITY_RECIPE_INPUT_MISMATCH'; end if;
  insert into public.capability_generation_recipes(manifest_id,user_id,case_id,generation_input_checksum,recipe)
    values(saved.id,p_user_id,p_case_id,p_manifest->>'generation_input_checksum',p_recipe) on conflict on constraint capability_generation_recipes_pkey do nothing;
  select * into previous from public.capability_generation_recipes where capability_generation_recipes.manifest_id=saved.id;
  if previous.user_id is distinct from p_user_id or previous.case_id is distinct from p_case_id
    or previous.generation_input_checksum is distinct from p_manifest->>'generation_input_checksum'
    or previous.recipe is distinct from p_recipe then raise exception 'CAPABILITY_RECIPE_CONFLICT' using errcode='40001'; end if;
  return query select saved.id,saved.input_checksum,previous.generation_input_checksum;
end;
$function$;

CREATE OR REPLACE FUNCTION public.store_v22_capability_report(p_user_id uuid, p_case_id uuid, p_job_id uuid, p_payload jsonb, p_canonical_content text, p_run_generation integer DEFAULT 1)
 RETURNS capability_report_versions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare manifest public.analysis_input_manifests; saved public.capability_report_versions; checksum text;
begin
  perform 1 from public.client_cases where id=p_case_id and user_id=p_user_id for update;
  if not found then raise exception 'CAPABILITY_CASE_NOT_FOUND'; end if;
  select * into manifest from public.analysis_input_manifests where job_id=p_job_id and user_id=p_user_id and case_id=p_case_id;
  if not found then raise exception 'CAPABILITY_MANIFEST_NOT_FOUND'; end if;
  checksum='sha256:'||encode(sha256(convert_to(p_canonical_content,'UTF8')),'hex');
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_canonical_content)>2000000
    or p_payload is distinct from p_canonical_content::jsonb or p_payload->>'schema_version' is distinct from (case when manifest.payload->>'ruleset_version'='v22_capability_public_v23' then '2.2.18' when manifest.payload->>'ruleset_version'='v22_capability_public_v22' then '2.2.17' when manifest.payload->>'ruleset_version'='v22_capability_public_v21' then '2.2.16' when manifest.payload->>'ruleset_version'='v22_capability_public_v20' then '2.2.15' when manifest.payload->>'ruleset_version'='v22_capability_public_v18' then '2.2.13' when manifest.payload->>'ruleset_version'='v22_capability_public_v17' then '2.2.12' when manifest.payload->>'ruleset_version'='v22_capability_public_v16' then '2.2.11' when manifest.payload->>'ruleset_version'='v22_capability_public_v15' then '2.2.10' when manifest.payload->>'ruleset_version'='v22_capability_public_v14' then '2.2.9' when manifest.payload->>'ruleset_version'='v22_capability_public_v13' then '2.2.8'
    when manifest.payload->>'ruleset_version'='v22_capability_public_v12' then '2.2.7'
    when manifest.payload->>'ruleset_version'='v22_capability_public_v11' then '2.2.6'
    when manifest.payload->>'ruleset_version' in ('v22_capability_public_v8','v22_capability_public_v9','v22_capability_public_v10','v22_capability_service_v5') then '2.2.5'
    when manifest.payload->>'schema_version'='v22_analysis_input_v2' then '2.2.4' else '2.2.2' end)
    or p_payload->>'id' is distinct from p_job_id::text or p_payload->'input_manifest' is distinct from manifest.payload
    or p_payload->>'report_type' is distinct from (case when manifest.mode='acquisition' then 'prospect' else 'verified_execution' end)
    or p_payload->>'settlement_policy' is distinct from 'one_credit_per_completed_analysis'
    or coalesce(p_payload->>'action_state','') not in ('actions_supported','insufficient_basis')
    or jsonb_typeof(p_payload->'actions') is distinct from 'array' or jsonb_array_length(p_payload->'actions')>3
    or ((jsonb_array_length(p_payload->'actions')>0) is distinct from (p_payload->>'action_state'='actions_supported')) then
    raise exception 'CAPABILITY_REPORT_INVALID';
  end if;
  if p_payload->>'schema_version' in ('2.2.5','2.2.6','2.2.7','2.2.8','2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15','2.2.16','2.2.17','2.2.18') and (
    jsonb_typeof(p_payload->'findings') is distinct from 'array'
    or jsonb_array_length(p_payload->'findings') not between 1 and 50
    or exists (select 1 from jsonb_array_elements(p_payload->'findings') f where
      coalesce(f->>'kind','') not in ('fact','inference','recommendation')
      or coalesce(f->>'status','') not in ('confirmed','not_detected','not_checked','not_assessed')
      or f->>'kind'<>'fact' and f->>'status'<>'not_assessed'
      or jsonb_typeof(f->'coverage') is distinct from 'array'
      or jsonb_array_length(f->'coverage') not between 1 and 8
      or exists (select 1 from jsonb_array_elements(f->'coverage') c where
        coalesce(c->>'source','') not in ('site','gbp','serp','competitor','citation','gsc','ga4','rendered')
        or jsonb_typeof(c->'checked') is distinct from 'boolean')
      or (select count(*) from jsonb_array_elements(f->'coverage'))<>(select count(distinct c->>'source') from jsonb_array_elements(f->'coverage') c))
    ) then raise exception 'CAPABILITY_FINDING_LABELS_INVALID'; end if;
  if manifest.payload->>'ruleset_version' in ('v22_capability_public_v8','v22_capability_public_v9','v22_capability_public_v10','v22_capability_public_v11','v22_capability_public_v12','v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20','v22_capability_public_v21','v22_capability_public_v22') then
    if jsonb_typeof(p_payload->'contact_checks') is distinct from 'array'
      or jsonb_array_length(p_payload->'contact_checks') > (case when manifest.payload->>'ruleset_version' in ('v22_capability_public_v11','v22_capability_public_v12','v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20','v22_capability_public_v21','v22_capability_public_v22') then 5 else 4 end)
      or exists (select 1 from jsonb_array_elements(p_payload->'contact_checks') c where
        (coalesce(c->>'field','') not in ('phone','address','business_name','service_area')
          and not (manifest.payload->>'ruleset_version' in ('v22_capability_public_v11','v22_capability_public_v12','v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20','v22_capability_public_v21','v22_capability_public_v22') and c->>'field'='opening_hours'))
        or coalesce(c->>'status','') not in ('confirmed','not_detected','not_checked','not_assessed')
        or coalesce(c->>'result','') not in ('match','partial_match','mismatch','none')
        or coalesce(c->>'basis','') not in ('structured','text_pattern','rendered')
        or jsonb_typeof(c->'compared_components') is distinct from 'array'
        or jsonb_typeof(c->'omitted_components') is distinct from 'array'
        or jsonb_typeof(c->'evidence_ids') is distinct from 'array'
        or exists(select 1 from jsonb_array_elements_text(c->'evidence_ids') id
          where not exists(select 1 from jsonb_array_elements(p_payload->'evidence') e where e->>'id'=id)))
      or (select count(*) from jsonb_array_elements(p_payload->'contact_checks')) <>
         (select count(distinct c->>'field') from jsonb_array_elements(p_payload->'contact_checks') c)
    then raise exception 'CAPABILITY_CONTACT_CHECKS_INVALID'; end if;
  elsif manifest.payload->>'ruleset_version'='v22_capability_public_v23' then
    if jsonb_typeof(p_payload->'contact_checks') is distinct from 'array'
      or jsonb_array_length(p_payload->'contact_checks') > 5
      or exists (select 1 from jsonb_array_elements(p_payload->'contact_checks') c where
        (coalesce(c->>'field','') not in ('phone','address','business_name','service_area','opening_hours'))
        or coalesce(c->>'status','') not in ('confirmed','not_detected','not_checked','not_assessed')
        or coalesce(c->>'result','') not in ('match','partial_match','mismatch','none')
        or coalesce(c->>'basis','') not in ('structured','text_pattern','rendered')
        or jsonb_typeof(c->'compared_components') is distinct from 'array'
        or jsonb_typeof(c->'omitted_components') is distinct from 'array'
        or jsonb_typeof(c->'evidence_ids') is distinct from 'array'
        or exists(select 1 from jsonb_array_elements_text(c->'evidence_ids') id
          where not exists(select 1 from jsonb_array_elements(p_payload->'evidence') e where e->>'id'=id)))
      or (select count(*) from jsonb_array_elements(p_payload->'contact_checks')) <>
         (select count(distinct c->>'field') from jsonb_array_elements(p_payload->'contact_checks') c)
    then raise exception 'CAPABILITY_CONTACT_CHECKS_INVALID'; end if;
  elsif p_payload ? 'contact_checks' then raise exception 'CAPABILITY_CONTACT_CHECKS_INVALID'; end if;
  select * into saved from public.capability_report_versions where id=p_job_id;
  if found then
    if saved.payload is distinct from p_payload then raise exception 'CAPABILITY_REPORT_CONFLICT' using errcode='40001'; end if;
    return saved;
  end if;
  perform 1 from public.analysis_jobs where id=p_job_id and case_id=p_case_id for update;
  if not exists (select 1 from public.analysis_jobs j join public.workflow_charges c on c.analysis_job_id=j.id
    where j.id=p_job_id and j.case_id=p_case_id and j.status in ('queued','running') and j.run_generation=p_run_generation
      and c.user_id=p_user_id and c.case_id=p_case_id and c.state='reserved') then raise exception 'CAPABILITY_GENERATION_NOT_ACTIVE'; end if;
  if p_payload->>'schema_version'='2.2.18' and (
  jsonb_typeof(p_payload->'contact_checks') is distinct from 'array'
  or exists (select 1 from jsonb_array_elements(p_payload->'contact_checks') check_row
    where (check_row ? 'not_checked_reason') is distinct from (check_row->>'status'='not_checked')
    or (check_row ? 'not_checked_reason' and coalesce(check_row->>'not_checked_reason','') not in ('source_missing','source_ineligible','identity_unresolved','site_content_not_checked','comparison_time_gap','comparator_unsupported','operating_model_unresolved','operating_location_unresolved','public_profile_field_not_readable','field_not_observed','hours_not_comparable','conflicting_hours_sources')))
 ) then raise exception 'CAPABILITY_CONTACT_CHECKS_INVALID'; end if;
  perform public.validate_v22_keyword_visibility(p_payload);
  perform public.validate_v22_gbp_comparison(p_payload);
  perform public.validate_v22_landing_comparison(p_payload);
  perform public.validate_v22_possible_reasons(p_payload);
  perform public.validate_v22_local_entity_coverage(p_payload);
  perform public.validate_v22_action_advice(p_payload);
  perform public.validate_v22_candidate_pool(p_payload);
  insert into public.capability_report_versions(id,manifest_id,user_id,case_id,schema_version,payload_checksum,payload)
    values(p_job_id,manifest.id,p_user_id,p_case_id,p_payload->>'schema_version',checksum,p_payload) returning * into saved;
  return saved;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_v22_keyword_visibility(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v23 boolean=coalesce(p->>'schema_version'='2.2.18',false); v jsonb=p->'keyword_visibility'; m jsonb; source public.data_snapshots;
 ref jsonb; row jsonb; item jsonb; record jsonb; run jsonb; a jsonb; channel text; field text; rid text; ep text;
 idx integer=0; k integer; h integer; grade text; ids integer; domain text;
begin
  p=public.v22_a3_report_shape(p);
  m := p->'input_manifest';
 if coalesce(p->>'schema_version','') not in ('2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15') then
  if p ? 'keyword_visibility' then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if; return;
 end if;
 if m->>'ruleset_version' is distinct from (case when p->>'schema_version'='2.2.15' then 'v22_capability_public_v20' when p->>'schema_version'='2.2.13' then 'v22_capability_public_v18' when p->>'schema_version'='2.2.12' then 'v22_capability_public_v17' when p->>'schema_version'='2.2.11' then 'v22_capability_public_v16' when p->>'schema_version'='2.2.10' then 'v22_capability_public_v15' else 'v22_capability_public_v14' end) or m->>'schema_version' is distinct from (case when p->>'schema_version'='2.2.15' then 'v22_analysis_input_v10' when p->>'schema_version'='2.2.13' then 'v22_analysis_input_v8' when p->>'schema_version'='2.2.12' then 'v22_analysis_input_v7' when p->>'schema_version'='2.2.11' then 'v22_analysis_input_v6' when p->>'schema_version'='2.2.10' then 'v22_analysis_input_v5' else 'v22_analysis_input_v4' end)
  or jsonb_typeof(v) is distinct from 'object' or v->>'schema_version' is distinct from 'keyword_visibility_v1'
  or v->>'window' is distinct from 'first_page' or jsonb_typeof(v->'rows') is distinct from 'array'
  or jsonb_array_length(v->'rows') not between 3 and 5
  or v-array['schema_version','window','rows','local_pack','organic','sample']<>'{}'::jsonb
 then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if;
 select value into ref from jsonb_array_elements(m->'snapshots') where value->>'source_kind'='serp';
 select * into source from public.data_snapshots where id=(ref->>'snapshot_id')::uuid and case_id=(m->>'case_id')::uuid;
 if source.id is null or v#>>'{sample,snapshot_id}' is distinct from source.id::text
  or v#>>'{sample,payload_checksum}' is distinct from source.payload_checksum
  or (select jsonb_agg(r->'query' order by n) from jsonb_array_elements(v->'rows') with ordinality t(r,n)) is distinct from m->'keyword_queries'
  or source.normalized_payload->'queries' is distinct from m->'keyword_queries'
 then raise exception 'CAPABILITY_KEYWORDS_BINDING_INVALID'; end if;
 domain=lower((regexp_match(m#>>'{business,site_url}','^https?://(?:www\.)?([^/:?#@]+)'))[1]);
 for row in select value from jsonb_array_elements(v->'rows') loop
  run=source.normalized_payload#>array['query_runs',idx::text];
  if row->>'query' is distinct from run->>'query' then raise exception 'CAPABILITY_KEYWORDS_BINDING_INVALID'; end if;
  foreach channel in array array['local_pack','organic','maps'] loop
   item=row->channel;
   if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'status','') not in ('observed','not_detected','not_checked')
    or jsonb_typeof(item->'record_ids') is distinct from 'array' or jsonb_typeof(item->'evidence_paths') is distinct from 'array'
    or jsonb_array_length(item->'record_ids')>20 or jsonb_array_length(item->'evidence_paths')>100
    or (item->>'checked_count')::integer is distinct from (select count(*)::integer from jsonb_array_elements(run->'results') r where r->>'result_type'=channel)
   then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if;
   if item ? 'unread_results_at_least' and (
      not v23 or channel='maps'
      or jsonb_typeof(item->'unread_results_at_least') is distinct from 'number'
      or coalesce(item->>'unread_results_at_least','') !~ '^([1-9]|1[0-9]|20)$'
      or (item->>'unread_results_at_least')::integer > greatest(
        case when run->'limitations' ? ('SERP_'||upper(channel)||'_RESULT_SKIPPED') then 1 else 0 end,
        (select count(*) from jsonb_array_elements(run->'results') r
         where r->>'result_type'=channel and r->>'url' is null
           and not (item->'record_ids' ? (r->>'record_id'))))
   ) then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if;
   if item->>'status'='observed' then
    if coalesce(item->>'position','') !~ '^[1-9][0-9]{0,4}$' or (item->>'position')::integer>10000
     or coalesce(item->>'rank_source','') not in ('provider_position','response_order')
     or item->>'reason' is distinct from 'observed' or jsonb_array_length(item->'record_ids')=0
    then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if;
    for rid in select jsonb_array_elements_text(item->'record_ids') loop
     select value into record from jsonb_array_elements(run->'results') where value->>'record_id'=rid;
     if record is null or record->>'result_type' is distinct from channel or record->'position' is distinct from item->'position'
      or record->'rank_source' is distinct from item->'rank_source'
      or (channel='organic' and record->>'normalized_domain' is distinct from domain)
     then raise exception 'CAPABILITY_KEYWORDS_POSITION_INVALID'; end if;
    end loop;
   elsif item->'position' is distinct from 'null'::jsonb or item->'rank_source' is distinct from 'null'::jsonb
    or jsonb_array_length(item->'record_ids')<>0
    or (item->>'status'='not_detected') is distinct from (item->>'reason'='first_page_absent') then
    raise exception 'CAPABILITY_KEYWORDS_INVALID';
   end if;
   if item->>'status'<>'not_checked' and run#>>array[case when channel='maps' then 'maps_call' else 'google_call' end,'status'] is distinct from 'succeeded'
    then raise exception 'CAPABILITY_KEYWORDS_INVALID'; end if;
   for ep in select jsonb_array_elements_text(item->'evidence_paths') loop
    if ep !~ '^/payload/query_runs/[0-9]+/(maps_call/status|google_call/status|results/[0-9]+/(result_type|url|provider_cid|position|rank_source))$'
     or source.normalized_payload#>string_to_array(substring(ep from 10),'/') is null
    then raise exception 'CAPABILITY_KEYWORDS_EVIDENCE_INVALID'; end if;
   end loop;
  end loop;
  idx=idx+1;
 end loop;
 foreach channel in array array['local_pack','organic'] loop
  a=v->channel;
  select count(*) filter(where r#>>array[channel,'status']<>'not_checked'),count(*) filter(where r#>>array[channel,'status']='observed')
   into k,h from jsonb_array_elements(v->'rows') r;
  grade=case when k<2 then 'not_assessed' when 3*h>=2*k then 'strong' when 3*h>=k then 'medium' else 'weak' end;
  if a->>'kind' is distinct from 'inference' or a->>'assessment' is distinct from grade
   or (a->>'checked_keywords')::integer is distinct from k or (a->>'observed_keywords')::integer is distinct from h
   or (a->>'total_keywords')::integer is distinct from idx
   or (k<2 and a->'ratio' is distinct from 'null'::jsonb)
   or (k>=2 and (a->>'ratio')::double precision is distinct from h::double precision/k)
  then raise exception 'CAPABILITY_KEYWORDS_ASSESSMENT_INVALID'; end if;
 end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_v22_gbp_comparison(p jsonb, p_allow_preview boolean)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 perform public.validate_v22_gbp_comparison(p,p_allow_preview,null::text);
end
$function$;

CREATE OR REPLACE FUNCTION public.validate_v22_possible_reasons(p jsonb, p_allow_preview boolean)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 perform public.validate_v22_possible_reasons(p,p_allow_preview,null::text);
end
$function$;

CREATE OR REPLACE FUNCTION public.enforce_v22_delivery_prerequisites()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare report public.capability_report_versions; item jsonb; entry jsonb; source_action jsonb; dependency jsonb;
  seen text[]='{}'; layer integer=-1; current_layer integer;
begin
  select * into report from public.capability_report_versions where id=new.report_id and case_id=new.case_id and user_id=new.user_id;
  if report.payload->>'schema_version' in ('2.2.7','2.2.8','2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15','2.2.16','2.2.17','2.2.18') then
    perform public.validate_v22_candidate_selection(report.payload,new.content);
    return new;
  end if;
  if report.payload#>>'{prioritization,rules_version}' is distinct from 'v22_business_priority_v2' then return new; end if;
  for item in select value from jsonb_array_elements(new.content->'actions') loop
    select value into entry from jsonb_array_elements(report.payload#>'{prioritization,candidates}')
      where value#>>'{input,action_id}'=item->>'id';
    select value into source_action from jsonb_array_elements(report.payload->'actions') where value->>'id'=item->>'id';
    current_layer=case entry->>'prerequisite' when 'access_indexing' then 0 when 'measurement' then 1 when 'none' then 2 else null end;
    if current_layer is null or current_layer<layer or source_action is null then raise exception 'CAPABILITY_ORDER_INVALID'; end if;
    for dependency in select value from jsonb_array_elements(source_action->'dependencies') loop
      if not((dependency#>>'{}')=any(seen)) then raise exception 'CAPABILITY_ORDER_INVALID'; end if;
    end loop;
    seen=array_append(seen,item->>'id');layer=current_layer;
  end loop;
  return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.get_v22_completed_plan_source(p_user_id uuid, p_case_id uuid, p_report_id uuid)
 RETURNS SETOF capability_report_versions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.capability_report_versions; full_report jsonb;
begin
  select * into r from public.capability_report_versions where id=p_report_id and user_id=p_user_id and case_id=p_case_id;
  if r.id is null then return; end if;
  if r.schema_version in ('2.2.2','2.2.4','2.2.5','2.2.6','2.2.7','2.2.8','2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15','2.2.16','2.2.17','2.2.18') then
    return query select * from public.get_v22_completed_capability_report(p_user_id,p_case_id,p_report_id);
  elsif r.schema_version='2.2.3' then
    full_report=public.get_v22_completed_review_report(p_user_id,p_case_id,p_report_id);
    if full_report is null or full_report->'report' is distinct from r.payload
      or full_report->>'payload_checksum' is distinct from r.payload_checksum then raise exception 'REVIEW_UNAVAILABLE'; end if;
    r.payload=public.v22_review_plan_basis(r.payload);
    return next r;
  end if;
end; $function$;

CREATE OR REPLACE FUNCTION public.list_v22_completed_capability_reports(p_user_id uuid)
 RETURNS TABLE(id uuid, user_id uuid, case_id uuid, business_name text, site_url text, market text, service text, report_type text, version integer, generated_at timestamp with time zone, delivery_revision integer, delivery_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.id,r.user_id,r.case_id,coalesce(nullif(btrim(cc.business_name),''),cc.normalized_domain),
    r.payload#>>'{input_manifest,business,site_url}',r.payload#>>'{input_manifest,business,target_market}',
    r.payload#>>'{input_manifest,business,primary_service}',r.payload->>'report_type',(r.payload->>'version')::integer,
    (r.payload->>'generated_at')::timestamptz,coalesce(v.revision,0),coalesce(v.status,'original')
  from public.capability_report_versions candidate
  cross join lateral public.get_v22_completed_capability_report(p_user_id,candidate.case_id,candidate.id) r
  join public.client_cases cc on cc.id=r.case_id and cc.user_id=r.user_id
  left join lateral(select revision,status from public.report_content_revisions where report_id=r.id and user_id=r.user_id
    and case_id=r.case_id order by revision desc limit 1) v on true
  where candidate.user_id=p_user_id and candidate.schema_version in ('2.2.2','2.2.4','2.2.5','2.2.6','2.2.7','2.2.8','2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15','2.2.16','2.2.17','2.2.18')
  order by (r.payload->>'generated_at')::timestamptz desc,r.id;
$function$;

CREATE OR REPLACE FUNCTION public.save_v22_report_content_revision(p_user_id uuid, p_case_id uuid, p_report_id uuid, p_content jsonb)
 RETURNS report_content_revisions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare report public.capability_report_versions; saved public.report_content_revisions;
  current_revision integer; expected_ids text[]; actual_ids text[]; item jsonb; source_action jsonb;
  material jsonb; original jsonb; field text; text_value jsonb;
begin
  select * into report from public.capability_report_versions where id=p_report_id and user_id=p_user_id and case_id=p_case_id for update;
  if not found then raise exception 'CAPABILITY_REPORT_NOT_FOUND'; end if;
  if jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>100000
    or coalesce(p_content->>'schema_version','') not in ('v22_delivery_revision_v1','v22_delivery_revision_v2','v22_delivery_revision_v3')
    or p_content->>'report_id' is distinct from p_report_id::text or p_content->>'case_id' is distinct from p_case_id::text
    or p_content->>'user_id' is distinct from p_user_id::text or p_content->>'source_checksum' is distinct from report.payload_checksum
    or coalesce(p_content->>'status','') not in ('draft','approved')
    or jsonb_typeof(p_content->'actions') is distinct from 'array'
    or p_content-array['schema_version','report_id','user_id','case_id','expected_revision','source_checksum','status','title','summary','client_note','actions','client_action_ids','technical_omission_confirmation'] <> '{}'::jsonb then
    raise exception 'CAPABILITY_REVISION_INVALID';
  end if;
  if (p_content->>'schema_version'='v22_delivery_revision_v3') is distinct from (report.payload->>'schema_version' in ('2.2.7','2.2.8','2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15','2.2.16','2.2.17','2.2.18')) then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
  if p_content->>'schema_version'='v22_delivery_revision_v3' then
    perform public.validate_v22_candidate_selection(report.payload,p_content);
  elsif p_content ? 'technical_omission_confirmation' then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
  if p_content->>'schema_version' in ('v22_delivery_revision_v2','v22_delivery_revision_v3') then
    if coalesce(report.payload->>'schema_version','') not in ('2.2.5','2.2.6','2.2.7','2.2.8','2.2.9','2.2.10','2.2.11','2.2.12','2.2.13','2.2.15','2.2.16','2.2.17','2.2.18')
      or jsonb_typeof(p_content->'client_action_ids') is distinct from 'array'
      or jsonb_array_length(p_content->'client_action_ids')>3
      or exists(select 1 from jsonb_array_elements(p_content->'client_action_ids') id
        where jsonb_typeof(id) <> 'string' or not exists(
          select 1 from jsonb_array_elements(p_content->'actions') a where a->>'id'=id#>>'{}'))
      or (select count(*) from jsonb_array_elements(p_content->'client_action_ids')) <>
         (select count(distinct id) from jsonb_array_elements(p_content->'client_action_ids') id)
    then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
  elsif p_content ? 'client_action_ids' then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
  foreach field in array array['title','summary'] loop
    if jsonb_typeof(p_content->field) is distinct from 'string' or length(btrim(p_content->>field)) not between 1 and (case when field='title' then 200 else 2000 end) then
      raise exception 'CAPABILITY_REVISION_INVALID';
    end if;
  end loop;
  if p_content->'client_note' is distinct from 'null'::jsonb and (jsonb_typeof(p_content->'client_note') is distinct from 'string'
    or length(btrim(p_content->>'client_note')) not between 1 and 2000) then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
  select coalesce(array_agg(value->>'id' order by value->>'id'),'{}') into expected_ids from jsonb_array_elements(report.payload->'actions');
  select coalesce(array_agg(value->>'id' order by value->>'id'),'{}') into actual_ids from jsonb_array_elements(p_content->'actions');
  if p_content->>'schema_version'<>'v22_delivery_revision_v3' and expected_ids is distinct from actual_ids then raise exception 'CAPABILITY_ACTION_IDENTITY_INVALID'; end if;
  for item in select value from jsonb_array_elements(p_content->'actions') loop
    if item-array['id','title','target','steps','completion','review','materials'] <> '{}'::jsonb then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
    foreach field in array array['title','target','review'] loop
      if jsonb_typeof(item->field) is distinct from 'string' or length(btrim(item->>field)) not between 1 and (case when field='title' then 200 else 2000 end) then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
    end loop;
    foreach field in array array['steps','completion'] loop
      if jsonb_typeof(item->field) is distinct from 'array' or jsonb_array_length(item->field) not between 1 and 12 then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
      for text_value in select value from jsonb_array_elements(item->field) loop
        if jsonb_typeof(text_value) is distinct from 'string' or length(btrim(text_value#>>'{}')) not between 1 and 2000 then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
      end loop;
    end loop;
    select value into source_action from jsonb_array_elements(case when p_content->>'schema_version'='v22_delivery_revision_v3' then report.payload->'action_candidates' else report.payload->'actions' end) where value->>'id'=item->>'id';
    if jsonb_typeof(item->'materials') is distinct from 'array' or jsonb_array_length(item->'materials')>3 then raise exception 'CAPABILITY_MATERIAL_INVALID'; end if;
    select coalesce(array_agg(value->>'id' order by value->>'id'),'{}') into expected_ids from jsonb_array_elements(coalesce(source_action->'materials','[]'));
    select coalesce(array_agg(value->>'id' order by value->>'id'),'{}') into actual_ids from jsonb_array_elements(item->'materials');
    if expected_ids is distinct from actual_ids then raise exception 'CAPABILITY_MATERIAL_IDENTITY_INVALID'; end if;
    for material in select value from jsonb_array_elements(item->'materials') loop
      select value into original from jsonb_array_elements(source_action->'materials') where value->>'id'=material->>'id';
      -- Only prose changes. Never rewrite evidence, targets or confirmation state.
      if material-array['title','body'] is distinct from original-array['title','body'] then raise exception 'CAPABILITY_MATERIAL_BASIS_IMMUTABLE'; end if;
      foreach field in array array['title','body'] loop
        if jsonb_typeof(material->field) is distinct from 'string' or length(btrim(material->>field)) not between 1 and (case when field='title' then 200 else 2000 end) then raise exception 'CAPABILITY_MATERIAL_INVALID'; end if;
      end loop;
    end loop;
  end loop;
  if jsonb_typeof(p_content->'expected_revision') is distinct from 'number'
    or p_content->>'expected_revision' !~ '^(0|[1-9][0-9]*)$' then raise exception 'CAPABILITY_REVISION_INVALID'; end if;
  select coalesce(max(revision),0) into current_revision from public.report_content_revisions where report_id=p_report_id;
  if (p_content->>'expected_revision')::bigint is distinct from current_revision then raise exception 'CAPABILITY_REVISION_CONFLICT' using errcode='40001'; end if;
  insert into public.report_content_revisions(report_id,user_id,case_id,revision,status,content,approved_at)
    values(p_report_id,p_user_id,p_case_id,current_revision+1,p_content->>'status',p_content,
      case when p_content->>'status'='approved' then now() else null end) returning * into saved;
  return saved;
end;
$function$;

CREATE OR REPLACE FUNCTION public.check_v22_acquisition_preparation_binding()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare prep public.capability_acquisition_preparations; m public.analysis_input_manifests; req jsonb; pub jsonb; proof jsonb; pinned public.case_business_identity_versions; branch_pin jsonb;
begin
  if TG_TABLE_NAME='analysis_input_manifests' then
    select * into prep from public.capability_acquisition_preparations where job_id=new.job_id;
    if (case when new.payload->>'execution_type'='public_reassessment' then
      (select v.review_method from public.v22_capability_versions() v
       where v.ruleset_version=new.payload->>'ruleset_version'
         and v.manifest_version=new.payload->>'schema_version' and v.status<>'reserved')='preview'
      else false end) then
      -- A prepared, no-charge reassessment has no acquisition receipt. Match
      -- the immutable preview, its frozen base, and the identity/job just
      -- created by commit in this same transaction.
      if prep.job_id is not null or not exists (
        select 1 from public.capability_reassessment_requests q
        join public.analysis_jobs j on j.id=new.job_id and j.case_id=new.case_id
          and j.idempotency_key='public-reassessment:'||q.id::text
        join public.case_business_identity_versions i on (i.id,i.user_id,i.case_id)=
          ((new.payload->>'identity_version_id')::uuid,new.user_id,new.case_id)
        join lateral public.get_v22_completed_capability_report(new.user_id,new.case_id,q.base_report_id) b on true
        join public.analysis_input_manifests f on (f.id,f.user_id,f.case_id)=(b.manifest_id,b.user_id,b.case_id)
        where (q.user_id,q.case_id)=(new.user_id,new.case_id)
          and q.preview#>'{report,input_manifest}'=new.payload
          and q.preview#>>'{report,id}'=j.id::text
          and q.preview#>>'{report,schema_version}'=(select v.report_version from public.v22_capability_versions() v
    where v.ruleset_version=new.payload->>'ruleset_version' and v.manifest_version=new.payload->>'schema_version' and v.status<>'reserved')
          and q.preview#>>'{report,settlement_policy}'='no_charge_public_reassessment'
          and q.preview_checksum=public.v22_review_hash(q.preview)
          and j.job_type='prospect_report' and j.status='queued'
          and j.xmin=pg_current_xact_id()::xid and i.xmin=pg_current_xact_id()::xid
          and i.base_report_id=q.base_report_id and i.revision=q.expected_identity_revision+1
          and i.identity=q.preview->'identity' and i.identity_checksum=new.payload->>'identity_checksum'
          and i.identity_checksum=public.v22_review_hash(i.identity)
          and new.mode='acquisition' and new.payload->>'mode'=new.mode
          and f.payload->>'schema_version'=new.payload->>'schema_version' and f.payload->>'ruleset_version'=new.payload->>'ruleset_version'
          and new.payload->>'id'=new.id::text and new.payload->>'job_id'=new.job_id::text
          and new.payload->>'user_id'=new.user_id::text and new.payload->>'case_id'=new.case_id::text
          and new.payload#>>'{business,id}'=new.business_version_id::text
          and new.input_checksum=new.payload->>'input_checksum'
          and new.input_checksum=public.v22_review_hash(new.payload-'input_checksum')
          and new.id<>f.id and new.job_id<>b.id and b.schema_version=(select v.report_version from public.v22_capability_versions() v
    where v.ruleset_version=new.payload->>'ruleset_version' and v.manifest_version=new.payload->>'schema_version' and v.status<>'reserved')
          and (new.payload#>>'{base_report_ref,report_id}',new.payload#>>'{base_report_ref,case_id}',
            new.payload#>>'{base_report_ref,report_type}',new.payload#>>'{base_report_ref,version}')=
            (b.id::text,b.case_id::text,'prospect',b.payload->>'version')
          and new.payload#>>'{base_report_ref,payload_checksum}'=b.payload_checksum
          and b.payload_checksum=public.v22_review_hash(b.payload)
          and f.payload=b.payload->'input_manifest' and f.payload->>'id'=f.id::text
          and f.input_checksum=f.payload->>'input_checksum'
          and f.input_checksum=public.v22_review_hash(f.payload-'input_checksum')
          and new.payload->'snapshots'=f.payload->'snapshots'
          and new.payload->'business'=f.payload->'business'
          and new.payload->'identity_inheritance' is not distinct from f.payload->'identity_inheritance'
          and new.payload->'customer_report_base_ruleset' is not distinct from f.payload->'customer_report_base_ruleset'
          and new.payload->>'evidence_as_of'=f.payload->>'evidence_as_of'
      ) then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
    elsif (new.payload->>'ruleset_version' in ('v22_capability_public_v21','v22_capability_public_v22')
        or (new.payload->>'ruleset_version'='v22_capability_public_v23' and new.payload ? 'identity_inheritance')) and not exists (
      select 1 where (public.get_v22_acquisition_preflight_branch_pin(new.user_id,new.case_id,new.job_id)->>'id') =
        new.payload#>>'{identity_inheritance,source_identity_version_id}'
      union all
      select 1 from public.case_business_identity_versions i where i.id=prep.pinned_identity_version_id
        and i.user_id=new.user_id and i.case_id=new.case_id
        and i.id::text=new.payload#>>'{identity_inheritance,source_identity_version_id}'
    ) then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
    if prep.job_id is not null and (new.user_id<>prep.user_id or new.case_id<>prep.case_id
      or new.business_version_id<>prep.business_version_id or new.mode<>'acquisition') then
      raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
  else
    select * into m from public.analysis_input_manifests where id=new.manifest_id;
    select * into prep from public.capability_acquisition_preparations where job_id=m.job_id;
    if prep.job_id is not null then
      req=prep.request->'analyze_request'; pub=new.recipe->'request';
      branch_pin=public.get_v22_acquisition_preflight_branch_pin(prep.user_id,prep.case_id,m.job_id);
      if (m.payload->>'ruleset_version' in ('v22_capability_public_v21','v22_capability_public_v22')
          or (m.payload->>'ruleset_version'='v22_capability_public_v23' and m.payload ? 'identity_inheritance')) and branch_pin is not null then
        perform public.validate_v22_preflight_branch_pin(branch_pin,m.payload,pub);
      elsif (m.payload->>'ruleset_version' in ('v22_capability_public_v21','v22_capability_public_v22')
          or (m.payload->>'ruleset_version'='v22_capability_public_v23' and m.payload ? 'identity_inheritance')) then
        proof=m.payload->'identity_inheritance';
        select * into pinned from public.case_business_identity_versions
          where id=prep.pinned_identity_version_id and user_id=prep.user_id and case_id=prep.case_id;
        if pinned.id is null or proof->>'source_identity_version_id' is distinct from pinned.id::text
          or proof->>'source_identity_checksum' is distinct from pinned.identity_checksum
          or proof->>'source_revision' is distinct from pinned.revision::text
          or proof->>'confirmed_at' is distinct from coalesce(pinned.identity#>>'{operating_model,confirmation_ref,confirmed_at}',
             (select case when b.schema_version in ('2.2.17','2.2.18') then
      coalesce(pinned.identity#>>'{operating_location,confirmation_ref,confirmed_at}',b.payload#>>'{input_manifest,identity_inheritance,confirmed_at}') end
              from public.capability_report_versions b
              where (b.id,b.user_id,b.case_id)=(pinned.base_report_id,pinned.user_id,pinned.case_id)))
          or public.v22_review_hash(pub->'business_identity') is distinct from m.payload->>'identity_checksum'
          or (proof->>'branch'='retained' and pub#>>'{business_identity,selected_branch_ref}' is distinct from pinned.identity->>'selected_branch_ref')
          or (proof->>'operating_model'='retained') is distinct from (pub#>>'{business_identity,operating_model,confirmation_ref,confirmed_at}' is not null)
          or (proof->>'operating_model'='retained' and
              ((pub#>'{business_identity,operating_model,confirmation_ref}')-'evidence_checksum') is distinct from
              ((pinned.identity#>'{operating_model,confirmation_ref}')-'evidence_checksum'))
          or (proof->>'visits'='retained') is distinct from (pub#>>'{business_identity,operating_location,confirmation_ref,confirmed_at}' is not null)
          or (proof->>'visits'='retained' and
              ((pub#>'{business_identity,operating_location,confirmation_ref}')-array['address','source_identity_version_id']) is distinct from
              ((pinned.identity#>'{operating_location,confirmation_ref}')-array['address','source_identity_version_id']))
          or (proof->>'visits'='retained' and pub#>>'{business_identity,operating_location,confirmation_ref,source_identity_version_id}' is distinct from pinned.id::text)
        then raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
      end if;
      if (case when pub#>>'{business_identity,schema_version}'='business_identity_v2' then
          not coalesce(m.payload->>'ruleset_version' in ('v22_capability_public_v13','v22_capability_public_v14','v22_capability_public_v15','v22_capability_public_v16','v22_capability_public_v17','v22_capability_public_v18','v22_capability_public_v20','v22_capability_public_v21','v22_capability_public_v22','v22_capability_public_v23'),false)
          or pub#>'{business_identity,business_name}' is distinct from req#>'{business_identity,business_name}'
          or pub#>'{business_identity,site_url}' is distinct from req#>'{business_identity,site_url}'
          or pub#>'{business_identity,normalized_domain}' is distinct from req#>'{business_identity,normalized_domain}'
          or pub#>'{business_identity,public_gbp_url}' is distinct from req#>'{business_identity,public_gbp_url}'
          or pub#>'{business_identity,country_code}' is distinct from req#>'{business_identity,primary_location,country_code}'
        else pub->'business_identity' is distinct from req->'business_identity' end)
        or pub#>'{evidence_input,context,queries}' is distinct from req->'queries'
        or pub#>'{evidence_input,context,target_market}' is distinct from req->'target_market'
        or pub#>'{evidence_input,context,competitors}' is distinct from req->'competitors' then
        raise exception 'CAPABILITY_PREPARATION_CONFLICT'; end if;
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_v22_acquisition_identity_pin(p_user_id uuid, p_case_id uuid, p_job_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select coalesce(public.get_v22_acquisition_preflight_branch_pin(p_user_id,p_case_id,p_job_id), (select jsonb_build_object('id',i.id,'revision',i.revision,'identity',i.identity,'identity_checksum',i.identity_checksum,
  'entity_keys',coalesce((select jsonb_object_agg(k->>'kind',k->>'value')
    from jsonb_array_elements(g.record->'observed_entity_keys') k),'{}'::jsonb),
  'gbp_website_url',case when g.record#>>'{fields,website_url,state}'='observed' then g.record#>>'{fields,website_url,value}' end,
  'gbp_phone',case when g.record#>>'{fields,phone,state}'='observed' then g.record#>>'{fields,phone,value}' end,
  'phone_matched',exists(select 1 from jsonb_array_elements(b.payload->'contact_checks') c
    where c->>'field'='phone' and c->>'status'='confirmed' and c->>'result'='match'))
  || case when i.identity#>>'{operating_model,confirmation_ref,confirmed_at}' is null and (case when b.schema_version in ('2.2.17','2.2.18') then
      coalesce(i.identity#>>'{operating_location,confirmation_ref,confirmed_at}',b.payload#>>'{input_manifest,identity_inheritance,confirmed_at}') end) is not null
      then jsonb_build_object('branch_confirmed_at', case when b.schema_version in ('2.2.17','2.2.18') then
      coalesce(i.identity#>>'{operating_location,confirmation_ref,confirmed_at}',b.payload#>>'{input_manifest,identity_inheritance,confirmed_at}') end) else '{}'::jsonb end
 from public.capability_acquisition_preparations a
 join public.case_business_identity_versions i on (i.id,i.user_id,i.case_id)=(a.pinned_identity_version_id,a.user_id,a.case_id)
 join public.capability_report_versions b on (b.id,b.user_id,b.case_id)=(i.base_report_id,i.user_id,i.case_id)
 left join lateral (
   select s.normalized_payload->'record' as record from public.analysis_manifest_snapshots ms
   join public.data_snapshots s on s.id=ms.snapshot_id where ms.manifest_id=b.manifest_id and ms.source_kind='public_gbp'
 ) g on true
 where (a.user_id,a.case_id,a.job_id)=(p_user_id,p_case_id,p_job_id)));
$function$;

CREATE OR REPLACE FUNCTION public.resolve_v22_report_recipe(p_manifest jsonb, p_allow_preview boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare target_manifest_id uuid=(p_manifest->>'id')::uuid; saved_recipe jsonb;
  base public.capability_report_versions; frozen jsonb; contract record;
begin
 select g.recipe into saved_recipe from public.capability_generation_recipes g where g.manifest_id=target_manifest_id;
 if found then return saved_recipe; end if;
 if not coalesce(p_allow_preview,false) or p_manifest->>'execution_type' is distinct from 'public_reassessment' then
   raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID';
 end if;
 select * into contract from public.v22_capability_versions() v
   where v.ruleset_version=p_manifest->>'ruleset_version' and v.manifest_version=p_manifest->>'schema_version'
     and v.status<>'reserved';
 if not coalesce(p_allow_preview,false)
   or contract.review_method is distinct from 'preview'
   or p_manifest->>'execution_type' is distinct from 'public_reassessment'
   or p_manifest->>'mode' is distinct from 'acquisition'
   or target_manifest_id is null
   or exists(select 1 from public.analysis_input_manifests f where f.id=target_manifest_id)
   or p_manifest->>'input_checksum' is distinct from public.v22_review_hash(p_manifest-'input_checksum')
 then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;

 select * into base from public.get_v22_completed_capability_report(
   (p_manifest->>'user_id')::uuid,(p_manifest->>'case_id')::uuid,
   (p_manifest#>>'{base_report_ref,report_id}')::uuid);
 if base.id is null or base.schema_version is distinct from contract.report_version
   or p_manifest#>>'{base_report_ref,report_type}' is distinct from 'prospect'
   or p_manifest#>>'{base_report_ref,case_id}' is distinct from base.case_id::text
   or p_manifest#>>'{base_report_ref,version}' is distinct from base.payload->>'version'
   or p_manifest#>>'{base_report_ref,payload_checksum}' is distinct from base.payload_checksum
   or base.payload_checksum is distinct from public.v22_review_hash(base.payload)
 then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;

 select f.payload,g.recipe into frozen,saved_recipe
 from public.analysis_input_manifests f join public.capability_generation_recipes g
   on (g.manifest_id,g.user_id,g.case_id)=(f.id,f.user_id,f.case_id)
 where (f.id,f.user_id,f.case_id)=(base.manifest_id,base.user_id,base.case_id)
   and f.payload=base.payload->'input_manifest' and f.payload->>'id'=f.id::text
   and f.input_checksum=f.payload->>'input_checksum'
   and f.input_checksum=public.v22_review_hash(f.payload-'input_checksum')
   and g.generation_input_checksum=f.payload->>'generation_input_checksum';
 if not found or p_manifest->'snapshots' is distinct from frozen->'snapshots'
   or p_manifest->'business' is distinct from frozen->'business'
   or frozen->>'ruleset_version' is distinct from contract.ruleset_version
   or frozen->>'schema_version' is distinct from contract.manifest_version
   or p_manifest->'customer_report_base_ruleset' is distinct from frozen->'customer_report_base_ruleset'
   or p_manifest->'identity_inheritance' is distinct from frozen->'identity_inheritance'
   or p_manifest->>'evidence_as_of' is distinct from frozen->>'evidence_as_of'
 then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
 return saved_recipe;
end
$function$;

CREATE OR REPLACE FUNCTION public.prepare_v22_public_reassessment(p_user_id uuid, p_case_id uuid, p_report_id uuid, p_request_id uuid, p_preview jsonb, p_canonical text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare base public.capability_report_versions; m jsonb; r jsonb; old public.capability_reassessment_requests;
  ir integer; dr integer; source jsonb; hydrated jsonb; expected jsonb; visit boolean; location jsonb; confirmation jsonb; saved_address text; base_contract record; result_contract record; projected_base jsonb; legacy_business_name text; v22_review boolean; mode_withdrawn boolean; previous_visit jsonb;
begin
  perform 1 from public.client_cases where id=p_case_id and user_id=p_user_id and status='active' for update;
  if not found then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  -- Share the delivery writer's report lock before reading its latest revision.
  perform 1 from public.capability_report_versions where id=p_report_id and user_id=p_user_id and case_id=p_case_id for update;
  if not found then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  select * into base from public.get_v22_completed_capability_report(p_user_id,p_case_id,p_report_id);
  if base.id is null or base.payload->>'report_type'<>'prospect' then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  select * into old from public.capability_reassessment_requests where id=p_request_id;
  if found then
    if old.user_id<>p_user_id or old.case_id<>p_case_id or old.base_report_id<>p_report_id or old.preview is distinct from p_preview then raise exception 'IDENTITY_CONFLICT' using errcode='40001'; end if;
    return public.get_v22_public_reassessment(p_user_id,p_case_id,p_report_id,p_request_id);
  end if;
  select coalesce(max(revision),0) into ir from public.case_business_identity_versions where case_id=p_case_id;
  select coalesce(max(revision),0) into dr from public.report_content_revisions where report_id=p_report_id;
  if (p_preview->>'expected_identity_revision')::integer is distinct from ir or (p_preview->>'expected_delivery_revision')::integer is distinct from dr then raise exception 'IDENTITY_CONFLICT' using errcode='40001'; end if;
  projected_base=public.v22_a3_report_shape(base.payload);
 select * into base_contract from public.v22_capability_versions() version where version.ruleset_version=(base.payload->'input_manifest')->>'ruleset_version'
   and version.manifest_version=(base.payload->'input_manifest')->>'schema_version' and version.status<>'reserved';
 if base_contract.ruleset_version is null then raise exception 'IDENTITY_INVALID'; end if;
  if base_contract.review_method='unsupported' then raise exception 'IDENTITY_REVIEW_VERSION_UNSUPPORTED'; end if;
  v22_review=base_contract.review_method='preview';
  mode_withdrawn=v22_review and coalesce(p_preview#>'{selection,operating_model}'='null'::jsonb,false);
  if (p_preview#>'{selection,customers_can_visit}' is not null
      and jsonb_typeof(p_preview#>'{selection,customers_can_visit}') is distinct from 'boolean')
    or coalesce(p_preview#>>'{selection,reason}','') ~ '^[[:space:]]*$' then raise exception 'IDENTITY_INVALID'; end if;
  visit=coalesce((p_preview#>>'{selection,customers_can_visit}')::boolean,false);
  location=p_preview#>'{identity,operating_location}';confirmation=location->'confirmation_ref';
  if visit and mode_withdrawn then
    if location->>'role' is distinct from 'customer_facing' or location->>'state' is distinct from 'seo_confirmed'
      or jsonb_typeof(confirmation) is distinct from 'object' then raise exception 'IDENTITY_VISIT_CONFIRMATION_INVALID'; end if;
  elsif visit then
    if coalesce(p_preview#>>'{selection,operating_model}','') not in ('storefront','hybrid')
      or location->>'role' is distinct from 'customer_facing' or location->>'state' is distinct from 'seo_confirmed'
      or confirmation->>'confirmed_by' is distinct from p_user_id::text
      or confirmation->>'confirmed_at' is distinct from p_preview#>>'{report,input_manifest,evaluated_at}'
      or confirmation->>'confirmed_at' is distinct from p_preview#>>'{identity,operating_model,confirmation_ref,confirmed_at}'
      or confirmation->>'selected_branch_ref' is distinct from split_part(p_preview#>>'{selection,branch_ref}',':',2)
      or confirmation->>'selected_branch_ref' is distinct from p_preview#>>'{identity,selected_branch_ref}'
      or confirmation->>'source_ref' is distinct from 'identity-review:'||p_request_id::text then raise exception 'IDENTITY_VISIT_CONFIRMATION_INVALID'; end if;
  elsif location->>'role' is distinct from 'unknown' or location ? 'confirmation_ref' or location->>'state'='seo_confirmed' then
    raise exception 'IDENTITY_VISIT_CONFIRMATION_INVALID';
  end if;
  r=p_preview->'report';m=r->'input_manifest';
 select * into result_contract from public.v22_capability_versions() version where version.ruleset_version=m->>'ruleset_version'
   and version.manifest_version=m->>'schema_version' and version.status<>'reserved';
 if result_contract.ruleset_version is null then raise exception 'IDENTITY_INVALID'; end if;
  if p_preview is distinct from p_canonical::jsonb or octet_length(p_canonical)>3000000
    or public.v22_review_hash(r) is distinct from p_preview->>'report_checksum'
    or public.v22_review_hash(m-'input_checksum') is distinct from m->>'input_checksum'
    or public.v22_review_hash(p_preview->'identity') is distinct from m->>'identity_checksum'
    or not result_contract.binds_identity or r->>'schema_version' is distinct from result_contract.report_version
    or r->>'report_type' is distinct from 'prospect'
    or r->>'settlement_policy' is distinct from 'no_charge_public_reassessment'
    or r->>'id' is distinct from m->>'job_id' or r->>'id'=p_report_id::text
    or (r->>'version')::integer is distinct from (base.payload->>'version')::integer+1
    or m->>'execution_type' is distinct from 'public_reassessment'
    or v22_review is distinct from (result_contract.review_method='preview')
    or (v22_review and (
      result_contract.ruleset_version is distinct from base_contract.ruleset_version
      or m->'customer_report_base_ruleset' is distinct from base.payload#>'{input_manifest,customer_report_base_ruleset}'
      or m->'identity_inheritance' is distinct from base.payload#>'{input_manifest,identity_inheritance}'))
    or (not v22_review and (
      result_contract.envelope is distinct from 'direct'
      or (result_contract.ruleset_version is distinct from
         (case when base_contract.binds_identity then projected_base#>>'{input_manifest,ruleset_version}'
          else 'v22_capability_public_v13' end))))
    or m->>'mode' is distinct from 'acquisition' or m->>'case_id' is distinct from p_case_id::text or m->>'user_id' is distinct from p_user_id::text
    or m#>>'{base_report_ref,report_id}' is distinct from p_report_id::text
    or m#>>'{base_report_ref,payload_checksum}' is distinct from base.payload_checksum
    or m->'snapshots' is distinct from base.payload#>'{input_manifest,snapshots}'
    or m->'business' is distinct from base.payload#>'{input_manifest,business}'
    or m->>'evidence_as_of' is distinct from coalesce(base.payload#>>'{input_manifest,evidence_as_of}',base.payload#>>'{input_manifest,evaluated_at}')
    or (m->>'evaluated_at')::timestamptz < (base.payload->>'generated_at')::timestamptz
    or (m->>'evaluated_at')::timestamptz > now()+interval '5 minutes'
    or p_preview#>>'{identity,schema_version}' is distinct from 'business_identity_v2'
    or (mode_withdrawn and (
        p_preview#>>'{identity,operating_model,source}' is null
        or p_preview#>>'{identity,operating_model,source}'='explicit_confirmation'
        or p_preview#>'{identity,operating_model,confirmation_ref}' is distinct from 'null'::jsonb))
    or (not mode_withdrawn and (
        p_preview#>>'{identity,operating_model,value}' is distinct from p_preview#>>'{selection,operating_model}'
        or p_preview#>>'{identity,operating_model,confirmation_ref,confirmed_by}' is distinct from p_user_id::text
        or p_preview#>>'{identity,operating_model,confirmation_ref,source_ref}' is distinct from 'identity-review:'||p_request_id::text
        or (v22_review and p_preview#>>'{identity,operating_model,confirmation_ref,confirmed_at}' is distinct from m->>'evaluated_at')))
    or jsonb_array_length(r->'actions')>3 then raise exception 'IDENTITY_INVALID'; end if;
  if v22_review then
    if exists(select 1 from public.analysis_input_manifests where id=(m->>'id')::uuid)
      then raise exception 'IDENTITY_SOURCE_CONFLICT'; end if;
    expected=public.hydrate_v22_capability_generation_input(base.payload->'input_manifest',
      public.resolve_v22_report_recipe(m,true));
  else
    expected=(select public.hydrate_v22_capability_generation_input(base.payload->'input_manifest',g.recipe)
      from public.capability_generation_recipes g where g.manifest_id=base.manifest_id);
  end if;
  hydrated=public.hydrate_v22_capability_generation_input(m,p_preview->'recipe');
  if expected is null or hydrated->'evidence_input' is distinct from expected->'evidence_input'
    or public.v22_review_hash(hydrated) is distinct from m->>'generation_input_checksum'
    or hydrated->'business_identity' is distinct from p_preview->'identity'
    or not exists(select 1 from jsonb_array_elements(expected#>'{evidence_input,context,customer_public_gbp,entity_keys}') k
      where (k->>'kind')||':'||(k->>'value')=p_preview#>>'{selection,branch_ref}') then raise exception 'IDENTITY_SOURCE_CONFLICT'; end if;
  if v22_review then
    if public.v22_review_hash(expected) is distinct from base.payload#>>'{input_manifest,generation_input_checksum}'
      or hydrated#>>'{business_identity,business_name}' is distinct from expected#>>'{business_identity,business_name}'
      or hydrated#>>'{business_identity,selected_branch_ref}' is distinct from expected#>>'{business_identity,selected_branch_ref}'
      or hydrated#>>'{business_identity,selected_branch_ref}' is distinct from split_part(p_preview#>>'{selection,branch_ref}',':',2)
      then raise exception 'IDENTITY_SOURCE_CONFLICT'; end if;
    if mode_withdrawn and visit then
      previous_visit=expected#>'{business_identity,operating_location,confirmation_ref}';
      if jsonb_typeof(previous_visit) is distinct from 'object' or confirmation is distinct from (
        previous_visit || jsonb_build_object('source_identity_version_id',
          coalesce(previous_visit->>'source_identity_version_id',base.payload#>>'{input_manifest,identity_version_id}')))
        then raise exception 'IDENTITY_VISIT_CONFIRMATION_INVALID'; end if;
    end if;
  end if;
  if visit then
    select s#>>'{payload,record,fields,address,value}' into saved_address
      from jsonb_array_elements(expected#>'{evidence_input,sources}') s
      where s->>'kind'='public_gbp' and s#>>'{payload,record,fields,address,state}'='observed';
    if saved_address is null or location#>>'{location,address}' is distinct from saved_address
      or confirmation->>'address' is distinct from saved_address then raise exception 'IDENTITY_VISIT_ADDRESS_INVALID'; end if;
  end if;
  if base_contract.review_method='historical' and r ? 'gbp_comparison' then
    -- Expected was hydrated from the completed, owner-bound base. Pass only
    -- its authenticated name through the legacy validators. No new manifest
    -- recipe lookup or preview fallback is allowed on the historical path.
    legacy_business_name=expected#>>'{business_identity,business_name}';
    if nullif(legacy_business_name,'') is null
      or public.v22_review_hash(base.payload) is distinct from base.payload_checksum
      or public.v22_review_hash(expected) is distinct from base.payload#>>'{input_manifest,generation_input_checksum}'
      or hydrated#>>'{business_identity,business_name}' is distinct from legacy_business_name
    then raise exception 'CAPABILITY_GBP_COMPARISON_BINDING_INVALID'; end if;
  end if;
  perform public.validate_v22_reassessment_report(r,v22_review,legacy_business_name);
  insert into public.capability_reassessment_requests(id,user_id,case_id,base_report_id,preview,preview_checksum,expected_identity_revision,expected_delivery_revision)
    values(p_request_id,p_user_id,p_case_id,p_report_id,p_preview,'sha256:'||encode(sha256(convert_to(p_canonical,'UTF8')),'hex'),ir,dr);
  return public.get_v22_public_reassessment(p_user_id,p_case_id,p_report_id,p_request_id);
end $function$;

CREATE OR REPLACE FUNCTION public.commit_v22_public_reassessment(p_user_id uuid, p_case_id uuid, p_report_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare q public.capability_reassessment_requests; r jsonb; m jsonb; s jsonb; ir integer; dr integer; result_id uuid;
begin
  perform 1 from public.client_cases where id=p_case_id and user_id=p_user_id and status='active' for update;
  if not found then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  -- Share the delivery writer's report lock before reading its latest revision.
  perform 1 from public.capability_report_versions where id=p_report_id and user_id=p_user_id and case_id=p_case_id for update;
  if not found then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  select * into q from public.capability_reassessment_requests where id=p_request_id and user_id=p_user_id and case_id=p_case_id and base_report_id=p_report_id;
  if not found then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  if exists(select 1 from public.capability_reassessment_completions where request_id=q.id) then
    return public.get_v22_public_reassessment(p_user_id,p_case_id,p_report_id,p_request_id); end if;
  select coalesce(max(revision),0) into ir from public.case_business_identity_versions where case_id=p_case_id;
  select coalesce(max(revision),0) into dr from public.report_content_revisions where report_id=p_report_id;
  if ir<>q.expected_identity_revision or dr<>q.expected_delivery_revision then raise exception 'IDENTITY_CONFLICT' using errcode='40001'; end if;
  if not exists(select 1 from public.get_v22_completed_capability_report(p_user_id,p_case_id,p_report_id)) then raise exception 'IDENTITY_UNAVAILABLE'; end if;
  -- Do not change the identity under an in-flight collection or review workflow.
  if exists(select 1 from public.workflow_charges where case_id=p_case_id and state='reserved')
    or exists(select 1 from public.analysis_jobs where case_id=p_case_id and status in ('queued','running')) then
    raise exception 'IDENTITY_BUSY' using errcode='40001'; end if;
  r=q.preview->'report';m=r->'input_manifest';result_id=(r->>'id')::uuid;
  insert into public.case_business_identity_versions(id,user_id,case_id,revision,base_report_id,identity,identity_checksum)
    values((m->>'identity_version_id')::uuid,p_user_id,p_case_id,ir+1,p_report_id,q.preview->'identity',m->>'identity_checksum');
  insert into public.analysis_jobs(id,case_id,job_type,current_stage,idempotency_key)
    values(result_id,p_case_id,'prospect_report','queued','public-reassessment:'||q.id::text);
  insert into public.analysis_input_manifests(id,user_id,case_id,job_id,business_version_id,mode,input_checksum,payload)
    values((m->>'id')::uuid,p_user_id,p_case_id,result_id,(m#>>'{business,id}')::uuid,'acquisition',m->>'input_checksum',m);
  for s in select value from jsonb_array_elements(m->'snapshots') loop
    insert into public.analysis_manifest_snapshots(manifest_id,snapshot_id,source_kind) values((m->>'id')::uuid,(s->>'snapshot_id')::uuid,s->>'source_kind');
  end loop;
  insert into public.capability_generation_recipes(manifest_id,user_id,case_id,generation_input_checksum,recipe)
    values((m->>'id')::uuid,p_user_id,p_case_id,m->>'generation_input_checksum',q.preview->'recipe');
  if (select v.review_method from public.v22_capability_versions() v
    where v.ruleset_version=m->>'ruleset_version' and v.manifest_version=m->>'schema_version' and v.status<>'reserved')='preview' then
    -- The new recipe is part of the same transaction. A failed recheck rolls
    -- back the recipe, identity, job and manifest together.
    perform public.validate_v22_reassessment_report(r,false);
  end if;
  insert into public.capability_report_versions(id,manifest_id,user_id,case_id,schema_version,payload_checksum,payload)
    values(result_id,(m->>'id')::uuid,p_user_id,p_case_id,r->>'schema_version',q.preview->>'report_checksum',r);
  insert into public.capability_reassessment_completions(request_id,report_id,identity_version_id,user_id,case_id)
    values(q.id,result_id,(m->>'identity_version_id')::uuid,p_user_id,p_case_id);
  update public.analysis_jobs set status='succeeded',current_stage='completed',progress=100,completed_at=now(),capability_report_id=result_id
    where id=result_id;
  -- No delivery revision is copied or approved. Existing shares remain pinned.
  return public.get_v22_public_reassessment(p_user_id,p_case_id,p_report_id,p_request_id);
end $function$;

CREATE OR REPLACE FUNCTION public.validate_v22_reassessment_report(p jsonb, p_allow_preview boolean)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
begin
 perform public.validate_v22_reassessment_report(p,p_allow_preview,null::text);
end
$function$;

do $v23_guard$
declare entry record;
begin
 for entry in select * from (values
  ('public.v22_a3_manifest_shape(jsonb)','c185014ad8937e68a5baf3472052afc9','11f9234a279718fbddff927b17ad99f3','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.v22_a3_report_shape(jsonb)','9e2bcb6ee6050503eb8d024ec6ae7f11','c601808f8eee03534b131895f255083d','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.freeze_v22_analysis_manifest(uuid,uuid,uuid,jsonb,text,text)','c995a868f0b3acc87ae2ad0e8fd690d8','d858659f6038a4707d2f3a5f3aa4fda6','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.prepare_v22_capability_analysis_input_core(uuid,uuid,uuid,jsonb,text,jsonb,text,jsonb,text,integer)','f89eb989be0c3d9dc86cfb116eafb744','5ad70398f44cff49ba75923bd3cdc8f1','{postgres=X/postgres}'),
  ('public.store_v22_capability_report(uuid,uuid,uuid,jsonb,text,integer)','607d1635205e0b819f0dd9ff5aa43b60','81eec50f92826e4a7a00d8a31be34b7e','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.validate_v22_keyword_visibility(jsonb)','04ca712c36f217c39fba39109eae2cf7','d7498b7fc39f89b6167b2a2aee07dbff','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.validate_v22_gbp_comparison(jsonb,boolean)','6a060d819ca239a7b3c48aebddbe51f0','22e3eeb8f9a62eb8c75104c7b0478afe','{postgres=X/postgres}'),
  ('public.validate_v22_possible_reasons(jsonb,boolean)','ef99ddb5656a3b4c6977de3416a46493','d2b40f69dd4f190ea679e94b9480544f','{postgres=X/postgres}'),
  ('public.enforce_v22_delivery_prerequisites()','63a0becd233b265941d51b76dd85a1c2','ad4f8b5ed0960093e24fd24b548fc18f','{postgres=X/postgres}'),
  ('public.get_v22_completed_plan_source(uuid,uuid,uuid)','2aa5c655faa1992010b678f1e6527f97','ca71858ff6f8415dc13bfeb1d7272971','{postgres=X/postgres}'),
  ('public.list_v22_completed_capability_reports(uuid)','853036b7805d32e4a0f1f3b4fdd6ab9f','6183f1ebf94d8a4f152843a2d71543b1','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.save_v22_report_content_revision(uuid,uuid,uuid,jsonb)','c8e5115d4c7ad8d872a96a3f11185d7e','e0c8c51d3e5741453dd32c9950f577c2','{postgres=X/postgres}'),
  ('public.check_v22_acquisition_preparation_binding()','174dc39b5a90065a91374310ae29c0b7','eae720e26fd8c7114abce75095cea355','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.get_v22_acquisition_identity_pin(uuid,uuid,uuid)','a9913c756b081750c58166ce37c19fb4','0a2eb76214fb6454aaad5bf6bf69350b','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.resolve_v22_report_recipe(jsonb,boolean)','4261efa92d159e7aa3c4a15caca2c7ca','1405bbd696b1e04dfe42ee9e11758e44','{postgres=X/postgres}'),
  ('public.prepare_v22_public_reassessment(uuid,uuid,uuid,uuid,jsonb,text)','78488fd7ea9aa50e907f1512184b5df3','85c9ad77ed7c78dce46b23a5936a128d','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.commit_v22_public_reassessment(uuid,uuid,uuid,uuid)','c55123f3c6af047437a586c8f367bddd','84f26a89932e9cee78ee564e5ddb4800','{postgres=X/postgres,service_role=X/postgres}'),
  ('public.validate_v22_reassessment_report(jsonb,boolean)','daa20412cb26dde1f908106ec777c5e2','1c9af3a5ebdb2d67ee55d2692a6be34e','{postgres=X/postgres}'),
  ('public.validate_v22_gbp_comparison(jsonb,boolean,text)','2bef6ae464803c6ee7309a1e95bb160c','06933cb668f5081b48e116fc1f44a7d1','{postgres=X/postgres}'),
  ('public.validate_v22_possible_reasons(jsonb,boolean,text)','546e1a931c7eac0edc34cd6f2f986089','8ce6fd0801554ab6540fe9e8313b2358','{postgres=X/postgres}'),
  ('public.validate_v22_reassessment_report(jsonb,boolean,text)','88d1b9b154fa070c55da9bbc24ba4def','d3bd6cd66ed28618a94d591ce476a734','{postgres=X/postgres}'),
  ('public.check_v22_acquisition_version(jsonb)','928297acf135449b495f4d7180dc8cbe','3284f2469fe277cc0bcd44ab60c8b32d','{postgres=X/postgres}')
 ) expected(signature, source_md5, definition_md5, acl) loop
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(entry.signature)
    and md5(p.prosrc)=entry.source_md5 and md5(pg_get_functiondef(p.oid))=entry.definition_md5
    and p.proacl::text is not distinct from entry.acl)
  then raise exception 'V23_BASELINE_MISMATCH: %', entry.signature; end if;
 end loop;
end $v23_guard$;


commit;
