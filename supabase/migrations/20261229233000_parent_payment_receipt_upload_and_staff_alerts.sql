insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('parent-payment-receipts','parent-payment-receipts',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists parent_upload_payment_receipts on storage.objects;
create policy parent_upload_payment_receipts on storage.objects
for insert to authenticated
with check (
 bucket_id='parent-payment-receipts'
 and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
 and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
 and exists (
  select 1 from public.students s
  join public.student_guardians g on g.student_id=s.id
  where s.school_id=((storage.foldername(name))[1])::uuid
    and s.id=((storage.foldername(name))[2])::uuid
    and g.parent_id=private.current_profile_id()
 )
);

drop policy if exists read_school_payment_receipts on storage.objects;
create policy read_school_payment_receipts on storage.objects
for select to authenticated
using (
 bucket_id='parent-payment-receipts'
 and (
  exists (
   select 1 from public.students s
   where s.school_id=((storage.foldername(name))[1])::uuid
     and s.id=((storage.foldername(name))[2])::uuid
     and private.can_manage_school(s.school_id)
  )
  or exists (
   select 1 from public.student_guardians g
   where g.student_id=((storage.foldername(name))[2])::uuid
     and g.parent_id=private.current_profile_id()
  )
 )
);

create or replace function private.notify_school_of_parent_payment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_student_name text; v_parent_name text; v_invoice text;
begin
 if new.status <> 'submitted' then return new; end if;
 select s.full_name into v_student_name from public.students s where s.id=new.student_id;
 select p.full_name into v_parent_name from public.profiles p where p.id=new.submitted_by;
 select i.invoice_number into v_invoice from public.fee_invoices i where i.id=new.invoice_id;
 insert into public.notifications(school_id,recipient_id,title,body,notification_type,related_student_id)
 select new.school_id,p.id,'Parent payment submitted',
  coalesce(v_parent_name,'A parent') || ' submitted KSh ' || to_char(new.amount,'FM999,999,990.00') ||
  ' for ' || coalesce(v_student_name,'a student') ||
  case when v_invoice is null then '' else ' (Invoice ' || v_invoice || ')' end ||
  '. Please review the payment and attached receipt.',
  'fee_payment_submitted',new.student_id
 from public.profiles p
 where p.school_id=new.school_id and p.active=true and p.role in ('school_admin','bursar');
 return new;
end;
$$;
drop trigger if exists notify_school_of_parent_payment on public.fee_payments;
create trigger notify_school_of_parent_payment after insert on public.fee_payments
for each row execute function private.notify_school_of_parent_payment();
revoke all on function private.notify_school_of_parent_payment() from public, anon, authenticated;