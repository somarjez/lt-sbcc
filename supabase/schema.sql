create table members (id bigint generated always as identity primary key, name text not null unique check (name <> ''), active boolean not null default true);
create table tx (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('ipon','distribution','expense','carryover')),
  member_id bigint references members,
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'Cash' check (method in ('Cash','GCash','Unspecified')),
  tx_date date not null,
  week int check (week between 1 and 5),
  item text, receipt text,
  check (kind not in ('ipon','distribution') or member_id is not null)
);
create table logs (id bigint generated always as identity primary key, at timestamptz not null default now(), actor text, action text, detail text);
create table admins (user_id uuid primary key references auth.users on delete cascade);

create function is_admin() returns boolean language sql security definer set search_path = public
as $$ select exists (select 1 from admins where user_id = auth.uid()) $$;

create function write_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into logs(actor, action, detail) values (auth.jwt()->>'email', tg_op || ' ' || tg_table_name,
    case when tg_op = 'DELETE' then to_jsonb(old)::text when tg_op = 'UPDATE' then to_jsonb(old)::text || ' -> ' || to_jsonb(new)::text else to_jsonb(new)::text end);
  return null;
end $$;
create trigger log_members after insert or update or delete on members for each row execute function write_log();
create trigger log_tx after insert or update or delete on tx for each row execute function write_log();

alter table members enable row level security;
alter table tx enable row level security;
alter table logs enable row level security;
alter table admins enable row level security;

-- public: read only, and never the receipt column
revoke all on members, tx, logs, admins from anon;
grant select on members to anon;
grant select (id, kind, member_id, amount, method, tx_date, week, item) on tx to anon;
create policy public_read on members for select to anon using (true);
create policy public_read on tx for select to anon using (true);
create policy admin_all on members for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on tx for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_read on logs for select to authenticated using (is_admin());

-- signed-in users need explicit grants; row-level security still limits them to admins
grant select, insert, update, delete on members, tx to authenticated;
grant select on logs to authenticated;
