create table if not exists public.homework (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 teacher_id uuid not null references public.profiles(id) on delete cascade,
 class_id uuid not null references public.classes(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 160),
 subject text not null check(length(trim(subject)) between 1 and 120),
 instructions text not null check(length(trim(instructions)) between 1 and 5000),
 due_date date not null,
 status text not null default 'draft' check(status in ('draft','published')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists homework_school_class_status_due_idx on public.homework(school_id,class_id,status,due_date);
create index if not exists homework_teacher_created_idx on public.homework(teacher_id,created_at desc);
alter table public.homework enable row level security;
revoke all on table public.homework from anon, authenticated;
grant select,insert,update,delete on table public.homework to authenticated;
drop policy if exists homework_select on public.homework;
drop policy if exists homework_insert on public.homework;
drop policy if exists homework_update on public.homework;
drop policy if exists homework_delete on public.homework;
create policy homework_select on public.homework for select to authenticated using (
 private.can_manage_school(school_id)
 or (teacher_id=private.current_profile_id() and exists(
  select 1 from public.profiles p where p.id=private.current_profile_id()
   and p.school_id=homework.school_id and p.role='teacher' and p.active
 ))
 or (status='published' and exists(
  select 1 from public.student_guardians sg join public.students st on st.id=sg.student_id
  where sg.parent_id=private.current_profile_id() and st.school_id=homework.school_id
   and st.class_id=homework.class_id and st.active
 ))
);
create policy homework_insert on public.homework for insert to authenticated with check (
 teacher_id=private.current_profile_id()
 and exists(select 1 from public.profiles p where p.id=private.current_profile_id()
  and p.school_id=homework.school_id and p.role='teacher' and p.active)
 and exists(select 1 from public.classes c where c.id=homework.class_id and c.school_id=homework.school_id)
);
create policy homework_update on public.homework for update to authenticated using (
 private.can_manage_school(school_id) or (teacher_id=private.current_profile_id() and exists(
  select 1 from public.profiles p where p.id=private.current_profile_id()
   and p.school_id=homework.school_id and p.role='teacher' and p.active
 ))
) with check (
 private.can_manage_school(school_id) or (teacher_id=private.current_profile_id() and exists(
  select 1 from public.profiles p where p.id=private.current_profile_id()
   and p.school_id=homework.school_id and p.role='teacher' and p.active
 ))
);
create policy homework_delete on public.homework for delete to authenticated using (
 private.can_manage_school(school_id) or (teacher_id=private.current_profile_id() and exists(
  select 1 from public.profiles p where p.id=private.current_profile_id()
   and p.school_id=homework.school_id and p.role='teacher' and p.active
 ))
);
