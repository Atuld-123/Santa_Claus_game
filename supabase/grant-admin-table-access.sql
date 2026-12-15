-- Required by the browser admin panel. Row Level Security continues to limit
-- these operations to user IDs registered in public.admin_users.
grant select, insert, update, delete
on public.employees, public.events, public.santa_assignments
to authenticated;
