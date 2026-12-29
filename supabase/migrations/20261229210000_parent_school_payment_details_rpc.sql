-- Allow a signed-in parent to read only payment instructions for schools
-- attended by children linked to that parent's profile.
create or replace function public.schoolconnect_parent_payment_details()
returns table (
  id uuid,
  name text,
  payment_method text,
  payment_account_name text,
  payment_account_number text,
  payment_account_reference text,
  payment_instructions text
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct s.id, s.name, s.payment_method, s.payment_account_name,
         s.payment_account_number, s.payment_account_reference, s.payment_instructions
  from public.schools s
  join public.student_guardians sg on sg.school_id = s.id
  join public.profiles p on p.id = sg.parent_id
  where p.id = auth.uid()
    and p.role = 'parent'
    and p.active = true
  order by s.name;
$$;
revoke all on function public.schoolconnect_parent_payment_details() from public;
grant execute on function public.schoolconnect_parent_payment_details() to authenticated;
