-- Require school approval before a registered teacher account becomes active.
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
  phone=coalesce(nullif(trim(new.phone),''),invite.phone),active=false where id=new.id;
 update public.teacher_invites set accepted_teacher_id=new.id,accepted_at=coalesce(accepted_at,now()) where id=invite.id;
 return new;
end;
$$;

create or replace function private.schoolconnect_promote_existing_teacher_invite()
returns trigger language plpgsql security definer set search_path=''
as $$
declare teacher public.profiles%rowtype;
begin
 select * into teacher from public.profiles p
 where lower(p.email)=lower(new.email) and p.role='parent' and p.school_id is null and p.active
 order by p.created_at asc limit 1;
 if teacher.id is not null then
  update public.profiles set role='teacher',school_id=new.school_id,
   full_name=coalesce(nullif(trim(full_name),''),new.full_name),
   phone=coalesce(nullif(trim(phone),''),new.phone),active=false
  where id=teacher.id;
  update public.teacher_invites set accepted_teacher_id=teacher.id,accepted_at=coalesce(accepted_at,now())
  where id=new.id;
 end if;
 return new;
end;
$$;

-- Existing teacher accounts also wait for explicit school approval.
update public.profiles set active=false where role='teacher' and active=true;

create or replace function public.schoolconnect_set_teacher_active(
 target_teacher_id uuid,
 make_active boolean
) returns void
language plpgsql security definer set search_path=''
as $$
declare school_to_manage uuid;
begin
 select school_id into school_to_manage from public.profiles
 where id=target_teacher_id and role='teacher';
 if school_to_manage is null or not private.can_manage_school(school_to_manage) then
  raise exception 'You are not allowed to approve teachers for this school';
 end if;
 update public.profiles set active=make_active
 where id=target_teacher_id and role='teacher' and school_id=school_to_manage;
end;
$$;
revoke all on function public.schoolconnect_set_teacher_active(uuid,boolean) from public;
grant execute on function public.schoolconnect_set_teacher_active(uuid,boolean) to authenticated;

drop trigger if exists schoolconnect_teacher_invite_after_profile on public.profiles;
create trigger schoolconnect_teacher_invite_after_profile
 after insert or update of email,role,active on public.profiles
 for each row execute function private.schoolconnect_accept_teacher_invite();

drop trigger if exists schoolconnect_promote_existing_teacher_invite on public.teacher_invites;
create trigger schoolconnect_promote_existing_teacher_invite
 after insert on public.teacher_invites
 for each row execute function private.schoolconnect_promote_existing_teacher_invite();
