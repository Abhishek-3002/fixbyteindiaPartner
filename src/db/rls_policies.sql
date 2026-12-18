-- FIXBYTE INDIA — Enterprise PostgreSQL Row Level Security (RLS) Policies
-- Defense-in-depth database isolation enforced when session context GUCs are set:
--   app.current_user_id  -> UUID of authenticated profile
--   app.current_role     -> role_code (e.g., SUPER_ADMIN, ADMIN, SALES_PARTNER, DEVELOPER)
--
-- Note: Direct Express backend queries validate auth + RBAC + immutable founder_authority
-- on every API request. Setting app.current_role / app.current_user_id inside transactions
-- additionally activates row-level isolation at the PostgreSQL engine boundary.

ALTER TABLE founder_authority ENABLE ROW LEVEL SECURITY;
ALTER TABLE founder_authority FORCE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commissions FORCE ROW LEVEL SECURITY;
ALTER TABLE commission_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE database_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE database_backups FORCE ROW LEVEL SECURITY;

-- Fail-closed helper policies when app.current_role is explicitly scoped,
-- while permitting the backend pool (empty GUC) to execute server-authorized queries.
CREATE OR REPLACE FUNCTION fixbyte_is_unscoped_server() RETURNS boolean AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), '') = '';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION fixbyte_is_super_admin() RETURNS boolean AS $$
  SELECT current_setting('app.current_role', true) = 'SUPER_ADMIN';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION fixbyte_current_uid() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

-- founder_authority: ONLY SUPER_ADMIN (or unscoped server auth check) may read/modify
DROP POLICY IF EXISTS founder_authority_policy ON founder_authority;
CREATE POLICY founder_authority_policy ON founder_authority
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin())
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- database_backups: ONLY SUPER_ADMIN
DROP POLICY IF EXISTS database_backups_policy ON database_backups;
CREATE POLICY database_backups_policy ON database_backups
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin())
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- leads: Super Admin / Admin / Managers see all; Staff/Partners see ONLY assigned rows
DROP POLICY IF EXISTS leads_select_policy ON leads;
CREATE POLICY leads_select_policy ON leads FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER')
    OR assigned_to = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS leads_write_policy ON leads;
CREATE POLICY leads_write_policy ON leads FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'SALES_PARTNER', 'FIELD_SALES_EXECUTIVE')
  );
DROP POLICY IF EXISTS leads_update_policy ON leads;
CREATE POLICY leads_update_policy ON leads FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER')
    OR assigned_to = fixbyte_current_uid()
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER')
    OR assigned_to = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS leads_delete_policy ON leads;
CREATE POLICY leads_delete_policy ON leads FOR DELETE
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- customers: Super Admin / Admin / Managers / Support see all; Staff/Partners see ONLY assigned rows
DROP POLICY IF EXISTS customers_select_policy ON customers;
CREATE POLICY customers_select_policy ON customers FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'OPERATIONS_MANAGER', 'SUPPORT_EXECUTIVE')
    OR assigned_to = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS customers_write_policy ON customers;
CREATE POLICY customers_write_policy ON customers FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER')
  );
DROP POLICY IF EXISTS customers_update_policy ON customers;
CREATE POLICY customers_update_policy ON customers FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_EXECUTIVE')
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_EXECUTIVE')
  );
DROP POLICY IF EXISTS customers_delete_policy ON customers;
CREATE POLICY customers_delete_policy ON customers FOR DELETE
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- commissions: Staff/Partners see ONLY their own; Finance/Managers/Admin/Super Admin see all
DROP POLICY IF EXISTS commissions_select_policy ON commissions;
CREATE POLICY commissions_select_policy ON commissions FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE')
    OR staff_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS commissions_write_policy ON commissions;
CREATE POLICY commissions_write_policy ON commissions FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );
DROP POLICY IF EXISTS commissions_update_policy ON commissions;
CREATE POLICY commissions_update_policy ON commissions FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );

