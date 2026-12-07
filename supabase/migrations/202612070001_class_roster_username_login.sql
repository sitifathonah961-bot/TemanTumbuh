-- TemanTumbuh: class roster + student username accounts
-- Additive migration: preserves existing profiles, progress, chat, evaluations and Auth users.
-- Run in Supabase SQL Editor after backing up the project.

begin;

create table if not exists public.tt_classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  class_name text not null,
  grade_level text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tt_classes_name_per_teacher unique (teacher_id, class_name),
  constraint tt_classes_name_not_blank check (length(trim(class_name)) between 1 and 40)
);

alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists class_id uuid;
alter table public.profiles add column if not exists must_change_password boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_class_id_fkey'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_class_id_fkey
      foreign key (class_id) references public.tt_classes(id) on delete set null;
  end if;
end $$;

create unique index if not exists profiles_username_ci_unique
  on public.profiles (lower(trim(username)))
  where username is not null and trim(username) <> '';

create index if not exists profiles_teacher_class_idx
  on public.profiles (teacher_id, class_id)
  where role = 'siswa';

create index if not exists tt_classes_teacher_idx
  on public.tt_classes (teacher_id, is_active);

create table if not exists public.tt_student_import_batches (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  class_id uuid references public.tt_classes(id) on delete set null,
  file_name text,
  total_rows integer not null default 0,
  created_count integer not null default 0,
  failed_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.tt_classes enable row level security;
alter table public.tt_student_import_batches enable row level security;

drop policy if exists "Teachers manage own classes" on public.tt_classes;
create policy "Teachers manage own classes"
on public.tt_classes for all to authenticated
using (
  teacher_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'guru'
      and p.approval_status = 'approved'
      and coalesce(p.account_status, 'active') = 'active'
  )
)
with check (
  teacher_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'guru'
      and p.approval_status = 'approved'
      and coalesce(p.account_status, 'active') = 'active'
  )
);

drop policy if exists "Teachers view own import history" on public.tt_student_import_batches;
create policy "Teachers view own import history"
on public.tt_student_import_batches for select to authenticated
using (teacher_id = (select auth.uid()));

grant select, insert, update, delete on public.tt_classes to authenticated;
grant select on public.tt_student_import_batches to authenticated;

-- Students must not change their assigned teacher, class or username from the browser.
-- Their existing profile name-edit workflow remains allowed.
create or replace function public.tt_protect_student_roster_fields()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() = old.id and old.role = 'siswa' then
    if new.teacher_id is distinct from old.teacher_id
       or new.class_id is distinct from old.class_id
       or lower(coalesce(new.username,'')) is distinct from lower(coalesce(old.username,'')) then
      raise exception 'Data kelas, Guru BK, dan username hanya dapat diubah oleh pengelola akun.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tt_protect_student_roster_fields on public.profiles;
create trigger tt_protect_student_roster_fields
before update on public.profiles
for each row execute function public.tt_protect_student_roster_fields();

-- Lookup is intentionally narrow: it returns only the synthetic Auth email alias.
-- Password verification remains Supabase Auth's responsibility in the browser.
create or replace function public.tt_student_login_alias(p_username text)
returns text
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select lower(trim(p.username)) || '@students.temantumbuh.invalid'
  from public.profiles p
  where p.role = 'siswa'
    and lower(trim(p.username)) = lower(trim(p_username))
    and coalesce(p.account_status, 'active') = 'active'
  limit 1;
$$;

revoke all on function public.tt_student_login_alias(text) from public;
grant execute on function public.tt_student_login_alias(text) to anon, authenticated;

-- Admin-only roster overview for the existing admin dashboard.
create or replace function public.admin_get_class_roster()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare v_result jsonb;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ) then
    raise exception 'Akses ditolak: hanya admin.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'class_name', c.class_name, 'grade_level', c.grade_level,
        'teacher_id', c.teacher_id, 'teacher_name', t.full_name,
        'student_count', (select count(*) from public.profiles s where s.class_id = c.id and s.role = 'siswa')
      ) order by t.full_name, c.class_name)
      from public.tt_classes c
      join public.profiles t on t.id = c.teacher_id
    ), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'full_name', s.full_name, 'username', s.username,
        'class_id', s.class_id, 'class_name', c.class_name,
        'teacher_id', s.teacher_id, 'teacher_name', t.full_name,
        'created_at', s.created_at
      ) order by t.full_name, c.class_name, s.full_name)
      from public.profiles s
      left join public.tt_classes c on c.id = s.class_id
      left join public.profiles t on t.id = s.teacher_id
      where s.role = 'siswa'
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.admin_get_class_roster() from public;
grant execute on function public.admin_get_class_roster() to authenticated;

commit;
