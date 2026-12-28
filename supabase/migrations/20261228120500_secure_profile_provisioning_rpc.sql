create or replace function private.schoolconnect_ensure_firebase_profile(p_full_name text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  claims jsonb := auth.jwt(); firebase_sub text; user_email text;
  display_name text; profile_row public.profiles%rowtype; is_first_user boolean;
begin
  if claims->>'iss' <> 'https://securetoken.google.com/schoolconnect-kenya'
     or claims->>'aud' <> 'schoolconnect-kenya' then
    raise exception 'A verified SchoolConnect Firebase sign-in is required';
  end if;
  firebase_sub := claims->>'sub';
  user_email := lower(coalesce(claims->>'email',''));
  display_name := coalesce(nullif(trim(p_full_name),''), nullif(split_part(user_email,'@',1),''), 'SchoolConnect user');
  if firebase_sub is null or firebase_sub = '' or user_email = '' then
    raise exception 'Firebase user ID and email are required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('schoolconnect-kenya-first-admin'));
  select * into profile_row from public.profiles where firebase_uid = firebase_sub limit 1;
  if profile_row.id is null then
    select not exists(select 1 from public.profiles) into is_first_user;
    insert into public.profiles(id,firebase_uid,role,full_name,active)
    values(gen_random_uuid(),firebase_sub,case when is_first_user then 'super_admin' else 'parent' end,display_name,true)
    returning * into profile_row;
  end if;
  return jsonb_build_object('id',profile_row.id,'role',profile_row.role,'full_name',profile_row.full_name,'school_id',profile_row.school_id,'active',profile_row.active);
end;
$$;
revoke all on function private.schoolconnect_ensure_firebase_profile(text) from public;
grant execute on function private.schoolconnect_ensure_firebase_profile(text) to anon, authenticated;

create or replace function public.schoolconnect_ensure_firebase_profile(p_full_name text default null)
returns jsonb language sql security invoker set search_path = ''
as $$
  select private.schoolconnect_ensure_firebase_profile(p_full_name);
$$;
revoke all on function public.schoolconnect_ensure_firebase_profile(text) from public;
grant execute on function public.schoolconnect_ensure_firebase_profile(text) to anon, authenticated;
