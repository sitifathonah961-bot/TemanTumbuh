-- TemanTumbuh: self-management contract and counselor feedback
-- Run once in Supabase SQL Editor. Existing app tables/features are not modified.

create table if not exists public.tt_self_contracts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  title text not null default 'Kontrak Diri Belajar',
  goal text not null,
  reason text,
  start_date date,
  target_date date,
  commitment text,
  action_steps jsonb not null default '[]'::jsonb,
  status text not null default 'submitted'
    check (status in ('draft','submitted','reviewed','completed')),
  student_reflection text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tt_self_contracts_student_teacher_check check (student_id <> teacher_id)
);

create index if not exists tt_self_contracts_student_created_idx
  on public.tt_self_contracts(student_id, created_at desc);
create index if not exists tt_self_contracts_teacher_created_idx
  on public.tt_self_contracts(teacher_id, created_at desc);

create table if not exists public.tt_self_management_feedback (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.tt_self_contracts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  feedback text not null,
  recommended_steps jsonb not null default '[]'::jsonb,
  next_review_date date,
  created_at timestamptz not null default now()
);

create index if not exists tt_self_feedback_contract_idx
  on public.tt_self_management_feedback(contract_id, created_at desc);
create index if not exists tt_self_feedback_student_idx
  on public.tt_self_management_feedback(student_id, created_at desc);

create or replace function public.tt_self_contracts_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tt_self_contracts_updated_at on public.tt_self_contracts;
create trigger tt_self_contracts_updated_at
before update on public.tt_self_contracts
for each row execute function public.tt_self_contracts_touch_updated_at();

alter table public.tt_self_contracts enable row level security;
alter table public.tt_self_management_feedback enable row level security;

drop policy if exists "student reads own self contracts" on public.tt_self_contracts;
create policy "student reads own self contracts"
on public.tt_self_contracts for select to authenticated
using (public.tt_self_contracts.student_id = (select auth.uid()));

drop policy if exists "linked approved teacher reads self contracts" on public.tt_self_contracts;
create policy "linked approved teacher reads self contracts"
on public.tt_self_contracts for select to authenticated
using (
  public.tt_self_contracts.teacher_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'guru'
      and p.approval_status = 'approved'
  )
);

-- SECURITY DEFINER avoids profiles RLS hiding the linked teacher row
-- while still validating the student's own approved teacher relationship.
create or replace function public.tt_can_submit_self_contract(p_teacher_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $
  select exists (
    select 1
    from public.profiles s
    join public.profiles t on t.id = s.teacher_id
    where s.id = (select auth.uid())
      and s.role = 'siswa'
      and t.id = p_teacher_id
      and t.role = 'guru'
      and t.approval_status = 'approved'
  );
$;

revoke all on function public.tt_can_submit_self_contract(uuid) from public;
grant execute on function public.tt_can_submit_self_contract(uuid) to authenticated;

drop policy if exists "student creates own self contract" on public.tt_self_contracts;
create policy "student creates own self contract"
on public.tt_self_contracts for insert to authenticated
with check (
  public.tt_self_contracts.student_id = (select auth.uid())
  and public.tt_can_submit_self_contract(public.tt_self_contracts.teacher_id)
);

drop policy if exists "student updates own draft self contract" on public.tt_self_contracts;
create policy "student updates own draft self contract"
on public.tt_self_contracts for update to authenticated
using (public.tt_self_contracts.student_id = (select auth.uid()) and public.tt_self_contracts.status = 'draft')
with check (public.tt_self_contracts.student_id = (select auth.uid()) and public.tt_self_contracts.status = 'draft');

drop policy if exists "linked approved teacher updates self contract" on public.tt_self_contracts;
create policy "linked approved teacher updates self contract"
on public.tt_self_contracts for update to authenticated
using (
  public.tt_self_contracts.teacher_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'guru'
      and p.approval_status = 'approved'
  )
)
with check (public.tt_self_contracts.teacher_id = (select auth.uid()));

drop policy if exists "student reads own self management feedback" on public.tt_self_management_feedback;
create policy "student reads own self management feedback"
on public.tt_self_management_feedback for select to authenticated
using (public.tt_self_management_feedback.student_id = (select auth.uid()));

drop policy if exists "linked approved teacher reads self management feedback" on public.tt_self_management_feedback;
create policy "linked approved teacher reads self management feedback"
on public.tt_self_management_feedback for select to authenticated
using (
  public.tt_self_management_feedback.teacher_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'guru'
      and p.approval_status = 'approved'
  )
);

drop policy if exists "linked approved teacher sends self management feedback" on public.tt_self_management_feedback;
create policy "linked approved teacher sends self management feedback"
on public.tt_self_management_feedback for insert to authenticated
with check (
  public.tt_self_management_feedback.teacher_id = (select auth.uid())
  and exists (
    select 1
    from public.profiles t
    join public.profiles s on s.teacher_id = t.id
    join public.tt_self_contracts c
      on c.id = public.tt_self_management_feedback.contract_id
     and c.student_id = s.id
     and c.teacher_id = t.id
    where t.id = (select auth.uid())
      and t.role = 'guru'
      and t.approval_status = 'approved'
      and s.id = public.tt_self_management_feedback.student_id
      and s.role = 'siswa'
  )
);

-- No public/anon access. Access is restricted to the student and their approved linked counselor.
