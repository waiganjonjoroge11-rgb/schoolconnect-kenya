-- SchoolConnect Kenya: student registration, guardian invitations, private photos and fee ledger.
alter table public.profiles add column if not exists email text;
update public.profiles p set email=u.email from auth.users u where u.id=p.id and p.email is null;

create table if not exists public.student_guardian_invites (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 parent_email text not null,
 relationship text,
 created_by uuid not null,
 accepted_parent_id uuid references public.profiles(id) on delete set null,
 accepted_at timestamptz,
 created_at timestamptz not null default now()
);
create unique index if not exists student_guardian_invites_unique_email on public.student_guardian_invites(school_id,student_id,lower(parent_email));
create unique index if not exists student_guardians_student_parent_unique on public.student_guardians(student_id,parent_id);
alter table public.student_guardian_invites enable row level security;
drop policy if exists student_guardian_invites_school_manage on public.student_guardian_invites;
create policy student_guardian_invites_school_manage on public.student_guardian_invites for all to anon,authenticated using(private.can_manage_school(school_id)) with check(private.can_manage_school(school_id));
grant select,insert,update,delete on public.student_guardian_invites to anon,authenticated;

create or replace function private.schoolconnect_sync_profile_email()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.email is null or new.email='' then select u.email into new.email from auth.users u where u.id=new.id; end if;
 return new;
end; $$;
drop trigger if exists schoolconnect_profile_email_before on public.profiles;
create trigger schoolconnect_profile_email_before before insert or update of email on public.profiles for each row execute function private.schoolconnect_sync_profile_email();

create or replace function private.schoolconnect_accept_guardian_invites()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.role='parent' and new.email is not null and new.active then
  insert into public.student_guardians(school_id,student_id,parent_id,relationship,is_primary)
  select i.school_id,i.student_id,new.id,i.relationship,false from public.student_guardian_invites i
  where lower(i.parent_email)=lower(new.email) on conflict(student_id,parent_id) do nothing;
  update public.student_guardian_invites i set accepted_parent_id=new.id,accepted_at=coalesce(i.accepted_at,now())
  where lower(i.parent_email)=lower(new.email);
 end if;
 return new;
end; $$;
drop trigger if exists schoolconnect_parent_invites_after on public.profiles;
create trigger schoolconnect_parent_invites_after after insert or update of email,role,active on public.profiles for each row execute function private.schoolconnect_accept_guardian_invites();

-- Support both the legacy Firebase bridge and the current Supabase email/password login.
create or replace function private.schoolconnect_ensure_firebase_profile(p_full_name text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare claims jsonb:=auth.jwt(); firebase_sub text; user_email text; display_name text; profile_row public.profiles%rowtype; first_user boolean; user_id uuid;
begin
 user_email:=lower(coalesce(claims->>'email',''));
 display_name:=coalesce(nullif(trim(p_full_name),''),nullif(claims->'user_metadata'->>'full_name',''),nullif(split_part(user_email,'@',1),''),'SchoolConnect user');
 if claims->>'iss'='https://securetoken.google.com/schoolconnect-kenya' and claims->>'aud'='schoolconnect-kenya' then
  firebase_sub:=claims->>'sub'; if firebase_sub is null or firebase_sub='' or user_email='' then raise exception 'Firebase user ID and email are required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('schoolconnect-kenya-first-admin'));
  select * into profile_row from public.profiles where firebase_uid=firebase_sub limit 1;
  if profile_row.id is null then
   select not exists(select 1 from public.profiles) into first_user;
   insert into public.profiles(id,firebase_uid,email,role,full_name,active) values(gen_random_uuid(),firebase_sub,user_email,case when first_user then 'super_admin' else 'parent' end,display_name,true) returning * into profile_row;
  else update public.profiles set email=user_email where id=profile_row.id returning * into profile_row; end if;
 elsif auth.uid() is not null and user_email<>'' then
  user_id:=auth.uid(); perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('schoolconnect-kenya-first-admin'));
  select * into profile_row from public.profiles where id=user_id limit 1;
  if profile_row.id is null then
   select not exists(select 1 from public.profiles) into first_user;
   insert into public.profiles(id,email,role,full_name,active) values(user_id,user_email,case when first_user then 'super_admin' else 'parent' end,display_name,true) returning * into profile_row;
  else update public.profiles set email=user_email,full_name=coalesce(nullif(full_name,''),display_name) where id=user_id returning * into profile_row; end if;
 else raise exception 'A verified SchoolConnect sign-in is required';
 end if;
 return jsonb_build_object('id',profile_row.id,'role',profile_row.role,'full_name',profile_row.full_name,'school_id',profile_row.school_id,'active',profile_row.active);
end; $$;

create or replace function public.schoolconnect_ensure_firebase_profile(p_full_name text default null)
returns jsonb language sql security invoker set search_path=''
as $$ select private.schoolconnect_ensure_firebase_profile(p_full_name); $$;
revoke all on function public.schoolconnect_ensure_firebase_profile(text) from public;
grant execute on function public.schoolconnect_ensure_firebase_profile(text) to anon,authenticated;
grant usage on schema private to anon,authenticated;
grant execute on function private.schoolconnect_ensure_firebase_profile(text) to anon,authenticated;

drop policy if exists school_record_verified_payment on public.fee_payments;
create policy school_record_verified_payment on public.fee_payments for insert to anon,authenticated
with check(private.can_manage_school(school_id) and status='verified' and verified_by=private.current_profile_id());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('student-photos','student-photos',false,3145728,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=3145728,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists student_photos_read_linked_school on storage.objects;
create policy student_photos_read_linked_school on storage.objects for select to authenticated
using(bucket_id='student-photos' and private.can_access_school(((storage.foldername(name))[1])::uuid));
drop policy if exists student_photos_school_upload on storage.objects;
create policy student_photos_school_upload on storage.objects for insert to authenticated
with check(bucket_id='student-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid));
drop policy if exists student_photos_school_update on storage.objects;
create policy student_photos_school_update on storage.objects for update to authenticated
using(bucket_id='student-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid))
with check(bucket_id='student-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid));
drop policy if exists student_photos_school_delete on storage.objects;
create policy student_photos_school_delete on storage.objects for delete to authenticated
using(bucket_id='student-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid));
