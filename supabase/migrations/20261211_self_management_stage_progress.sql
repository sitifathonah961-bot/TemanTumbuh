-- TemanTumbuh: cloud sync for the five self-management learning stages.
-- Run this migration in Supabase SQL Editor after the self-contract migration.
create table if not exists public.tt_self_management_stage_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  stage_id text not null check (stage_id in ('monitoring','goal','planning','implementation','evaluation')),
  note text not null default '',
  is_completed boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint tt_self_management_stage_progress_unique unique (student_id, stage_id),
  constraint tt_self_management_stage_progress_distinct check (student_id <> teacher_id)
);

create index if not exists tt_sm_stage_teacher_updated_idx
  on public.tt_self_management_stage_progress(teacher_id, updated_at desc);
create index if not exists tt_sm_stage_student_updated_idx
  on public.tt_self_management_stage_progress(student_id, updated_at desc);

alter table public.tt_self_management_stage_progress enable row level security;

-- SECURITY DEFINER checks avoid profiles RLS hiding the linked account relationship.
create or replace function public.tt_can_write_self_stage(p_teacher_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles s
    join public.profiles t on t.id = s.teacher_id
    where s.id = (select auth.uid())
      and s.role = 'siswa'
      and t.id = p_teacher_id
      and t.role = 'guru'
      and t.approval_status = 'approved'
  );
$$;

create or replace function public.tt_is_teacher_for_self_stage(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles t
    join public.profiles s on s.teacher_id = t.id
    where t.id = (select auth.uid())
      and t.role = 'guru'
      and t.approval_status = 'approved'
      and s.id = p_student_id
      and s.role = 'siswa'
  );
$$;

revoke all on function public.tt_can_write_self_stage(uuid) from public;
revoke all on function public.tt_is_teacher_for_self_stage(uuid) from public;
grant execute on function public.tt_can_write_self_stage(uuid) to authenticated;
grant execute on function public.tt_is_teacher_for_self_stage(uuid) to authenticated;

drop policy if exists "student reads own stage progress" on public.tt_self_management_stage_progress;
create policy "student reads own stage progress"
on public.tt_self_management_stage_progress for select to authenticated
using (student_id = (select auth.uid()));

drop policy if exists "linked approved teacher reads student stage progress" on public.tt_self_management_stage_progress;
create policy "linked approved teacher reads student stage progress"
on public.tt_self_management_stage_progress for select to authenticated
using (public.tt_is_teacher_for_self_stage(student_id));

drop policy if exists "student inserts own stage progress" on public.tt_self_management_stage_progress;
create policy "student inserts own stage progress"
on public.tt_self_management_stage_progress for insert to authenticated
with check (
  student_id = (select auth.uid())
  and public.tt_can_write_self_stage(teacher_id)
);

drop policy if exists "student updates own stage progress" on public.tt_self_management_stage_progress;
create policy "student updates own stage progress"
on public.tt_self_management_stage_progress for update to authenticated
using (student_id = (select auth.uid()))
with check (
  student_id = (select auth.uid())
  and public.tt_can_write_self_stage(teacher_id)
);

-- No delete policy: progress history is not removed through the client.
