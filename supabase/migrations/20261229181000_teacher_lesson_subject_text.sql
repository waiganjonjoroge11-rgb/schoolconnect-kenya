-- Let teachers enter a subject name even before the school has built a subjects directory.
alter table public.teacher_lesson_plans alter column class_id drop not null;
alter table public.teacher_lesson_plans alter column subject_id drop not null;
alter table public.teacher_lesson_plans add column if not exists subject_name text;
update public.teacher_lesson_plans lp set subject_name=s.name
from public.subjects s where lp.subject_id=s.id and lp.subject_name is null;
update public.teacher_lesson_plans set subject_name='Subject' where subject_name is null;
alter table public.teacher_lesson_plans alter column subject_name set not null;
drop policy if exists teacher_lesson_plans_write on public.teacher_lesson_plans;
create policy teacher_lesson_plans_write on public.teacher_lesson_plans
 for all to authenticated using (
  private.can_manage_school(school_id)
  or (teacher_id=private.current_profile_id() and exists(
   select 1 from public.profiles p where p.id=private.current_profile_id()
    and p.school_id=teacher_lesson_plans.school_id and p.role='teacher' and p.active
  ))
 ) with check (
  private.can_manage_school(school_id)
  or (teacher_id=private.current_profile_id() and exists(
   select 1 from public.profiles p where p.id=private.current_profile_id()
    and p.school_id=teacher_lesson_plans.school_id and p.role='teacher' and p.active
  ) and (class_id is null or exists(select 1 from public.classes c
    where c.id=teacher_lesson_plans.class_id and c.school_id=teacher_lesson_plans.school_id))
    and (subject_id is null or exists(select 1 from public.subjects s
    where s.id=teacher_lesson_plans.subject_id and s.school_id=teacher_lesson_plans.school_id))
  )
 );
