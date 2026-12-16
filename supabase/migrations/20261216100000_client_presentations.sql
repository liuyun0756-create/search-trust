-- Delivery only. No analysis/report version or existing function changes.
begin;
create table public.delivery_brand_profiles(
 user_id uuid primary key references public.users(id) on delete cascade,
 brand jsonb not null check(jsonb_typeof(brand)='object' and octet_length(brand::text)<=1500000)
);
create table public.delivery_presentations(
 revision_id uuid primary key references public.report_content_revisions(id) on delete cascade,
 user_id uuid not null references public.users(id) on delete cascade,
 request_id uuid not null,
 request_hash text not null,
 source_checksum text not null,
 edits jsonb not null check(jsonb_typeof(edits)='object' and octet_length(edits::text)<=100000),
 document jsonb not null check(jsonb_typeof(document)='object' and octet_length(document::text)<=1800000),
 document_digest text not null,
 unique(user_id,request_id)
);
-- Logos are private, re-encoded PNG bytes in the snapshot, never mutable URLs.
alter table public.delivery_presentations enable row level security;
alter table public.delivery_brand_profiles enable row level security;
revoke all on public.delivery_presentations,public.delivery_brand_profiles from public,anon,authenticated,service_role;
grant select on public.delivery_presentations,public.delivery_brand_profiles to service_role;
create trigger protect_delivery_presentation before update or delete on public.delivery_presentations
 for each row execute function public.reject_v22_capability_mutation();

-- An older tab cannot append a legacy-only row after the first presentation.
create function public.check_delivery_successor() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.report_content_revisions r join public.delivery_presentations d on d.revision_id=r.id
           where r.report_id=new.report_id and r.revision<new.revision)
 and not exists(select from public.delivery_presentations where revision_id=new.id)
 then raise exception 'PRESENTATION_REQUIRED'; end if;
 return null;
end $$;
revoke all on function public.check_delivery_successor() from public,anon,authenticated,service_role;
create constraint trigger require_delivery_successor after insert on public.report_content_revisions
 deferrable initially deferred for each row execute function public.check_delivery_successor();

create function public.save_client_presentation(
 p_user_id uuid,p_case_id uuid,p_report_id uuid,p_content jsonb,p_request_id uuid,
 p_edits jsonb,p_canonical text,p_default boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.report_content_revisions; prior public.delivery_presentations;
 doc jsonb; digest text; fingerprint text;
begin
 if p_request_id is null or p_canonical is null or octet_length(p_canonical)>1800000
    or p_edits is null or p_default is null then raise exception 'PRESENTATION_INVALID'; end if;
 doc:=p_canonical::jsonb;
 if doc->>'format' is distinct from 'client_presentation_v1'
    or doc-array['format','brand','blocks']<>'{}'::jsonb
    or jsonb_typeof(doc->'brand') is distinct from 'object'
    or jsonb_typeof(doc->'blocks') is distinct from 'array'
    or jsonb_array_length(doc->'blocks') not between 1 and 50 then
    raise exception 'PRESENTATION_INVALID'; end if;
 perform 1 from public.capability_report_versions where (id,user_id,case_id)=(p_report_id,p_user_id,p_case_id)
    and schema_version='2.2.19' and payload->>'customer_narrative' is not null
    and payload_checksum=p_content->>'source_checksum' for update;
 if not found then raise exception 'CAPABILITY_REPORT_NOT_FOUND'; end if;
 digest:='sha256:'||encode(sha256(convert_to(p_canonical,'UTF8')),'hex');
 fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_report_id,p_content,p_edits,digest,p_default)::text,'UTF8')),'hex');
 select * into prior from public.delivery_presentations where user_id=p_user_id and request_id=p_request_id;
 if found then
   if prior.request_hash<>fingerprint then raise exception 'PRESENTATION_CONFLICT'; end if;
   return prior.revision_id;
 end if;
 if (select coalesce(max(revision),0) from public.report_content_revisions where report_id=p_report_id)
    is distinct from (p_content->>'expected_revision')::integer then raise exception 'PRESENTATION_CONFLICT'; end if;
 r:=public.save_v22_completed_report_revision(p_user_id,p_case_id,p_report_id,p_content);
 insert into public.delivery_presentations values
   (r.id,p_user_id,p_request_id,fingerprint,p_content->>'source_checksum',p_edits,doc,digest);
 if p_default then
   insert into public.delivery_brand_profiles values (p_user_id,doc->'brand')
   on conflict(user_id) do update set brand=excluded.brand;
 end if;
 return r.id;
end $$;
revoke all on function public.save_client_presentation(uuid,uuid,uuid,jsonb,uuid,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function public.save_client_presentation(uuid,uuid,uuid,jsonb,uuid,jsonb,text,boolean) to service_role;
commit;
