alter table public.schools
  add column if not exists curriculum text not null default 'CBC';

alter table public.schools
  drop constraint if exists schools_curriculum_check;

alter table public.schools
  add constraint schools_curriculum_check
  check (curriculum in ('CBC','8-4-4','Cambridge','British','IB','American','Other'));

comment on column public.schools.curriculum is
  'Primary curriculum selected by the platform Super Admin for this school.';
