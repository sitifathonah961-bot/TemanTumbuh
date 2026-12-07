-- Allow an authenticated student to clear only their own first-login password flag.
-- The actual password remains managed by Supabase Auth; no plaintext password is stored.
create or replace function public.tt_student_complete_password_change()
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sesi login tidak valid.' using errcode = '42501';
  end if;

  update public.profiles
     set must_change_password = false
   where id = auth.uid()
     and role = 'siswa';

  if not found then
    raise exception 'Profil siswa tidak ditemukan.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.tt_student_complete_password_change() from public;
grant execute on function public.tt_student_complete_password_change() to authenticated;
