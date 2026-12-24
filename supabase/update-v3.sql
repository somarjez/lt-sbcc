grant delete on logs to authenticated;
drop policy if exists admin_delete on logs;
create policy admin_delete on logs for delete to authenticated using (is_admin());
