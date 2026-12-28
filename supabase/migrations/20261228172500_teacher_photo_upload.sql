-- Teacher passport photo storage and profile photo synchronization.
alter table public.teacher_invites add column if not exists photo_url text;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('teacher-photos','teacher-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists teacher_photos_school_read on storage.objects;
create policy teacher_photos_school_read on storage.objects for select to authenticated
using(bucket_id='teacher-photos' and private.can_access_school(((storage.foldername(name))[1])::uuid));
drop policy if exists teacher_photos_school_upload on storage.objects;
create policy teacher_photos_school_upload on storage.objects for insert to authenticated
with check(bucket_id='teacher-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid));
drop policy if exists teacher_photos_school_update on storage.objects;
create policy teacher_photos_school_update on storage.objects for update to authenticated
using(bucket_id='teacher-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid))
with check(bucket_id='teacher-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid));
drop policy if exists teacher_photos_school_delete on storage.objects;
create policy teacher_photos_school_delete on storage.objects for delete to authenticated
using(bucket_id='teacher-photos' and private.can_manage_school(((storage.foldername(name))[1])::uuid));

create or replace function private.schoolconnect_accept_teacher_invite()
returns trigger language plpgsql security definer set search_path=''
as $$
declare invite public.teacher_invites%rowtype;
begin
 if new.role <> 'parent' or new.school_id is not null or new.active is not true or coalesce(new.email,'')='' then return new; end if;
 select * into invite from public.teacher_invites i
 where lower(i.email)=lower(new.email) and i.accepted_teacher_id is null
 order by i.created_at desc limit 1;
 if invite.id is null then return new; end if;
 update public.profiles set role='teacher',school_id=invite.school_id,
  full_name=coalesce(nullif(trim(new.full_name),''),invite.full_name),
  phone=coalesce(nullif(trim(new.phone),''),invite.phone),
  avatar_url=coalesce(invite.photo_url,avatar_url) where id=new.id;
 update public.teacher_invites set accepted_teacher_id=new.id,accepted_at=coalesce(accepted_at,now()) where id=invite.id;
 return new;
end;
$$;
