-- TemanTumbuh: repair student-teacher linking, student progress access, and chat RLS.
-- Safe to run more than once. Does not delete profiles, student data, or chat messages.
begin;

-- Ensure helper state is available even when only this repair migration is applied.
alter table public.profiles add column if not exists account_status text not null default 'active';
create or replace function public.tt_is_active_approved_teacher(p_teacher_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
 select exists(
  select 1 from public.profiles p
  where p.id=p_teacher_id
    and p.role='guru'
    and p.approval_status='approved'
    and coalesce(p.account_status,'active')='active'
 );
$$;
revoke all on function public.tt_is_active_approved_teacher(uuid) from public;
grant execute on function public.tt_is_active_approved_teacher(uuid) to authenticated;

-- Give every Guru BK a unique invite code, including all teachers registered in the future.
create or replace function public.tt_assign_teacher_invite_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 v_candidate text;
begin
 if new.role='guru' then
  if coalesce(btrim(new.invite_code),'')='' or exists(
   select 1 from public.profiles p
   where p.role='guru'
     and p.id is distinct from new.id
     and upper(btrim(coalesce(p.invite_code,'')))=upper(btrim(coalesce(new.invite_code,'')))
  ) then
   loop
    v_candidate:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
    exit when not exists(
     select 1 from public.profiles p
     where p.role='guru'
       and upper(btrim(coalesce(p.invite_code,'')))=v_candidate
       and p.id is distinct from new.id
    );
   end loop;
   new.invite_code:=v_candidate;
  end if;
 end if;
 return new;
end;
$$;

drop trigger if exists tt_assign_teacher_invite_code on public.profiles;
create trigger tt_assign_teacher_invite_code
before insert or update of role, invite_code on public.profiles
for each row execute function public.tt_assign_teacher_invite_code();

-- Backfill missing or duplicate invite codes on existing Guru BK accounts.
update public.profiles
set invite_code=invite_code
where role='guru';

create unique index if not exists profiles_unique_teacher_invite_code_idx
on public.profiles(upper(btrim(invite_code)))
where role='guru' and invite_code is not null and btrim(invite_code)<>'';

-- Keep profiles readable by their owner and by the active counselor linked to a student.
drop policy if exists "Users and their counselors can view profiles" on public.profiles;
drop policy if exists "Users and their active counselors can view profiles" on public.profiles;
create policy "Users and their active counselors can view profiles"
on public.profiles for select to authenticated
using (
 id=(select auth.uid())
 or (
  teacher_id=(select auth.uid())
  and public.tt_is_active_approved_teacher((select auth.uid()))
 )
);

-- Ensure the private chat table exists without replacing existing messages.
create table if not exists public.tt_chat_messages (
 id uuid primary key default gen_random_uuid(),
 teacher_id uuid not null references public.profiles(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 message text not null check (char_length(trim(message)) between 1 and 3000),
 created_at timestamptz not null default now(),
 context_category text,
 read_at timestamptz
);

-- Keep student-owned progress readable/writable by the student. Approved linked teachers
-- can read the same data for mentoring, but cannot modify it.
alter table public.student_data enable row level security;
drop policy if exists "Students manage their own data" on public.student_data;
create policy "Students manage their own data"
on public.student_data for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists "Approved counselors can view linked student data" on public.student_data;
drop policy if exists "Active approved counselors can view linked student data" on public.student_data;
create policy "Active approved counselors can view linked student data"
on public.student_data for select to authenticated
using (
 exists (
  select 1 from public.profiles s
  where s.id = student_data.owner_id
    and s.teacher_id = (select auth.uid())
    and s.role = 'siswa'
 )
 and public.tt_is_active_approved_teacher((select auth.uid()))
);

grant select, insert, update on public.student_data to authenticated;
create index if not exists student_data_owner_category_idx
on public.student_data(owner_id, category);

-- New versioned RPC avoids relying on the shape/return type of any older join RPC.
create or replace function public.tt_join_teacher_by_code_v2(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
 v_user_id uuid := auth.uid();
 v_user_role text;
 v_current_teacher_id uuid;
 v_teacher_id uuid;
 v_teacher_name text;
 v_match_count integer;
begin
 if v_user_id is null then
  raise exception 'Silakan masuk terlebih dahulu.' using errcode='28000';
 end if;
 select p.role, p.teacher_id
 into v_user_role, v_current_teacher_id
 from public.profiles p
 where p.id = v_user_id
 for update;
 if not found or v_user_role <> 'siswa' then
  raise exception 'Hanya akun siswa yang dapat menggunakan kode Guru BK.' using errcode='42501';
 end if;
 if coalesce(trim(p_invite_code),'') = '' then
  raise exception 'Kode undangan Guru BK wajib diisi.' using errcode='22023';
 end if;

 select count(*) into v_match_count
 from public.profiles p
 where p.role='guru'
   and p.approval_status='approved'
   and coalesce(p.account_status,'active')='active'
   and upper(trim(p.invite_code))=upper(trim(p_invite_code));
 if v_match_count = 0 then
  raise exception 'Kode Guru BK tidak ditemukan atau akun Guru BK belum aktif/disetujui.' using errcode='P0002';
 elsif v_match_count > 1 then
  raise exception 'Kode undangan duplikat. Hubungi Admin untuk memperbaiki kode Guru BK.' using errcode='23505';
 end if;

 select p.id,p.full_name into v_teacher_id,v_teacher_name
 from public.profiles p
 where p.role='guru'
   and p.approval_status='approved'
   and coalesce(p.account_status,'active')='active'
   and upper(trim(p.invite_code))=upper(trim(p_invite_code))
 limit 1;

 if v_current_teacher_id is not null and v_current_teacher_id <> v_teacher_id then
  raise exception 'Akun siswa sudah terhubung dengan Guru BK lain. Hubungi Admin bila perlu pemindahan.' using errcode='23514';
 end if;

 update public.profiles
 set teacher_id=v_teacher_id
 where id=v_user_id and role='siswa'
   and (teacher_id is null or teacher_id=v_teacher_id);

 return jsonb_build_object('teacher_id',v_teacher_id,'teacher_name',v_teacher_name,'linked',true);
end;
$$;

revoke all on function public.tt_join_teacher_by_code_v2(text) from public;
grant execute on function public.tt_join_teacher_by_code_v2(text) to authenticated;

-- Return the linked teacher's public name without weakening profile RLS.
create or replace function public.tt_get_my_teacher_info_v2()
returns table(id uuid, full_name text)
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
 select t.id,t.full_name
 from public.profiles s
 join public.profiles t on t.id=s.teacher_id
 where s.id=auth.uid()
   and s.role='siswa'
   and t.role='guru'
   and t.approval_status='approved'
   and coalesce(t.account_status,'active')='active'
 limit 1;
$$;
revoke all on function public.tt_get_my_teacher_info_v2() from public;
grant execute on function public.tt_get_my_teacher_info_v2() to authenticated;

-- Chat: both participants may read; students and active linked teachers may send.
alter table public.tt_chat_messages add column if not exists context_category text;
alter table public.tt_chat_messages add column if not exists read_at timestamptz;
alter table public.tt_chat_messages enable row level security;

drop policy if exists "tt chat participants can read" on public.tt_chat_messages;
create policy "tt chat participants can read"
on public.tt_chat_messages for select to authenticated
using (
 auth.uid()=student_id
 or (
  auth.uid()=teacher_id
  and public.tt_is_active_approved_teacher(teacher_id)
  and exists (
   select 1 from public.profiles s
   where s.id=student_id and s.role='siswa' and s.teacher_id=teacher_id
  )
 )
);

drop policy if exists "tt chat participants can send" on public.tt_chat_messages;
create policy "tt chat participants can send"
on public.tt_chat_messages for insert to authenticated
with check (
 sender_id=auth.uid()
 and exists (
  select 1 from public.profiles s
  where s.id=student_id and s.role='siswa' and s.teacher_id=teacher_id
 )
 and (
  auth.uid()=student_id
  or (auth.uid()=teacher_id and public.tt_is_active_approved_teacher(teacher_id))
 )
);

drop policy if exists "tt chat recipient can mark read" on public.tt_chat_messages;
create policy "tt chat recipient can mark read"
on public.tt_chat_messages for update to authenticated
using (
 (auth.uid()=student_id and sender_id=teacher_id and read_at is null)
 or (
  auth.uid()=teacher_id and sender_id=student_id and read_at is null
  and public.tt_is_active_approved_teacher(teacher_id)
 )
)
with check (
 auth.uid()=student_id
 or (auth.uid()=teacher_id and public.tt_is_active_approved_teacher(teacher_id))
);

grant select, insert, update on public.tt_chat_messages to authenticated;
create index if not exists tt_chat_pair_created_idx
on public.tt_chat_messages(teacher_id,student_id,created_at);

commit;
