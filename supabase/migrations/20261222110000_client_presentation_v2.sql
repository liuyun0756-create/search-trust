-- Validate the entire edit stream (hidden rows included) and require its
-- visible projection to equal the canonical document. No customer data writes.
create function public.check_client_presentation_v2(doc jsonb, edits jsonb)
returns void language plpgsql immutable set search_path='' as $body$
declare
 b jsonb:=doc->'brand'; item jsonb; k text; t jsonb; n int; i int;
 ord int; prev int:=0; jobs int:=0; seen text[]:='{}'; visible jsonb:='[]';
 contact boolean; limits int[];
begin
 if jsonb_typeof(doc) is distinct from 'object' or doc-array['format','brand','blocks']<>'{}'
 or doc->>'format' is distinct from 'client_presentation_v2'
 or jsonb_typeof(b) is distinct from 'object' or jsonb_typeof(doc->'blocks') is distinct from 'array'
 or jsonb_typeof(edits) is distinct from 'object' or edits-array['items','technicalReviewed']<>'{}'
 or (edits?'technicalReviewed' and jsonb_typeof(edits->'technicalReviewed')<>'boolean')
 or jsonb_typeof(edits->'items') is distinct from 'array'
 or jsonb_array_length(edits->'items') not between 3 and 10
 or not (b ?& array['name','contact','signature','logo','person','email','phone','booking'])
 or b-array['name','contact','signature','logo','person','email','phone','booking']<>'{}'
 or exists(select from jsonb_each(b) where jsonb_typeof(value)<>'string'
     or (key<>'logo' and value#>>'{}' ~* '[<>]|search\s*trust'))
 or length(b->>'name')>100 or length(b->>'contact')>160 or length(b->>'signature')>240
 or length(b->>'person')>90 or length(b->>'email')>150 or length(b->>'phone')>32
 or length(b->>'booking')>350 or length(b->>'logo')>1400000
 or (b->>'logo'<>'' and b->>'logo' !~ '^data:image/png;base64,[a-zA-Z0-9+/]+=*$')
 or (b->>'email'<>'' and b->>'email' !~ '^[a-zA-Z0-9._%+''-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$')
 or (b->>'phone'<>'' and (b->>'phone' !~ '^[+()0-9 .-]+$' or length(regexp_replace(b->>'phone','[^0-9]','','g'))<5))
 or (b->>'booking'<>'' and b->>'booking' !~* '^https://[a-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]\\]*)?$')
 then raise exception 'PRESENTATION_INVALID';end if;
 contact:=concat(b->>'booking',b->>'email',b->>'phone')<>'';
 for item in select value from jsonb_array_elements(edits->'items') loop
  t:=item->'text'; k:=item->>'id';
  if jsonb_typeof(item)<>'object' or item-array['id','hidden','text']<>'{}'
   or jsonb_typeof(item->'id') is distinct from 'string' or k=any(seen)
   or jsonb_typeof(item->'hidden') is distinct from 'boolean'
   or jsonb_typeof(t) is distinct from 'array'
   or exists(select from jsonb_array_elements(t) where jsonb_typeof(value)<>'string'
     or length(value#>>'{}')>1200 or value#>>'{}' ~* '[<>]|search\s*trust|/payload/|source_refs|snapshot_id')
  then raise exception 'PRESENTATION_INVALID';end if;
  seen:=array_append(seen,k);
  if k ~ '^issue:[a-z0-9_]{1,100}$' then k:='issue';jobs:=jobs+1;end if;
  ord:=array_position(array['masthead','title','lead','maps','contact','issue','ranks','reviews'],k);
  if ord is null or ord<prev or jobs>3 then raise exception 'PRESENTATION_INVALID';end if;
  prev:=ord;n:=jsonb_array_length(t);
  limits:=case k when 'masthead' then array[240,240,40] when 'title' then array[170]
   when 'lead' then array[320] when 'contact' then array[65,170] when 'issue' then array[120,300,175,35,35] end;
  if limits is not null then
   if n<>cardinality(limits) then raise exception 'PRESENTATION_INVALID';end if;
   for i in 1..n loop
    if length(t->>(i-1))>limits[i] or (btrim(t->>(i-1))='' and not ((k='issue' and i>3) or (k='masthead' and i=2)))
    then raise exception 'PRESENTATION_INVALID';end if;
   end loop;
  elsif k='maps' then
   if n not between 7 and 77 or (n-2)%5<>0 or t->>0='' or t->>1='' then raise exception 'PRESENTATION_INVALID';end if;
   for i in 2..n-1 by 5 loop
    if t->>i not in ('row','you','gap','absent') or t->>(i+1) !~ '^[1-9][0-9]{0,3}$'
     or t->>(i+3) !~ '^([0-4]\.[0-9]|5\.0)?$' or t->>(i+4) !~ '^([0-9]{1,3}(,[0-9]{3})*)?$'
     or (t->>i in ('you','absent') and i<>n-5)
     or (t->>i in ('gap','absent') and concat(t->>(i+2),t->>(i+3),t->>(i+4))<>'')
    then raise exception 'PRESENTATION_INVALID';end if;
   end loop;
   if t->>(n-5) not in ('you','absent') then raise exception 'PRESENTATION_INVALID';end if;
  elsif k='ranks' then
   if n not between 7 and 70 or n%7<>0 then raise exception 'PRESENTATION_INVALID';end if;
   for i in 0..n-1 by 7 loop
    if t->>i='' or t->>(i+1)='' or exists(select from generate_series(i+2,i+4) j
        where t->>j !~ '^((#|Not in top )[1-9][0-9]{0,3}|—|Not assessed)$')
     or (t->>(i+5)='')<>(t->>(i+6)='') or t->>(i+6) !~ '^([1-9][0-9]{0,3})?$'
    then raise exception 'PRESENTATION_INVALID';end if;
   end loop;
  elsif k='reviews' then
   if n not between 4 and 13 or (n-1)%3<>0 then raise exception 'PRESENTATION_INVALID';end if;
   for i in 1..n-1 by 3 loop
    if t->>i='' or t->>(i+1) !~ '^(0|[1-9][0-9]{0,8})$' or t->>(i+2) not in ('at least','exact')
    then raise exception 'PRESENTATION_INVALID';end if;
   end loop;
  end if;
  if item->>'hidden'='false' and (k<>'contact' or contact) then
   visible:=visible||jsonb_build_array(jsonb_build_object('kind',k,'text',t));
  end if;
 end loop;
 if not (seen @> array['masthead','title','contact']) or visible='[]' or visible is distinct from doc->'blocks'
 then raise exception 'PRESENTATION_INVALID';end if;
end $body$;
revoke all on function public.check_client_presentation_v2(jsonb,jsonb) from public,anon,authenticated,service_role;
do $migration$
declare
 f regprocedure:='public.save_client_presentation(uuid,uuid,uuid,jsonb,uuid,jsonb,text,boolean)'::regprocedure;
 acl text:='{postgres=X/postgres,service_role=X/postgres}';
begin
 if not exists(select from pg_proc where oid=f and proacl::text=acl
   and md5(prosrc)='88c51d0ac41c59608f3b5b070fde50bc' and md5(pg_get_functiondef(oid))='0197204f5df772258730fee651b6a1ca')
 then raise exception 'PRESENTATION_BASELINE_MISMATCH';end if;
 execute replace(replace(pg_get_functiondef(f),$swap$if doc->>'format' is distinct from 'client_presentation_v1'$swap$,$swap$if doc->>'format'='client_presentation_v2' then
    perform public.check_client_presentation_v2(doc,p_edits);
 elsif doc->>'format' is distinct from 'client_presentation_v1'$swap$),
   'do update set brand=excluded.brand','do update set brand=public.delivery_brand_profiles.brand||excluded.brand');
 if not exists(select from pg_proc where oid=f and proacl::text=acl
   and md5(prosrc)='fad04577c7bd99e9a27c465c4f17e813' and md5(pg_get_functiondef(oid))='125ee48547fd4b92d37fcf9d1966a0fb')
 then raise exception 'PRESENTATION_TARGET_MISMATCH';end if;
end $migration$;
