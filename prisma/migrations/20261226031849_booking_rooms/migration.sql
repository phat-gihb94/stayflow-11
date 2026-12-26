-- CreateTable
CREATE TABLE "BookingRoom" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "roomId" INTEGER NOT NULL,
    "fromDate" TEXT NOT NULL,
    "toDate" TEXT NOT NULL,
    CONSTRAINT "BookingRoom_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BookingRoom_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "BookingRoom_roomId_fromDate_idx" ON "BookingRoom"("roomId", "fromDate");

-- CreateIndex
CREATE INDEX "BookingRoom_bookingId_idx" ON "BookingRoom"("bookingId");

-- Chuyển các booking đã có sang bảng mới.
INSERT INTO "BookingRoom" ("bookingId", "roomId", "fromDate", "toDate")
SELECT "id", "roomId", "checkInDate", "checkOutDate" FROM "Booking"
WHERE "status" NOT IN ('CANCELLED', 'NO_SHOW');
