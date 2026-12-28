-- name: HitLoginAttempt :one
INSERT INTO login_attempts (key, count, reset_at)
VALUES (@key, 1, now() + make_interval(mins => @minutes::int))
ON CONFLICT (key) DO UPDATE SET
  count    = CASE WHEN login_attempts.reset_at < now() THEN 1 ELSE login_attempts.count + 1 END,
  reset_at = CASE WHEN login_attempts.reset_at < now() THEN excluded.reset_at ELSE login_attempts.reset_at END
RETURNING count;

-- name: ClearLoginAttempts :exec
DELETE FROM login_attempts WHERE key = ANY(@keys::text[]) OR reset_at < now();

-- name: GetUserByUsername :one
SELECT * FROM users WHERE username = $1;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3);

-- name: GetSessionUser :one
SELECT u.id, u.username, u.full_name, u.role_id, u.must_change_password, (u.totp_enc IS NOT NULL)::boolean AS two_step, r.code AS role_code, r.name AS role_name
FROM sessions s JOIN users u ON u.id = s.user_id JOIN roles r ON r.id = u.role_id
WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active;

-- name: GetActiveGrant :one
SELECT g.role_id, g.ends_at, r.name AS role_name
FROM role_grants g JOIN roles r ON r.id = g.role_id
WHERE g.user_id = $1 AND g.revoked_at IS NULL AND g.starts_at <= now() AND g.ends_at > now();

-- name: PermissionsOfRoles :many
SELECT DISTINCT permission_code FROM role_permissions WHERE role_id = ANY(@role_ids::bigint[]) ORDER BY 1;

-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = $1;

-- name: DeleteSessionsOfUser :exec
DELETE FROM sessions WHERE user_id = @user_id AND token_hash <> @except_hash::text;

-- name: DeleteExpiredSessions :exec
DELETE FROM sessions WHERE expires_at < now();

-- name: TouchLogin :exec
UPDATE users SET last_login_at = now() WHERE id = $1;

-- name: SetPassword :exec
UPDATE users SET password_hash = $2, must_change_password = $3, version = version + 1, updated_at = now() WHERE id = $1;

-- name: SetTotpPending :exec
UPDATE users SET totp_pending = @totp_pending WHERE id = @id;

-- name: EnableTotp :exec
UPDATE users SET totp_enc = totp_pending, totp_pending = NULL, totp_step = @totp_step, recovery_hashes = @recovery_hashes::text[], updated_at = now() WHERE id = @id;

-- name: ClearTotp :exec
UPDATE users SET totp_enc = NULL, totp_pending = NULL, totp_step = 0, recovery_hashes = '{}', updated_at = now() WHERE id = $1;

-- name: UseTotpStep :execrows
UPDATE users SET totp_step = @totp_step WHERE id = @id AND totp_step < @totp_step;

-- name: UseRecoveryCode :execrows
UPDATE users SET recovery_hashes = array_remove(recovery_hashes, @hash::text) WHERE id = @id AND @hash::text = ANY(recovery_hashes);

-- name: ListUsers :many
SELECT u.id, u.username, u.full_name, u.role_id, r.name AS role_name, r.code AS role_code, u.is_active,
  u.must_change_password, u.last_login_at, u.version, (u.totp_enc IS NOT NULL)::boolean AS two_step
FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id;

-- name: CountUsers :one
SELECT count(*) FROM users;

-- name: CreateUser :one
INSERT INTO users (username, password_hash, full_name, role_id) VALUES ($1, $2, $3, $4) RETURNING id;

-- name: UpdateUser :execrows
UPDATE users SET full_name = @full_name, role_id = @role_id, is_active = @is_active, version = version + 1, updated_at = now()
WHERE id = @id AND version = @version;

-- name: ActivateUser :exec
UPDATE users SET is_active = true WHERE id = $1;

-- name: CountActiveOwners :one
SELECT count(*) FROM users u JOIN roles r ON r.id = u.role_id WHERE u.is_active AND r.code = 'OWNER';

-- name: ListOpenGrants :many
SELECT g.id, g.user_id, g.role_id, r.name AS role_name, g.starts_at, g.ends_at
FROM role_grants g JOIN roles r ON r.id = g.role_id
WHERE g.revoked_at IS NULL AND g.ends_at > now() ORDER BY g.starts_at;

