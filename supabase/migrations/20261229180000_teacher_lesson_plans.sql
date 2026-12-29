-- Teacher-owned lesson plans, scoped to each school and assigned teacher.
create table if not exists public.teacher_lesson_plans (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 teacher_id uuid not null references public.profiles(id) on delete cascade,
 class_id uuid not null references public.classes(id) on delete cascade,
 subject_id uuid not null references public.subjects(id) on delete cascade,
 lesson_date date not null,
 start_time time without time zone not null,
 end_time time without time zone not null,
 topic text,
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint teacher_lesson_plan_time_valid check(end_time > start_time)
);
create index if not exists teacher_lesson_plans_teacher_date_idx
 on public.teacher_lesson_plans(teacher_id, lesson_date, start_time);
alter table public.teacher_lesson_plans enable row level security;
revoke all on table public.teacher_lesson_plans from anon;
grant select, insert, update, delete on table public.teacher_lesson_plans to authenticated;
drop policy if exists teacher_lesson_plans_read on public.teacher_lesson_plans;
drop policy if exists teacher_lesson_plans_write on public.teacher_lesson_plans;
create policy teacher_lesson_plans_read on public.teacher_lesson_plans
 for select to authenticated using (
  private.can_manage_school(school_id)
  or (teacher_id=private.current_profile_id() and exists(
   select 1 from public.profiles p where p.id=private.current_profile_id()
    and p.school_id=teacher_lesson_plans.school_id and p.role='teacher' and p.active
  ))
 );
create policy teacher_lesson_plans_write on public.teacher_lesson_plans
 for all to authenticated using (
  private.can_manage_school(school_id)
  or (teacher_id=private.current_profile_id() and exists(
   select 1 from public.profiles p where p.id=private.current_profile_id()
    and p.school_id=teacher_lesson_plans.school_id and p.role='teacher' and p.active
  ))
 ) with check (
  (teacher_id=private.current_profile_id() and exists(
   select 1 from public.profiles p where p.id=private.current_profile_id()
    and p.school_id=teacher_lesson_plans.school_id and p.role='teacher' and p.active
  ) and exists(select 1 from public.teacher_assignments ta
    where ta.teacher_id=teacher_lesson_plans.teacher_id
     and ta.class_id=teacher_lesson_plans.class_id
     and ta.subject_id=teacher_lesson_plans.subject_id
     and ta.school_id=teacher_lesson_plans.school_id
  ))
  or private.can_manage_school(school_id)
 );
grant select, insert, update, delete on public.teacher_lesson_plans to authenticated;
