
alter table public.profiles add column if not exists firebase_uid text;
alter table public.profiles drop constraint if exists profiles_id_fkey;
create unique index if not exists profiles_firebase_uid_uidx on public.profiles(firebase_uid) where firebase_uid is not null;

create or replace function private.current_profile_id()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare claims jsonb := auth.jwt(); firebase_sub text; result_id uuid;
begin
  if claims->>'iss' = 'https://securetoken.google.com/schoolconnect-kenya'
     and claims->>'aud' = 'schoolconnect-kenya' then
    firebase_sub := claims->>'sub';
    if firebase_sub is null or firebase_sub = '' then return null; end if;
    select p.id into result_id from public.profiles p
    where p.firebase_uid = firebase_sub and p.active limit 1;
    return result_id;
  end if;
  return auth.uid();
end;
$$;

create or replace function public.schoolconnect_ensure_firebase_profile(p_full_name text default null)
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

revoke all on function public.schoolconnect_ensure_firebase_profile(text) from public;
grant execute on function public.schoolconnect_ensure_firebase_profile(text) to anon, authenticated;
grant usage on schema private to anon, authenticated;
grant execute on function private.current_profile_id() to anon, authenticated;

create or replace function private.is_super_admin()
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists(select 1 from public.profiles p where p.id=(select private.current_profile_id()) and p.role='super_admin' and p.active);
$function$;

create or replace function private.can_access_school(target_school uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select private.is_super_admin()
    or exists(select 1 from public.profiles p where p.id=(select private.current_profile_id()) and p.active and p.school_id=target_school)
    or exists(select 1 from public.student_guardians g join public.students s on s.id=g.student_id where g.parent_id=(select private.current_profile_id()) and s.school_id=target_school);
$function$;

create or replace function private.can_access_student(target_student uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists(select 1 from public.students s where s.id=target_student and (
    private.is_super_admin()
    or exists(select 1 from public.profiles p where p.id=(select private.current_profile_id()) and p.active and p.school_id=s.school_id and p.role in ('school_admin','bursar'))
    or exists(select 1 from public.student_guardians g where g.student_id=s.id and g.parent_id=(select private.current_profile_id()))
    or exists(select 1 from public.teacher_assignments ta join public.profiles p on p.id=ta.teacher_id where ta.class_id=s.class_id and p.id=(select private.current_profile_id()) and p.active and p.role='teacher')
  ));
$function$;

create or replace function private.can_manage_school(target_school uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select private.is_super_admin()
    or exists(select 1 from public.profiles p where p.id=(select private.current_profile_id()) and p.active and p.school_id=target_school and p.role in ('school_admin','bursar'));
$function$;

create or replace function private.can_view_finances(target_student uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists(select 1 from public.students s where s.id=target_student and (
    private.is_super_admin()
    or exists(select 1 from public.profiles p where p.id=(select private.current_profile_id()) and p.active and p.school_id=s.school_id and p.role in ('school_admin','bursar'))
    or exists(select 1 from public.student_guardians g where g.student_id=s.id and g.parent_id=(select private.current_profile_id()))
  ));
$function$;

do $$
declare pol record; using_expr text; check_expr text;
begin
  for pol in select schemaname,tablename,policyname,qual,with_check from pg_policies
    where schemaname='public' and 'authenticated'=any(roles)
  loop
    using_expr := case when pol.qual is null then null else replace(pol.qual,'auth.uid()','private.current_profile_id()') end;
    check_expr := case when pol.with_check is null then null else replace(pol.with_check,'auth.uid()','private.current_profile_id()') end;
    execute format('alter policy %I on %I.%I to anon, authenticated',pol.policyname,pol.schemaname,pol.tablename);
    if using_expr is not null then execute format('alter policy %I on %I.%I using (%s)',pol.policyname,pol.schemaname,pol.tablename,using_expr); end if;
    if check_expr is not null then execute format('alter policy %I on %I.%I with check (%s)',pol.policyname,pol.schemaname,pol.tablename,check_expr); end if;
  end loop;
end $$;

grant select on public.profiles,public.schools to anon;
grant select,insert,update,delete on public.announcements,public.classes,public.direct_messages,public.emergency_alerts,public.fee_invoices,public.fee_payments,public.notifications,public.student_guardians,public.students,public.subjects,public.teacher_assignments to anon;
