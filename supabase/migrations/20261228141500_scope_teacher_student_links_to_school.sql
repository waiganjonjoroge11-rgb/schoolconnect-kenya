drop policy if exists student_teacher_assignments_school_manage on public.student_teacher_assignments;
create policy student_teacher_assignments_school_manage on public.student_teacher_assignments
 for all to authenticated
 using (private.can_manage_school(school_id))
 with check (
  private.can_manage_school(school_id)
  and exists(select 1 from public.students s where s.id=student_id and s.school_id=student_teacher_assignments.school_id)
  and exists(select 1 from public.profiles t where t.id=teacher_id and t.school_id=student_teacher_assignments.school_id and t.role='teacher' and t.active)
 );