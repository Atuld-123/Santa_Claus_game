-- Hide recipient IDs from direct authenticated table reads. Admins get a
-- security-definer RPC that returns recipient IDs only after reveal.
revoke all on public.santa_assignments from anon, authenticated;

create or replace function public.admin_get_assignments()
returns table(
  id uuid,
  event_id uuid,
  santa_id uuid,
  recipient_id uuid,
  assigned_at timestamptz,
  revealed_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;

  return query
  select s.id, s.event_id, s.santa_id,
         case when s.revealed_at is not null then s.recipient_id else null::uuid end,
         s.assigned_at, s.revealed_at
  from public.santa_assignments s;
end;
$$;

revoke all on function public.admin_get_assignments() from public, anon;
grant execute on function public.admin_get_assignments() to authenticated;
