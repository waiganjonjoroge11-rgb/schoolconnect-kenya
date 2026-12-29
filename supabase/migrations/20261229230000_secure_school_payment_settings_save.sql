create or replace function private.schoolconnect_save_school_payment_settings(
  p_school_id uuid,
  p_payment_method text,
  p_payment_account_name text default null,
  p_payment_account_number text default null,
  p_payment_account_reference text default null,
  p_payment_instructions text default null
)
returns table (
  id uuid,
  name text,
  payment_method text,
  payment_account_name text,
  payment_account_number text,
  payment_account_reference text,
  payment_instructions text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to save school payment settings.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.active = true
      and p.role in ('school_admin','super_admin')
      and p.school_id = p_school_id
  ) then
    raise exception 'Only the administrator of this school can change its payment settings.';
  end if;

  if p_payment_method not in (
    'M-Pesa PayBill','M-Pesa Till Number','M-Pesa Send Money',
    'Bank transfer','Cash at school','Other'
  ) then
    raise exception 'Choose a valid school payment method.';
  end if;

  if p_payment_method = 'M-Pesa PayBill'
     and (coalesce(trim(p_payment_account_number),'') = ''
       or coalesce(trim(p_payment_account_reference),'') = '') then
    raise exception 'Enter both the PayBill number and account number/reference.';
  end if;

  return query
  update public.schools s
  set payment_method = p_payment_method,
      payment_account_name = nullif(trim(p_payment_account_name),''),
      payment_account_number = nullif(trim(p_payment_account_number),''),
      payment_account_reference = case
        when p_payment_method = 'M-Pesa PayBill' then nullif(trim(p_payment_account_reference),'')
        else null
      end,
      payment_instructions = nullif(trim(p_payment_instructions),'')
  where s.id = p_school_id
  returning s.id,s.name,s.payment_method,s.payment_account_name,
            s.payment_account_number,s.payment_account_reference,s.payment_instructions;

  if not found then
    raise exception 'The selected school record was not found. Nothing was saved.';
  end if;
end;
$$;

revoke all on function private.schoolconnect_save_school_payment_settings(uuid,text,text,text,text,text) from public, anon;
grant execute on function private.schoolconnect_save_school_payment_settings(uuid,text,text,text,text,text) to authenticated;

create or replace function public.schoolconnect_save_school_payment_settings(
  p_school_id uuid,
  p_payment_method text,
  p_payment_account_name text default null,
  p_payment_account_number text default null,
  p_payment_account_reference text default null,
  p_payment_instructions text default null
)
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
security invoker
set search_path = ''
as $$
  select * from private.schoolconnect_save_school_payment_settings(
    p_school_id,p_payment_method,p_payment_account_name,
    p_payment_account_number,p_payment_account_reference,p_payment_instructions
  );
$$;

revoke all on function public.schoolconnect_save_school_payment_settings(uuid,text,text,text,text,text) from public, anon;
grant execute on function public.schoolconnect_save_school_payment_settings(uuid,text,text,text,text,text) to authenticated;