create or replace function private.schoolconnect_ensure_firebase_profile(p_full_name text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  claims jsonb := auth.jwt();
  firebase_sub text;
  user_email text;
  display_name text;
  profile_row public.profiles%rowtype;
  has_super_admin boolean;
  is_verified_owner boolean;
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
  is_verified_owner := user_email = 'waiganjoinfinix@gmail.com' and claims->>'email_verified' = 'true';
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('schoolconnect-kenya-first-admin'));
  select exists(select 1 from public.profiles where role='super_admin' and active) into has_super_admin;
  select * into profile_row from public.profiles where firebase_uid = firebase_sub limit 1;
  if profile_row.id is null then
    insert into public.profiles(id,firebase_uid,role,full_name,active)
    values(gen_random_uuid(),firebase_sub,
      case when is_verified_owner and not has_super_admin then 'super_admin' else 'parent' end,
      display_name,true)
    returning * into profile_row;
  elsif is_verified_owner and not has_super_admin then
    update public.profiles set role='super_admin', active=true
    where id=profile_row.id returning * into profile_row;
  end if;
  return jsonb_build_object('id',profile_row.id,'role',profile_row.role,'full_name',profile_row.full_name,'school_id',profile_row.school_id,'active',profile_row.active);
end;
$$;
