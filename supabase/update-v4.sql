-- Adds the 'Updated as of' date to the public view.
create or replace function public_data() returns json language sql stable security definer set search_path = public as $$
select json_build_object(
  'updated', coalesce((select max(at)::text from logs where action like '% tx'), (select max(tx_date)::text from tx where kind in ('ipon','expense'))),
  'members', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'active', active)), '[]') from members),
  'checks', (select coalesce(json_agg(c), '[]') from (select distinct member_id, to_char(tx_date,'YYYY-MM') as month, week from tx where kind='ipon') c),
  'months', (select coalesce(json_agg(m), '[]') from (select to_char(tx_date,'YYYY-MM') as month, sum(amount) as total from tx where kind='ipon' group by 1) m),
  'carry', (select coalesce(sum(amount),0) from tx where kind='carryover'),
  'expenses', (select coalesce(json_agg(e), '[]') from (select item, amount, tx_date, method from tx where kind='expense') e)
) $$;
grant execute on function public_data() to anon, authenticated;
notify pgrst, 'reload schema';
