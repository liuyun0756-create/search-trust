-- Only a never-used release may be removed. Otherwise stop new writes and retain pinned reads.
begin;
lock table public.delivery_presentations,public.delivery_brand_profiles in access exclusive mode;
do $$ begin
 if exists(select from public.delivery_presentations) or exists(select from public.delivery_brand_profiles)
 then raise exception 'PRESENTATION_ROLLBACK_HAS_DATA'; end if;
end $$;
drop trigger require_delivery_successor on public.report_content_revisions;
drop function public.check_delivery_successor();
drop function public.save_client_presentation(uuid,uuid,uuid,jsonb,uuid,jsonb,text,boolean);
drop table public.delivery_presentations,public.delivery_brand_profiles;
commit;
