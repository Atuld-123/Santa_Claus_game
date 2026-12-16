create extension if not exists pgcrypto;
create table admin_users(user_id uuid primary key references auth.users on delete cascade);
create table employees(id uuid primary key default gen_random_uuid(), emp_code text unique not null, name text not null, email text,
  pin_hash text not null, participating boolean not null default true, created_at timestamptz default now());
create unique index employees_name_uq on employees (lower(name));
create table events(id uuid primary key default gen_random_uuid(), name text not null,
  status text not null default 'draft' check (status in ('draft','started','locked')), started_at timestamptz, created_at timestamptz default now());
create table santa_assignments(id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events on delete cascade, santa_id uuid not null references employees on delete cascade,
  recipient_id uuid not null references employees on delete cascade, assigned_at timestamptz default now(), revealed_at timestamptz,
  unique(event_id,santa_id), unique(event_id,recipient_id), check(santa_id<>recipient_id));
create table draw_activity(id bigint generated always as identity primary key, employee_id uuid references employees on delete set null, action text, at timestamptz default now());
create table login_attempts(id bigint generated always as identity primary key, name_key text, ok boolean, at timestamptz default now());
create index on login_attempts(name_key, at);

-- RLS: nobody but admins can touch tables directly; employees only use the RPCs below.
create function is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from admin_users where user_id=auth.uid()) $$;
do $$ declare t text; begin
 foreach t in array array['admin_users','employees','events','santa_assignments','draw_activity','login_attempts'] loop
  execute format('alter table %I enable row level security', t);
  execute format('create policy admin_all on %I for all using (is_admin()) with check (is_admin())', t);
  execute format('revoke all on %I from anon', t);
 end loop; end $$;

-- RLS policies authorize admins, while SQL grants let authenticated clients
-- reach the tables in the first place. RLS still blocks non-admin users.
grant select, insert, update, delete on public.employees, public.events to authenticated;
revoke all on public.santa_assignments from anon, authenticated;

-- Name+PIN check with brute-force lockout (5 failures / 15 min / name). Returns jsonb so failed attempts are not rolled back.
create function _auth(p_name text, p_pin text) returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare e employees; k text := lower(trim(p_name)); begin
 if (select count(*) from login_attempts where name_key=k and not ok and at>now()-interval '15 minutes')>=5 then
   return jsonb_build_object('error','Too many attempts. Try again in 15 minutes.'); end if;
 select * into e from employees where lower(name)=k and participating;
 if found and e.pin_hash = crypt(p_pin, e.pin_hash) then
   insert into login_attempts(name_key,ok) values(k,true); return jsonb_build_object('id',e.id,'name',e.name); end if;
 insert into login_attempts(name_key,ok) values(k,false);
 return jsonb_build_object('error','Name or PIN not recognised.'); end $$;
revoke all on function _auth from public, anon, authenticated;

create function employee_login(p_name text, p_pin text) returns jsonb language plpgsql security definer set search_path=public as $$
declare a jsonb := _auth(p_name,p_pin); begin
 if a ? 'error' then return a; end if;
 return jsonb_build_object('ok',true,'name',a->>'name',
   'started',exists(select 1 from events where status in('started','locked'))); end $$;

create function employee_reveal(p_name text, p_pin text) returns jsonb language plpgsql security definer set search_path=public as $$
declare a jsonb := _auth(p_name,p_pin); ev uuid; r text; begin
 if a ? 'error' then return a; end if;
 select id into ev from events where status in('started','locked') order by started_at desc limit 1;
 if ev is null then return jsonb_build_object('error','The draw has not started yet.'); end if;
 update santa_assignments s set revealed_at=coalesce(s.revealed_at,now()) from employees e
  where s.event_id=ev and s.santa_id=(a->>'id')::uuid and e.id=s.recipient_id returning e.name into r;
 if r is null then return jsonb_build_object('error','No assignment found for you.'); end if;
 insert into draw_activity(employee_id,action) values((a->>'id')::uuid,'reveal');
 return jsonb_build_object('ok',true,'recipient',r); end $$;
grant execute on function employee_login, employee_reveal to anon, authenticated;

-- Atomic, one-time draw. A random ordering where each person gives to the next (last wraps to first) is a single-cycle
-- derangement: nobody gets themselves, every recipient is used exactly once.
create function start_game(p_event uuid) returns int language plpgsql security definer set search_path=public as $$
declare n int; st text; begin
 if not is_admin() then raise exception 'Admins only'; end if;
 select status into st from events where id=p_event for update;
 if st is distinct from 'draft' then raise exception 'Draw already started or event missing'; end if;
 select count(*) into n from employees where participating;
 if n<2 then raise exception 'Need at least 2 participants'; end if;
 insert into santa_assignments(event_id,santa_id,recipient_id)
  with p as (select id, row_number() over (order by random()) rn from employees where participating)
  select p_event,a.id,b.id from p a join p b on b.rn = a.rn % n + 1;
 update events set status='started', started_at=now() where id=p_event; return n; end $$;

create function lock_event(p_event uuid) returns void language plpgsql security definer set search_path=public as $$
begin if not is_admin() then raise exception 'Admins only'; end if; update events set status='locked' where id=p_event and status='started'; end $$;

create function reset_event(p_event uuid) returns void language plpgsql security definer set search_path=public as $$
begin if not is_admin() then raise exception 'Admins only'; end if;
 delete from santa_assignments where event_id=p_event; update events set status='draft', started_at=null where id=p_event; end $$;

-- Reveal assignment recipients to admins only after each employee has revealed.
create function admin_get_assignments() returns table(id uuid, event_id uuid, santa_id uuid, recipient_id uuid, assigned_at timestamptz, revealed_at timestamptz)
language plpgsql security definer set search_path=public as $$
begin
 if not is_admin() then raise exception 'Admins only'; end if;
 return query select s.id, s.event_id, s.santa_id,
   case when s.revealed_at is not null then s.recipient_id else null::uuid end,
   s.assigned_at, s.revealed_at
 from public.santa_assignments s;
end $$;
revoke all on function admin_get_assignments() from public, anon;
grant execute on function admin_get_assignments() to authenticated;

-- Import / PIN generation. Returns plaintext PINs once (only hashes are stored).
create function _pin() returns text language sql as $$ select lpad((('x'||encode(gen_random_bytes(4),'hex'))::bit(32)::bigint % 1000000)::text,6,'0') $$;
create function admin_upsert_employees(rows jsonb) returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare r jsonb; p text; out jsonb := '[]'; ins boolean; begin
 if not is_admin() then raise exception 'Admins only'; end if;
 for r in select * from jsonb_array_elements(rows) loop
  p := coalesce(nullif(r->>'pin',''), _pin());
  insert into employees(emp_code,name,email,pin_hash) values(r->>'emp_code',r->>'name',r->>'email',crypt(p,gen_salt('bf')))
  on conflict(emp_code) do update set name=excluded.name, email=excluded.email returning (xmax=0) into ins;
  if ins then out := out || jsonb_build_object('emp_code',r->>'emp_code','name',r->>'name','pin',p); end if;
 end loop; return out; end $$;
create function admin_reset_pin(p_emp uuid) returns text language plpgsql security definer set search_path=public, extensions as $$
declare p text := _pin(); begin if not is_admin() then raise exception 'Admins only'; end if;
 update employees set pin_hash=crypt(p,gen_salt('bf')) where id=p_emp; return p; end $$;
grant execute on function start_game, lock_event, reset_event, admin_upsert_employees, admin_reset_pin, admin_get_assignments to authenticated;
-- After creating your admin in Supabase Auth: insert into admin_users values ('<auth user uuid>');