-- name: CreateGrant :one
INSERT INTO role_grants (user_id, role_id, starts_at, ends_at, granted_by) VALUES ($1, $2, $3, $4, $5) RETURNING id;

-- name: RevokeGrant :one
UPDATE role_grants SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL RETURNING user_id;

-- name: UpsertPermission :exec
INSERT INTO permissions (code, module, description, sort_order) VALUES ($1, $2, $3, $4)
ON CONFLICT (code) DO UPDATE SET module = excluded.module, description = excluded.description, sort_order = excluded.sort_order;

-- name: DeleteUnknownPermissions :exec
DELETE FROM permissions WHERE NOT (code = ANY(@known::text[]));

-- name: ListPermissions :many
SELECT * FROM permissions ORDER BY sort_order;

-- name: ListRoles :many
SELECT r.*, (SELECT count(*) FROM users u WHERE u.role_id = r.id) AS user_count,
  ARRAY(SELECT rp.permission_code FROM role_permissions rp WHERE rp.role_id = r.id ORDER BY 1)::text[] AS permissions
FROM roles r ORDER BY r.is_system DESC, r.id;

-- name: GetRole :one
SELECT * FROM roles WHERE id = $1;

-- name: GetRoleByCode :one
SELECT * FROM roles WHERE code = $1;

-- name: CreateRole :one
INSERT INTO roles (code, name, description, is_system) VALUES ($1, $2, $3, $4) RETURNING id;

-- name: UpdateRole :execrows
UPDATE roles SET name = @name, description = @description, version = version + 1, updated_at = now() WHERE id = @id AND version = @version;

-- name: DeleteRole :exec
DELETE FROM roles WHERE id = $1;

-- name: CountRoleUsage :one
SELECT (SELECT count(*) FROM users u WHERE u.role_id = $1) + (SELECT count(*) FROM role_grants g WHERE g.role_id = $1) AS used;

-- name: ClearRolePermissions :exec
DELETE FROM role_permissions WHERE role_id = $1;

-- name: AddRolePermissions :exec
INSERT INTO role_permissions (role_id, permission_code) SELECT @role_id, unnest(@codes::text[]) ON CONFLICT DO NOTHING;

-- name: InsertAudit :exec
INSERT INTO audit_logs (user_id, via_grant, action, entity, entity_id, summary) VALUES ($1, $2, $3, $4, $5, $6);

-- name: ListAudit :many
SELECT a.id, a.action, a.entity, a.summary, a.via_grant, a.created_at, COALESCE(u.full_name, '')::text AS user_name, count(*) OVER () AS total_count
FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
WHERE a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz AND (fold_text(a.summary) LIKE '%' || fold_text(@search::text) || '%' OR a.user_id IN (SELECT x.id FROM users x WHERE fold_text(x.full_name) LIKE '%' || fold_text(@search::text) || '%'))
ORDER BY a.id DESC LIMIT @lim OFFSET @off;

-- name: AuditRangeSince :one
SELECT COALESCE(min(created_at), 'epoch')::timestamptz AS first_at, COALESCE(max(created_at), 'epoch')::timestamptz AS last_at, count(*) AS total FROM audit_logs WHERE created_at > $1;

-- name: GetSettings :one
SELECT * FROM settings WHERE id = 1;

-- name: UpdateSettings :execrows
UPDATE settings SET property_name = @property_name, property_address = @property_address,
  contact_phone = @contact_phone, contact_zalo = @contact_zalo, contact_email = @contact_email, request_emails = @request_emails,
  check_in_time = @check_in_time, check_out_time = @check_out_time, weekend_days = @weekend_days, odd_month_tiers = @odd_month_tiers,
  bank_bin = @bank_bin, bank_account_no = @bank_account_no, bank_account_name = @bank_account_name,
  electric_unit_price = @electric_unit_price, water_unit_price = @water_unit_price,
  id_photo_retention_months = @id_photo_retention_months, version = version + 1, updated_at = now()
WHERE id = 1 AND version = @version;

-- name: NextCounter :one
INSERT INTO counters (key, value) VALUES ($1, 1) ON CONFLICT (key) DO UPDATE SET value = counters.value + 1 RETURNING value;