-- commission_transactions: append-only visibility scoped to owner or finance/admin
DROP POLICY IF EXISTS commission_tx_select_policy ON commission_transactions;
CREATE POLICY commission_tx_select_policy ON commission_transactions FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'SALES_MANAGER', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE')
    OR staff_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS commission_tx_insert_policy ON commission_transactions;
CREATE POLICY commission_tx_insert_policy ON commission_transactions FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );

-- payments: Finance/Admin/Super Admin see all; Staff see only payments they recorded
DROP POLICY IF EXISTS payments_select_policy ON payments;
CREATE POLICY payments_select_policy ON payments FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE')
    OR recorded_by = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS payments_insert_policy ON payments;
CREATE POLICY payments_insert_policy ON payments FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE', 'SALES_MANAGER', 'SALES_EXECUTIVE', 'SALES_PARTNER')
  );
DROP POLICY IF EXISTS payments_update_policy ON payments;
CREATE POLICY payments_update_policy ON payments FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );

-- orders: Finance/Admin/Super Admin see all; Sales owners see only their own orders
DROP POLICY IF EXISTS orders_select_policy ON orders;
CREATE POLICY orders_select_policy ON orders FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE', 'SALES_MANAGER')
    OR sales_owner_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS orders_insert_policy ON orders;
CREATE POLICY orders_insert_policy ON orders FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );
DROP POLICY IF EXISTS orders_update_policy ON orders;
CREATE POLICY orders_update_policy ON orders FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );

-- user_sessions: Users manage own; Super Admin & Admin see/manage all; server manages auth sessions
DROP POLICY IF EXISTS user_sessions_select_policy ON user_sessions;
CREATE POLICY user_sessions_select_policy ON user_sessions FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS user_sessions_insert_policy ON user_sessions;
CREATE POLICY user_sessions_insert_policy ON user_sessions FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS user_sessions_update_policy ON user_sessions;
CREATE POLICY user_sessions_update_policy ON user_sessions FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS user_sessions_delete_policy ON user_sessions;
CREATE POLICY user_sessions_delete_policy ON user_sessions FOR DELETE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  );

-- profiles: Super Admin / Admin / HR / Managers see directory; others see own profile
DROP POLICY IF EXISTS profiles_select_policy ON profiles;
CREATE POLICY profiles_select_policy ON profiles FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'SALES_MANAGER', 'OPERATIONS_MANAGER', 'PROJECT_MANAGER')
    OR id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS profiles_insert_policy ON profiles;
CREATE POLICY profiles_insert_policy ON profiles FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'HR_MANAGER')
  );
DROP POLICY IF EXISTS profiles_update_policy ON profiles;
CREATE POLICY profiles_update_policy ON profiles FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'HR_MANAGER')
    OR id = fixbyte_current_uid()
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'HR_MANAGER')
    OR id = fixbyte_current_uid()
  );

-- audit_logs: ONLY Super Admin / Admin may read audit logs; append-only inserts
DROP POLICY IF EXISTS audit_logs_select_policy ON audit_logs;
CREATE POLICY audit_logs_select_policy ON audit_logs FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
  );
DROP POLICY IF EXISTS audit_logs_insert_policy ON audit_logs;
CREATE POLICY audit_logs_insert_policy ON audit_logs FOR INSERT
  WITH CHECK (true);

-- ==================== ENTERPRISE PAYMENTS, SECRETS & RBAC HISTORY RLS ====================

ALTER TABLE payment_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_links FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_audit_events FORCE ROW LEVEL SECURITY;
ALTER TABLE webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE encrypted_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE encrypted_secrets FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_settings_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_settings_history FORCE ROW LEVEL SECURITY;
ALTER TABLE permission_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE permission_history FORCE ROW LEVEL SECURITY;

