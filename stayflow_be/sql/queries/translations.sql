-- name: ListTranslations :many
SELECT * FROM translations;

-- name: SaveTranslation :exec
INSERT INTO translations (entity, entity_id, field, lang, text, source) VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (entity, entity_id, field, lang) DO UPDATE SET text = EXCLUDED.text, source = EXCLUDED.source;

-- name: DeleteTranslation :exec
DELETE FROM translations WHERE entity = $1 AND entity_id = $2 AND field = $3 AND lang = $4;

-- name: AllRoomPhotos :many
SELECT * FROM room_photos ORDER BY room_id, position;

-- name: AllRoomSpecs :many
SELECT * FROM room_specs ORDER BY room_id, lookup_id;
