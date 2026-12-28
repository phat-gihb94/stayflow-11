-- name: ListRoomAssets :many
-- Hong va mat chi dem viec bao tri chua xong: sua xong hoac mua bu xong thi mon do tu du lai.
SELECT a.*, COALESCE(x.damaged, 0)::int AS damaged, COALESCE(x.lost, 0)::int AS lost
FROM room_assets a LEFT JOIN (
  SELECT b.asset_id, sum(i.quantity) FILTER (WHERE i.kind = 'DAMAGED') AS damaged, sum(i.quantity) FILTER (WHERE i.kind = 'LOST') AS lost
  FROM asset_issues i JOIN booking_assets b ON b.id = i.booking_asset_id JOIN maintenances m ON m.id = i.maintenance_id
  WHERE m.status = 'PENDING' GROUP BY b.asset_id
) x ON x.asset_id = a.id
WHERE a.room_id = $1 ORDER BY a.position, a.id;

-- name: InsertRoomAsset :exec
INSERT INTO room_assets (room_id, position, name, name_en, quantity, condition, price, note) VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: UpdateRoomAsset :exec
UPDATE room_assets SET position = @position, name = @name, name_en = @name_en, quantity = @quantity, condition = @condition, price = @price, note = @note
WHERE id = @id AND room_id = @room_id;

-- name: KeepRoomAssets :exec
DELETE FROM room_assets WHERE room_id = @room_id AND id <> ALL(@ids::bigint[]);

-- name: BumpRoomAssets :exec
UPDATE rooms SET assets_version = assets_version + 1 WHERE id = $1;

-- name: ListBookingAssets :many
SELECT a.*, r.room_number FROM booking_assets a JOIN rooms r ON r.id = a.room_id WHERE a.booking_id = $1 ORDER BY a.id;

-- name: InsertBookingAsset :exec
INSERT INTO booking_assets (booking_id, room_id, asset_id, name, name_en, quantity, condition, price, note) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);

-- name: ClearBookingAssets :exec
DELETE FROM booking_assets a WHERE a.booking_id = $1 AND a.room_id = $2 AND NOT EXISTS (SELECT 1 FROM asset_issues i WHERE i.booking_asset_id = a.id);

-- name: ListAssetIssues :many
SELECT i.*, COALESCE(c.quantity * c.unit_price, 0)::bigint AS amount, (c.invoice_id IS NOT NULL)::boolean AS billed, COALESCE(m.status, '')::text AS maintenance_status
FROM asset_issues i JOIN booking_assets a ON a.id = i.booking_asset_id LEFT JOIN booking_charges c ON c.id = i.charge_id LEFT JOIN maintenances m ON m.id = i.maintenance_id
WHERE a.booking_id = $1 ORDER BY i.id;

-- name: InsertAssetIssue :exec
INSERT INTO asset_issues (booking_asset_id, kind, quantity, note, charge_id, maintenance_id) VALUES ($1, $2, $3, $4, $5, $6);

-- name: AssetIssueBooking :one
SELECT a.booking_id FROM asset_issues i JOIN booking_assets a ON a.id = i.booking_asset_id WHERE i.id = $1;

-- name: GetAssetIssue :one
SELECT i.*, a.name FROM asset_issues i JOIN booking_assets a ON a.id = i.booking_asset_id WHERE i.id = $1;

-- name: DeleteAssetIssue :exec
DELETE FROM asset_issues WHERE id = $1;

-- name: SetAssetsChecked :exec
UPDATE bookings SET assets_checked_at = now(), assets_checked_by = @by::bigint, version = version + 1, updated_at = now() WHERE id = @id;

-- name: ResetAssetsChecked :exec
UPDATE bookings SET assets_checked_at = NULL, assets_checked_by = NULL, version = version + 1, updated_at = now() WHERE id = $1;

-- name: BumpBooking :exec
UPDATE bookings SET version = version + 1, updated_at = now() WHERE id = $1;

-- name: GetCharge :one
SELECT * FROM booking_charges WHERE id = $1;

-- name: DeleteCharge :exec
DELETE FROM booking_charges WHERE id = $1;

-- name: ReverseCharge :execrows
-- Dong cu tren hoa don giu nguyen, them mot dong am cung muc thue.
INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, amount, tax_rate)
SELECT t.invoice_id, t.type, @description::text, 1, -t.amount, -t.amount, t.tax_rate FROM invoice_items t
JOIN booking_charges c ON c.invoice_id = t.invoice_id AND c.type = t.type AND c.description = t.description AND c.quantity * c.unit_price = t.amount
WHERE c.id = @id ORDER BY t.id LIMIT 1;

-- name: DropPendingMaintenance :exec
DELETE FROM maintenances m WHERE m.id = $1 AND m.status = 'PENDING' AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e.maintenance_id = m.id);
