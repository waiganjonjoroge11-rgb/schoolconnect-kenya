create table if not exists public.attendance_records (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 attendance_date date not null default current_date,
 status text not null check (status in ('present','absent','late','excused')),
 notes text,
 recorded_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 unique(student_id, attendance_date)
);
create table if not exists public.assessment_results (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 student_id uuid not null references public.students(id) on delete cascade,
 subject_id uuid references public.subjects(id) on delete set null,
 assessment_name text not null,
 score numeric(8,2) not null check(score >= 0),
 max_score numeric(8,2) not null check(max_score > 0 and score <= max_score),
 assessment_date date not null default current_date,
 entered_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create index if not exists attendance_school_date_idx on public.attendance_records(school_id,attendance_date);
create index if not exists assessment_school_student_idx on public.assessment_results(school_id,student_id,assessment_date desc);
alter table public.attendance_records enable row level security;
alter table public.assessment_results enable row level security;
drop policy if exists attendance_teacher_read on public.attendance_records;
drop policy if exists attendance_staff_write on public.attendance_records;
create policy attendance_teacher_read on public.attendance_records for select using (private.can_access_student(student_id));
create policy attendance_staff_write on public.attendance_records for all using (
 private.can_manage_school(school_id) or (
  exists(select 1 from public.profiles p where p.id=private.current_profile_id() and p.role='teacher' and p.school_id=attendance_records.school_id and p.active)
  and private.can_access_student(student_id)
)) with check (
 private.can_manage_school(school_id) or (
  recorded_by=private.current_profile_id()
  and exists(select 1 from public.profiles p where p.id=private.current_profile_id() and p.role='teacher' and p.school_id=attendance_records.school_id and p.active)
  and private.can_access_student(student_id)
));
drop policy if exists assessment_teacher_read on public.assessment_results;
drop policy if exists assessment_staff_write on public.assessment_results;
create policy assessment_teacher_read on public.assessment_results for select using (private.can_access_student(student_id));
create policy assessment_staff_write on public.assessment_results for all using (
 private.can_manage_school(school_id) or (
  exists(select 1 from public.profiles p where p.id=private.current_profile_id() and p.role='teacher' and p.school_id=assessment_results.school_id and p.active)
  and private.can_access_student(student_id)
)) with check (
 private.can_manage_school(school_id) or (
  entered_by=private.current_profile_id()
  and exists(select 1 from public.profiles p where p.id=private.current_profile_id() and p.role='teacher' and p.school_id=assessment_results.school_id and p.active)
  and private.can_access_student(student_id)
));