-- encrypted_secrets: STRICTLY SUPER_ADMIN or unscoped server backend only
DROP POLICY IF EXISTS encrypted_secrets_policy ON encrypted_secrets;
CREATE POLICY encrypted_secrets_policy ON encrypted_secrets
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin())
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- payment_settings_history: STRICTLY SUPER_ADMIN read/insert
DROP POLICY IF EXISTS payment_settings_history_select_policy ON payment_settings_history;
CREATE POLICY payment_settings_history_select_policy ON payment_settings_history FOR SELECT
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());
DROP POLICY IF EXISTS payment_settings_history_insert_policy ON payment_settings_history;
CREATE POLICY payment_settings_history_insert_policy ON payment_settings_history FOR INSERT
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- permission_history: STRICTLY SUPER_ADMIN read/insert
DROP POLICY IF EXISTS permission_history_select_policy ON permission_history;
CREATE POLICY permission_history_select_policy ON permission_history FOR SELECT
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());
DROP POLICY IF EXISTS permission_history_insert_policy ON permission_history;
CREATE POLICY permission_history_insert_policy ON permission_history FOR INSERT
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- webhook_logs: SUPER_ADMIN / ADMIN read; unscoped server backend writes
DROP POLICY IF EXISTS webhook_logs_select_policy ON webhook_logs;
CREATE POLICY webhook_logs_select_policy ON webhook_logs FOR SELECT
  USING (fixbyte_is_unscoped_server() OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN'));
DROP POLICY IF EXISTS webhook_logs_insert_policy ON webhook_logs;
CREATE POLICY webhook_logs_insert_policy ON webhook_logs FOR INSERT
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());

-- payment_audit_events: append-only; Finance / Admin / Super Admin read
DROP POLICY IF EXISTS payment_audit_select_policy ON payment_audit_events;
CREATE POLICY payment_audit_select_policy ON payment_audit_events FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE')
  );
DROP POLICY IF EXISTS payment_audit_insert_policy ON payment_audit_events;
CREATE POLICY payment_audit_insert_policy ON payment_audit_events FOR INSERT
  WITH CHECK (true);

-- payment_links: Finance / Admin / Super Admin read/manage
DROP POLICY IF EXISTS payment_links_select_policy ON payment_links;
CREATE POLICY payment_links_select_policy ON payment_links FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE')
  );
DROP POLICY IF EXISTS payment_links_insert_policy ON payment_links;
CREATE POLICY payment_links_insert_policy ON payment_links FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );
DROP POLICY IF EXISTS payment_links_update_policy ON payment_links;
CREATE POLICY payment_links_update_policy ON payment_links FOR UPDATE
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  )
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER')
  );

-- ==================== LOGIN HISTORY, REFUNDS, SECURITY EVENTS & USER PERMISSIONS RLS ====================

ALTER TABLE login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_history FORCE ROW LEVEL SECURITY;
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_events FORCE ROW LEVEL SECURITY;
ALTER TABLE user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_permissions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS login_history_select_policy ON login_history;
CREATE POLICY login_history_select_policy ON login_history FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS login_history_insert_policy ON login_history;
CREATE POLICY login_history_insert_policy ON login_history FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS refunds_select_policy ON refunds;
CREATE POLICY refunds_select_policy ON refunds FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'FINANCE_EXECUTIVE')
  );
DROP POLICY IF EXISTS refunds_insert_policy ON refunds;
CREATE POLICY refunds_insert_policy ON refunds FOR INSERT
  WITH CHECK (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'FINANCE_MANAGER')
  );

DROP POLICY IF EXISTS security_events_select_policy ON security_events;
CREATE POLICY security_events_select_policy ON security_events FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
  );
DROP POLICY IF EXISTS security_events_insert_policy ON security_events;
CREATE POLICY security_events_insert_policy ON security_events FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS user_permissions_select_policy ON user_permissions;
CREATE POLICY user_permissions_select_policy ON user_permissions FOR SELECT
  USING (
    fixbyte_is_unscoped_server()
    OR current_setting('app.current_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    OR user_id = fixbyte_current_uid()
  );
DROP POLICY IF EXISTS user_permissions_write_policy ON user_permissions;
CREATE POLICY user_permissions_write_policy ON user_permissions FOR ALL
  USING (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin())
  WITH CHECK (fixbyte_is_unscoped_server() OR fixbyte_is_super_admin());


