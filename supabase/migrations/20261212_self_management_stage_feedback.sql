-- TemanTumbuh: feedback Guru BK pada setiap tahap Self-Management
create table if not exists public.tt_self_management_stage_feedback (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 teacher_id uuid not null references public.profiles(id) on delete cascade,
 stage_id text not null check(stage_id in ('monitoring','goal','planning','implementation','evaluation')),
 feedback text not null,
 recommended_steps jsonb not null default '[]'::jsonb,
 created_at timestamptz not null default now(),
 constraint tt_sm_stage_feedback_distinct check(student_id <> teacher_id)
);
create index if not exists tt_sm_stage_feedback_student_created_idx on public.tt_self_management_stage_feedback(student_id,created_at desc);
create index if not exists tt_sm_stage_feedback_teacher_created_idx on public.tt_self_management_stage_feedback(teacher_id,created_at desc);
alter table public.tt_self_management_stage_feedback enable row level security;

create or replace function public.tt_is_teacher_for_stage_feedback(p_student_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$
 select exists(
  select 1 from public.profiles t
  join public.profiles s on s.teacher_id=t.id
  where t.id=(select auth.uid()) and t.role='guru' and t.approval_status='approved'
    and s.id=p_student_id and s.role='siswa'
 );
$$;
revoke all on function public.tt_is_teacher_for_stage_feedback(uuid) from public;
grant execute on function public.tt_is_teacher_for_stage_feedback(uuid) to authenticated;

drop policy if exists "student reads own stage feedback" on public.tt_self_management_stage_feedback;
create policy "student reads own stage feedback" on public.tt_self_management_stage_feedback
 for select to authenticated using(student_id=(select auth.uid()));

drop policy if exists "linked teacher reads stage feedback" on public.tt_self_management_stage_feedback;
create policy "linked teacher reads stage feedback" on public.tt_self_management_stage_feedback
 for select to authenticated using(teacher_id=(select auth.uid()) and public.tt_is_teacher_for_stage_feedback(student_id));

drop policy if exists "linked teacher inserts stage feedback" on public.tt_self_management_stage_feedback;
create policy "linked teacher inserts stage feedback" on public.tt_self_management_stage_feedback
 for insert to authenticated with check(teacher_id=(select auth.uid()) and public.tt_is_teacher_for_stage_feedback(student_id));

-- Feedback is append-only from the app; no student update/delete policy is granted.
