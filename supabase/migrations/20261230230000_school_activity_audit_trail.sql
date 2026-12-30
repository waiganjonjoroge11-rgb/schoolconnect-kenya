create table if not exists public.school_activity_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  actor_role text not null check (actor_role in ('teacher','student')),
  action text not null check (action in ('page_view','opened','played','submitted','created','updated','deleted','interacted')),
  target_type text not null default 'workspace',
  target_label text not null,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists school_activity_logs_school_time_idx on public.school_activity_logs (school_id, occurred_at desc);
create index if not exists school_activity_logs_actor_time_idx on public.school_activity_logs (actor_id, occurred_at desc);
alter table public.school_activity_logs enable row level security;
revoke all on table public.school_activity_logs from anon, authenticated;
grant select, insert on table public.school_activity_logs to authenticated;
drop policy if exists "Teachers and students can record their own school activity" on public.school_activity_logs;
create policy "Teachers and students can record their own school activity"
on public.school_activity_logs for insert to authenticated
with check (
  actor_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid())
    and p.school_id = school_activity_logs.school_id and p.role = school_activity_logs.actor_role
    and p.role in ('teacher','student') and p.active = true)
);
drop policy if exists "School admins can view their school's activity" on public.school_activity_logs;
create policy "School admins can view their school's activity"
on public.school_activity_logs for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid())
  and p.school_id = school_activity_logs.school_id and p.role = 'school_admin' and p.active = true));
