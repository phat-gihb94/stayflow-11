-- name: ListNotes :many
(SELECT n.*, u.full_name AS created_by_name, COALESCE(d.full_name, '')::text AS done_by_name
FROM shared_notes n JOIN users u ON u.id = n.created_by LEFT JOIN users d ON d.id = n.done_by WHERE n.done_at IS NULL ORDER BY n.id DESC)
UNION ALL
(SELECT n.*, u.full_name AS created_by_name, COALESCE(d.full_name, '')::text AS done_by_name
FROM shared_notes n JOIN users u ON u.id = n.created_by LEFT JOIN users d ON d.id = n.done_by WHERE n.done_at IS NOT NULL ORDER BY n.done_at DESC LIMIT 10);

-- name: GetNote :one
SELECT * FROM shared_notes WHERE id = $1 FOR UPDATE;

-- name: CreateNote :one
INSERT INTO shared_notes (content, created_by) VALUES ($1, $2) RETURNING id;

-- name: UpdateNote :execrows
UPDATE shared_notes SET content = @content, version = version + 1 WHERE id = @id AND version = @version;

-- name: SetNoteDone :exec
UPDATE shared_notes SET done_at = CASE WHEN @done_by::bigint = 0 THEN NULL ELSE now() END, done_by = NULLIF(@done_by::bigint, 0), version = version + 1 WHERE id = @id;

-- name: DeleteNote :exec
DELETE FROM shared_notes WHERE id = $1;
