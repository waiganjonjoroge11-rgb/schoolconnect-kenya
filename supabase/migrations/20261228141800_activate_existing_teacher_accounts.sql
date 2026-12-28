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
   phone=coalesce(nullif(trim(phone),''),new.phone)
  where id=teacher.id;
  update public.teacher_invites set accepted_teacher_id=teacher.id,accepted_at=coalesce(accepted_at,now())
  where id=new.id;
 end if;
 return new;
end;
$$;
drop trigger if exists schoolconnect_existing_teacher_invite on public.teacher_invites;
create trigger schoolconnect_existing_teacher_invite
 after insert or update of email,school_id on public.teacher_invites
 for each row execute function private.schoolconnect_promote_existing_teacher_invite();