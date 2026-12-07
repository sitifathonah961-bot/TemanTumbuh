-- Teacher-managed student account status.
-- Existing account_status is already used by student login lookup and teacher approval checks.
-- Preserve Auth users and every student_data/chat/evaluation record.
begin;

create or replace function public.tt_teacher_set_student_status(
  p_student_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sesi login tidak ditemukan.' using errcode = '42501';
  end if;

  if p_status not in ('active', 'inactive') then
    raise exception 'Status akun tidak valid.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles t
    where t.id = auth.uid()
      and t.role = 'guru'
      and t.approval_status = 'approved'
      and coalesce(t.account_status, 'active') = 'active'
  ) then
    raise exception 'Hanya Guru BK aktif yang disetujui yang dapat mengelola akun siswa.' using errcode = '42501';
  end if;

  update public.profiles s
     set account_status = p_status
   where s.id = p_student_id
     and s.role = 'siswa'
     and s.teacher_id = auth.uid();

  if not found then
    raise exception 'Siswa tidak ditemukan atau bukan siswa bimbingan Anda.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.tt_teacher_set_student_status(uuid, text) from public;
grant execute on function public.tt_teacher_set_student_status(uuid, text) to authenticated;

commit;
