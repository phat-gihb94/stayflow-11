-- name: ListConfig :many
SELECT * FROM config_values ORDER BY position, key;

-- name: SetConfig :exec
UPDATE config_values SET value = @value, updated_at = now() WHERE key = @key;
