do $migration$
declare
 f regprocedure:='public.save_client_presentation(uuid,uuid,uuid,jsonb,uuid,jsonb,text,boolean)'::regprocedure;
 acl text:='{postgres=X/postgres,service_role=X/postgres}';
begin
 if not exists(select from pg_proc where oid=f and proacl::text=acl
   and md5(prosrc)='fad04577c7bd99e9a27c465c4f17e813' and md5(pg_get_functiondef(oid))='125ee48547fd4b92d37fcf9d1966a0fb')
 then raise exception 'PRESENTATION_BASELINE_MISMATCH';end if;
 execute replace(replace(pg_get_functiondef(f),$swap$if doc->>'format'='client_presentation_v2' then
    perform public.check_client_presentation_v2(doc,p_edits);
 elsif doc->>'format' is distinct from 'client_presentation_v1'$swap$,$swap$if doc->>'format' is distinct from 'client_presentation_v1'$swap$),
   'do update set brand=public.delivery_brand_profiles.brand||excluded.brand','do update set brand=excluded.brand');
 if not exists(select from pg_proc where oid=f and proacl::text=acl
   and md5(prosrc)='88c51d0ac41c59608f3b5b070fde50bc' and md5(pg_get_functiondef(oid))='0197204f5df772258730fee651b6a1ca')
 then raise exception 'PRESENTATION_TARGET_MISMATCH';end if;
end $migration$;
drop function public.check_client_presentation_v2(jsonb,jsonb);
