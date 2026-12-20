-- Expand only. No update to legacy pins, workflow, identity, charge or report rows.
-- The existing append-only receipt checksum covers the full evidence JSON,
-- including the signed eligibility and the distinct receipt_source attribute.
begin;
create function public.guard_automatic_branch() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  pin public.case_gbp_branch_confirmations;
  c public.client_cases;
  e jsonb;
  market jsonb;
  scope jsonb;
begin
  if tg_table_name='case_gbp_branch_confirmations' then
    pin:=new;
  else
    select * into strict pin from public.case_gbp_branch_confirmations
      where (id,user_id,case_id)=(new.confirmation_id,new.user_id,new.case_id);
  end if;
  e:=pin.evidence;
  if not (e ? 'receipt_source') then return new; end if;
  select * into strict c from public.client_cases
    where (id,user_id)=(pin.case_id,pin.user_id) and status='active' for no key update;
  if e->>'receipt_source' is distinct from 'automatic'
    or e->>'auto_policy' is distinct from 'unique_cid_domain_v1'
    or e->>'preflight_id' is distinct from pin.request_id::text
    or pin.operating_mode is not null or pin.customers_can_visit
    or e->>'branch_ref' is distinct from e#>>'{entity_keys,cid}'
    or coalesce(e->>'branch_ref','') !~ '^[1-9][0-9]{0,19}$'
    or e->>'domain' is distinct from c.normalized_domain
    or lower(substring(e->>'gbp_website_url' from '(?i)^https?://(?:www\.)?([^/:?#]+)')) is distinct from c.normalized_domain
    or e->>'public_gbp_url' is distinct from c.business_identity->>'public_gbp_url'
    or (e->>'expires_at')::timestamptz <= clock_timestamp()
    or pin.confirmation_checksum is distinct from public.v22_review_hash(jsonb_build_object(
      'evidence',e,'reason',pin.reason,'operating_mode',pin.operating_mode,'customers_can_visit',pin.customers_can_visit))
    then raise exception 'GBP_BRANCH_CONFLICT'; end if;
  market:=e->'auto_market';
  foreach scope in array array[c.target_market,c.business_identity->'primary_location'] loop
    if nullif(market->>'country_code','') is null or market->>'country_code' is distinct from scope->>'country_code'
      or lower(market->>'region') is distinct from lower(scope->>'region')
      or lower(market->>'city') is distinct from lower(scope->>'city')
      or (market->>'city' is null and lower(market->>'display_name') is distinct from lower(scope->>'display_name'))
    then raise exception 'GBP_BRANCH_CONFLICT'; end if;
  end loop;
  -- Never displace an explicit decision. Acquisition can keep its original A3 pin.
  if exists(select 1 from public.case_business_identity_versions where case_id=c.id and user_id=c.user_id)
    or exists(select 1 from public.case_gbp_branch_confirmations where case_id=c.id and user_id=c.user_id
      and (not (evidence ? 'receipt_source') or revision>pin.revision))
    then raise exception 'GBP_BRANCH_CONFLICT'; end if;
  return new;
end $$;
create trigger automatic_receipt_guard before insert on public.case_gbp_branch_confirmations
  for each row execute function public.guard_automatic_branch();
create trigger automatic_reservation_guard before insert on public.prospect_gbp_branch_bindings
  for each row execute function public.guard_automatic_branch();

create function public.v26_branch_source(p_user_id uuid,p_case_id uuid,p_id uuid) returns text
language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(evidence->>'receipt_source','manual') from public.case_gbp_branch_confirmations
    where (user_id,case_id,id)=(p_user_id,p_case_id,p_id)
  union all select 'manual' from public.case_business_identity_versions
    where (user_id,case_id,id)=(p_user_id,p_case_id,p_id)
$$;
revoke all on function public.guard_automatic_branch(),public.v26_branch_source(uuid,uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.v26_branch_source(uuid,uuid,uuid) to service_role;
commit;
