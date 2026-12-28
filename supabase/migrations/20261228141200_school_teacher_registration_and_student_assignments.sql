-- Register school teachers by email and link them to individual students.
-- A teacher activates the invitation by creating a SchoolConnect account with the same email.
create table if not exists public.teacher_invites (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 email text not null,
 full_name text not null,
 phone text,
 created_by uuid not null references public.profiles(id),
 accepted_teacher_id uuid references public.profiles(id) on delete set null,
 accepted_at timestamptz,
 created_at timestamptz not null default now()
);
create unique index if not exists teacher_invites_school_email_unique
 on public.teacher_invites(school_id, lower(email));
alter table public.teacher_invites enable row level security;
drop policy if exists teacher_invites_school_manage on public.teacher_invites;
create policy teacher_invites_school_manage on public.teacher_invites
 for all to authenticated using (private.can_manage_school(school_id))
 with check (private.can_manage_school(school_id));
grant select, insert, update, delete on public.teacher_invites to authenticated;

create table if not exists public.student_teacher_assignments (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 teacher_id uuid not null references public.profiles(id) on delete cascade,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 constraint student_teacher_assignments_unique unique(school_id, student_id, teacher_id)
);
create index if not exists student_teacher_assignments_teacher_idx on public.student_teacher_assignments(teacher_id, school_id);
create index if not exists student_teacher_assignments_student_idx on public.student_teacher_assignments(student_id, school_id);
alter table public.student_teacher_assignments enable row level security;
drop policy if exists student_teacher_assignments_school_manage on public.student_teacher_assignments;
create policy student_teacher_assignments_school_manage on public.student_teacher_assignments
 for all to authenticated using (private.can_manage_school(school_id))
 with check (
  private.can_manage_school(school_id)
  and exists(select 1 from public.students s where s.id=student_id and s.school_id=school_id)
  and exists(select 1 from public.profiles t where t.id=teacher_id and t.school_id=school_id and t.role='teacher' and t.active)
 );
drop policy if exists student_teacher_assignments_teacher_read on public.student_teacher_assignments;
create policy student_teacher_assignments_teacher_read on public.student_teacher_assignments
 for select to authenticated using (teacher_id=(select private.current_profile_id()));
grant select, insert, update, delete on public.student_teacher_assignments to authenticated;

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
  phone=coalesce(nullif(trim(new.phone),''),invite.phone) where id=new.id;
 update public.teacher_invites set accepted_teacher_id=new.id,accepted_at=coalesce(accepted_at,now()) where id=invite.id;
 return new;
end;
$$;
drop trigger if exists schoolconnect_teacher_invite_after_profile on public.profiles;
create trigger schoolconnect_teacher_invite_after_profile
 after insert or update of email,role,active on public.profiles
 for each row execute function private.schoolconnect_accept_teacher_invite();

create or replace function private.can_access_student(target_student uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select exists(select 1 from public.students s where s.id=target_student and (
  private.is_super_admin()
  or exists(select 1 from public.profiles p where p.id=(select private.current_profile_id()) and p.active and p.school_id=s.school_id and p.role in ('school_admin','bursar'))
  or exists(select 1 from public.student_guardians g where g.student_id=s.id and g.parent_id=(select private.current_profile_id()))
  or exists(select 1 from public.teacher_assignments ta join public.profiles p on p.id=ta.teacher_id where ta.class_id=s.class_id and p.id=(select private.current_profile_id()) and p.active and p.role='teacher')
  or exists(select 1 from public.student_teacher_assignments a join public.profiles p on p.id=a.teacher_id where a.student_id=s.id and p.id=(select private.current_profile_id()) and p.active and p.role='teacher')
 ));
$function$;
