-- TemanTumbuh: explicitly scope chat access to the linked student-teacher pair.
-- Additive and safe to rerun. Existing messages are preserved.
begin;

alter table public.tt_chat_messages enable row level security;

drop policy if exists "tt chat participants can read" on public.tt_chat_messages;
create policy "tt chat participants can read"
on public.tt_chat_messages
for select to authenticated
using (
  (
    auth.uid() = tt_chat_messages.student_id
    and exists (
      select 1
      from public.profiles s
      where s.id = tt_chat_messages.student_id
        and s.role = 'siswa'
        and s.teacher_id = tt_chat_messages.teacher_id
    )
  )
  or
  (
    auth.uid() = tt_chat_messages.teacher_id
    and exists (
      select 1
      from public.profiles t
      where t.id = auth.uid()
        and t.role = 'guru'
        and t.approval_status = 'approved'
        and coalesce(t.account_status, 'active') = 'active'
    )
    and exists (
      select 1
      from public.profiles s
      where s.id = tt_chat_messages.student_id
        and s.role = 'siswa'
        and s.teacher_id = tt_chat_messages.teacher_id
    )
  )
);

drop policy if exists "tt chat participants can send" on public.tt_chat_messages;
create policy "tt chat participants can send"
on public.tt_chat_messages
for insert to authenticated
with check (
  sender_id = auth.uid()
  and char_length(trim(message)) between 1 and 3000
  and exists (
    select 1
    from public.profiles s
    where s.id = tt_chat_messages.student_id
      and s.role = 'siswa'
      and s.teacher_id = tt_chat_messages.teacher_id
  )
  and (
    auth.uid() = tt_chat_messages.student_id
    or
    (
      auth.uid() = tt_chat_messages.teacher_id
      and exists (
        select 1
        from public.profiles t
        where t.id = auth.uid()
          and t.role = 'guru'
          and t.approval_status = 'approved'
          and coalesce(t.account_status, 'active') = 'active'
      )
    )
  )
);

drop policy if exists "tt chat recipient can mark read" on public.tt_chat_messages;
create policy "tt chat recipient can mark read"
on public.tt_chat_messages
for update to authenticated
using (
  read_at is null
  and (
    (auth.uid() = tt_chat_messages.student_id and sender_id = tt_chat_messages.teacher_id)
    or
    (
      auth.uid() = tt_chat_messages.teacher_id
      and sender_id = tt_chat_messages.student_id
      and exists (
        select 1
        from public.profiles t
        where t.id = auth.uid()
          and t.role = 'guru'
          and t.approval_status = 'approved'
          and coalesce(t.account_status, 'active') = 'active'
      )
    )
  )
)
with check (
  auth.uid() = tt_chat_messages.student_id
  or
  (
    auth.uid() = tt_chat_messages.teacher_id
    and exists (
      select 1
      from public.profiles t
      where t.id = auth.uid()
        and t.role = 'guru'
        and t.approval_status = 'approved'
        and coalesce(t.account_status, 'active') = 'active'
    )
  )
);

grant select, insert, update on public.tt_chat_messages to authenticated;

commit;
