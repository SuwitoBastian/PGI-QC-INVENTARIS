const db = require("../config/database");


// ==================================================
// GET BOOKING BY MONTH
// ==================================================

function getBookingsByMonth(month, company = "ALL") {

    let sql = `
        SELECT
            cb.*,
            b.id AS batch_id,
            b.batch_code,
            b.status AS batch_status
        FROM calendar_booking cb
        LEFT JOIN batch b
            ON b.booking_id = cb.id
        WHERE cb.booking_date LIKE ?
    `;

    const params = [`${month}%`];

    if (company !== "ALL") {

        sql += `
            AND cb.company = ?
        `;

        params.push(company);

    }

    sql += `
        ORDER BY cb.booking_date ASC, cb.id ASC
    `;

    return db.prepare(sql).all(...params);
}


// ==================================================
// GET BOOKING BY ID
// ==================================================

function getBookingById(id) {

    return db.prepare(`
        SELECT
            cb.*,
            b.id AS batch_id,
            b.batch_code,
            b.status AS batch_status
        FROM calendar_booking cb
        LEFT JOIN batch b
            ON b.booking_id = cb.id
        WHERE cb.id = ?
    `).get(id);
}


// ==================================================
// CHECK CONFLICT
// ==================================================
//
// RULE:
// - PGI dan PEI BOLEH booking tanggal yang sama.
// - WAITING_APPROVAL tidak dianggap conflict.
// - APPROVED menjadi slot yang sudah terpakai.
// - Dalam 1 tanggal hanya boleh ada 1 APPROVED.
// - CANCELLED / REJECTED tidak dianggap conflict.
//
// excludeId digunakan saat EDIT.
//
// ==================================================

function checkConflict({
    booking_date,
    excludeId = null
}) {

    let sql = `
        SELECT *
        FROM calendar_booking
        WHERE booking_date = ?
        AND status = 'APPROVED'
    `;

    const params = [booking_date];

    if (excludeId) {

        sql += `
            AND id != ?
        `;

        params.push(excludeId);

    }

    sql += `
        ORDER BY id ASC
    `;

    return db.prepare(sql).all(...params);
}


// ==================================================
// COUNT ACTIVE BOOKINGS
// ==================================================

function countActiveBookings() {

    return db.prepare(`
        SELECT COUNT(*) AS total
        FROM calendar_booking
        WHERE status != 'CANCELLED'
    `).get().total;
}


// ==================================================
// GET UPCOMING BOOKINGS
// ==================================================

function getUpcomingBookings(
    company,
    limit = 5,
    today = null
) {
    const activeCompany =
        String(company || "").trim().toUpperCase();

    const date =
        today ||
        new Date().toLocaleDateString("en-CA", {
            timeZone: "Asia/Jakarta"
        });

    let sql = `
        SELECT
            cb.*,
            b.id AS batch_id,
            b.batch_code,
            b.status AS batch_status
        FROM calendar_booking cb
        LEFT JOIN batch b
            ON b.booking_id = cb.id
        WHERE cb.status = 'APPROVED'
        AND (
            cb.booking_date >= ?
            OR (
                cb.booking_date < ?
                AND cb.excel_path IS NOT NULL
                AND TRIM(cb.excel_path) != ''
            )
        )
        AND (b.status IS NULL OR b.status != 'FINISHED')
    `;

    const params = [date, date];

    if (activeCompany && activeCompany !== "ALL") {
        sql += `
            AND cb.company = ?
        `;
        params.push(activeCompany);
    }

    sql += `
        ORDER BY cb.booking_date ASC, cb.id ASC
        LIMIT ?
    `;

    params.push(Number(limit) || 5);

    return db.prepare(sql).all(...params);
}

// ==================================================
// GET MAX ASSET LIMIT
// ==================================================

function getAssetLimit(assetType) {

    const type =
        String(assetType || "")
            .trim()
            .toLowerCase();

    if (type === "handphone") {
        return 100;
    }

    if (
        type === "laptop" ||
        type === "laptop & handphone"
    ) {
        return 50;
    }

    return 50;
}

// ==================================================
// CREATE BOOKING
// ==================================================


function createBooking(data) {

    // ==============================
    // CHECK CONFLICT
    // ==============================

    const conflict = checkConflict({
        booking_date: data.booking_date
    });

    if (conflict.length > 0) {
        return {
            success: false,
            conflict: true,
            message:
                `Tanggal ${data.booking_date} sudah memiliki booking aktif.`,
            existingBookings: conflict
        };
    }

    // ==============================
    // CHECK JUMLAH ASET
    // ==============================

    const assetCount = Number(data.asset_count);

    if (!Number.isInteger(assetCount) || assetCount < 1) {
        return {
            success: false,
            message:
                "Jumlah aset harus diisi minimal 1."
        };
    }

    const maxAsset = getAssetLimit(data.asset_type);

    if (assetCount > maxAsset) {
        return {
            success: false,
            limitReached: true,
            message:
                `Jumlah aset untuk ${data.asset_type || "jenis aset ini"} maksimal ${maxAsset} aset.`
        };
    }

    // ==============================
    // INSERT BOOKING
    // ==============================

    const stmt = db.prepare(`
        INSERT INTO calendar_booking (
            company,
            booking_date,
            asset_type,
            asset_count,
            requester,
            location,
            notes,
            status,
            is_urgent,
            urgent_reason,
            created_by
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
        data.company,
        data.booking_date,
        data.asset_type || null,
        assetCount,
        data.requester || null,
        data.location || null,
        data.notes || null,
        "WAITING_APPROVAL",
        data.is_urgent ? 1 : 0,
        data.urgent_reason || null,
        data.created_by || null
    );

    // ==============================
    // AMBIL DATA BOOKING LENGKAP
    // ==============================

    const booking = getBookingById(result.lastInsertRowid);

    // ==============================
    // RETURN
    // ==============================

    return {
        success: true,
        id: result.lastInsertRowid,
        ...booking
    };

}


// ==================================================
// UPDATE BOOKING
// ==================================================

function updateBooking(id, data) {

    // ==============================
    // GET EXISTING
    // ==============================

    const existing =
        getBookingById(id);


    if (!existing) {

        return {

            success: false,

            message:
                "Booking tidak ditemukan."

        };

    }

    // ==============================
    // BOOKING SUDAH MEMILIKI BATCH
    // ==============================

    if (existing.batch_id) {

        return {
            success: false,
            message:
                existing.batch_status === "FINISHED"
                    ? "Booking sudah selesai karena Batch telah ditutup dan tidak dapat diubah."
                    : "Booking sudah memiliki Batch dan tidak dapat diubah."
        };

    }


    // ==============================
    // CHECK CONFLICT
    // ==============================

    const conflict =
        checkConflict({

            booking_date:
                data.booking_date,

            excludeId:
                id

        });


    if (conflict.length > 0) {

        return {

            success: false,

            conflict: true,

            message:
                `Tanggal ${data.booking_date} sudah memiliki booking aktif.`,

            existingBookings:
                conflict

        };

    }

    // ==============================
    // CHECK JUMLAH ASET
    // ==============================

    const assetCount =
        Number(data.asset_count);

    if (
        !Number.isInteger(assetCount) ||
        assetCount < 1
    ) {

        return {
            success: false,
            message:
                "Jumlah aset harus diisi minimal 1."
        };

    }

    const maxAsset =
        getAssetLimit(data.asset_type);

    if (assetCount > maxAsset) {

        return {
            success: false,
            limitReached: true,
            message:
                `Jumlah aset untuk ${data.asset_type || "jenis aset ini"} maksimal ${maxAsset} aset.`
        };

    }


    // ==============================
    // UPDATE
    // ==============================

    db.prepare(`
        UPDATE calendar_booking
        SET
            company = ?,
            booking_date = ?,
            asset_type = ?,
            asset_count = ?,
            requester = ?,
            location = ?,
            notes = ?,
            status = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(

        data.company,

        data.booking_date,

        data.asset_type || null,

        Number(data.asset_count) || 0,

        data.requester || null,

        data.location || null,

        data.notes || null,

        data.status || "TENTATIVE",

        id

    );


    // ==============================
    // AMBIL DATA BOOKING TERBARU
    // ==============================

    const booking =
        getBookingById(id);


    // ==============================
    // RETURN
    // ==============================

    return {

        success: true,

        id,

        ...booking

    };

}


// ==================================================
// ATTACH EXCEL TO BOOKING
// ==================================================
//
// Excel disimpan sebagai file preparation.
// Belum membuat batch.
//
// ==================================================

function attachExcelToBooking(
    id,
    {
        excel_path,
        excel_original_name
    }
) {

    // ==============================
    // GET BOOKING
    // ==============================

    const existing =
        getBookingById(id);


    if (!existing) {

        return {

            success: false,

            message:
                "Booking tidak ditemukan."

        };

    }

    // ==============================
    // BOOKING SUDAH MEMILIKI BATCH
    // ==============================

    if (existing.batch_id) {

        return {
            success: false,
            message:
                existing.batch_status === "FINISHED"
                    ? "Booking sudah selesai dan file Excel tidak dapat diubah."
                    : "Booking sudah memiliki Batch dan file Excel tidak dapat diganti."
        };

    }


    // ==============================
    // CANCELLED TIDAK BOLEH UPLOAD
    // ==============================

    if (existing.status === "CANCELLED") {

        return {

            success: false,

            message:
                "Booking yang sudah dibatalkan tidak dapat menerima file Excel."

        };

    }


    // ==============================
    // UPDATE FILE
    // ==============================

    db.prepare(`
        UPDATE calendar_booking
        SET
            excel_path = ?,
            excel_original_name = ?,
            excel_uploaded_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(

        excel_path || null,

        excel_original_name || null,

        id

    );


    // ==============================
    // AMBIL DATA TERBARU
    // ==============================

    const booking =
        getBookingById(id);


    // ==============================
    // RETURN
    // ==============================

    return {

        success: true,

        id,

        ...booking

    };

}


// ==================================================
// CANCEL BOOKING
// ==================================================

function cancelBooking(id) {

    // ==============================
    // GET EXISTING
    // ==============================

    const existing =
        getBookingById(id);


    if (!existing) {

        return {

            success: false,

            message:
                "Booking tidak ditemukan."

        };

    }

    // ==============================
    // BOOKING SUDAH MEMILIKI BATCH
    // ==============================

    if (existing.batch_id) {

        return {
            success: false,
            message:
                existing.batch_status === "FINISHED"
                    ? "Booking sudah selesai dan tidak dapat dibatalkan."
                    : "Booking sudah memiliki Batch dan tidak dapat dibatalkan."
        };

    }


    // ==============================
    // UPDATE STATUS
    // ==============================

    db.prepare(`
        UPDATE calendar_booking
        SET
            status = 'CANCELLED',
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(id);


    // ==============================
    // AMBIL DATA TERBARU
    // ==============================

    const booking =
        getBookingById(id);


    // ==============================
    // RETURN
    // ==============================

    return {

        success: true,

        id,

        ...booking

    };

}


// ==================================================
// DELETE BOOKING
// ==================================================

function deleteBooking(id) {

    // ==============================
    // AMBIL BOOKING
    // ==============================

    const existing =
        getBookingById(id);


    // ==============================
    // BOOKING TIDAK DITEMUKAN
    // ==============================

    if (!existing) {

        return {
            success: false,
            message:
                "Booking tidak ditemukan."
        };

    }


    // ==============================
    // BOOKING SUDAH MEMILIKI BATCH
    // ==============================

    if (existing.batch_id) {

        return {
            success: false,
            message:
                existing.batch_status === "FINISHED"
                    ? "Booking sudah selesai dan tidak dapat dihapus."
                    : "Booking sudah memiliki Batch dan tidak dapat dihapus."
        };

    }


    // ==============================
    // HAPUS BOOKING
    // ==============================

    const result =
        db.prepare(`
            DELETE FROM calendar_booking
            WHERE id = ?
        `).run(id);


    // ==============================
    // RETURN
    // ==============================

    return {
        success:
            result.changes > 0
    };

}


// ==================================================
// MONTHLY SUMMARY
// ==================================================

function getMonthlySummary(month, company = "ALL") {

    let sql = `
        SELECT

            COUNT(*) AS total,

            COALESCE(
                SUM(
                    CASE
                        WHEN status = 'CONFIRMED'
                        THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS confirmed,

            COALESCE(
                SUM(
                    CASE
                        WHEN status = 'TENTATIVE'
                        THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS tentative,

            COALESCE(
                SUM(
                    CASE
                        WHEN status IN ('CANCELLED', 'REJECTED')
                        THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS cancelled

        FROM calendar_booking
        WHERE booking_date LIKE ?
    `;


    const params =
        [`${month}%`];


    if (company !== "ALL") {

        sql += `
            AND company = ?
        `;

        params.push(company);

    }


    return db.prepare(sql).get(...params);

}

function findMatchingBooking(company, bookingDate, assetCount) {
    const stmt = db.prepare(`
        SELECT
            cb.*,
            b.id AS batch_id,
            b.batch_code,
            b.status AS batch_status
        FROM calendar_booking cb
        LEFT JOIN batch b
            ON b.booking_id = cb.id
        WHERE cb.company = ?
          AND cb.booking_date = ?
          AND cb.asset_count = ?
          AND cb.status != 'CANCELLED'
          AND b.id IS NULL
        ORDER BY cb.id ASC
    `);

    return stmt.all(
        company,
        bookingDate,
        assetCount
    );
}

// ==================================================
// APPROVE BOOKING
// ==================================================
//
// RULE:
// - Hanya booking WAITING_APPROVAL yang bisa di-approve.
// - Dalam 1 tanggal hanya boleh ada 1 APPROVED.
// - Booking company lain pada tanggal yang sama
//   dan masih WAITING_APPROVAL otomatis REJECTED.
//
// ==================================================

function approveBooking(id) {

    const booking = getBookingById(id);

    if (!booking) {

        return {
            success: false,
            message: "Booking tidak ditemukan."
        };

    }

    if (booking.status !== "WAITING_APPROVAL") {

        return {
            success: false,
            message:
                "Booking hanya dapat di-approve jika statusnya Menunggu Approval."
        };

    }

    const transaction = db.transaction(() => {

        // ==========================================
        // CEK APAKAH SUDAH ADA APPROVED
        // ==========================================

        const approved = db.prepare(`
            SELECT *
            FROM calendar_booking
            WHERE booking_date = ?
            AND status = 'APPROVED'
            AND id != ?
            LIMIT 1
        `).get(
            booking.booking_date,
            id
        );

        if (approved) {

            return {
                success: false,
                conflict: true,
                existingApproved: approved,
                message:
                    `Tanggal ${booking.booking_date} sudah memiliki ` +
                    `booking APPROVED dari ${approved.company}.`
            };

        }

        // ==========================================
        // APPROVE BOOKING YANG DIPILIH
        // ==========================================

        db.prepare(`
            UPDATE calendar_booking
            SET
                status = 'APPROVED',
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `).run(id);

        // ==========================================
        // AUTO REJECT COMPANY LAIN
        // ==========================================

        const rejectedBookings = db.prepare(`
            SELECT *
            FROM calendar_booking
            WHERE booking_date = ?
            AND status = 'WAITING_APPROVAL'
            AND id != ?
        `).all(
            booking.booking_date,
            id
        );

        db.prepare(`
            UPDATE calendar_booking
            SET
                status = 'REJECTED',
                updated_at = CURRENT_TIMESTAMP
            WHERE booking_date = ?
            AND status = 'WAITING_APPROVAL'
            AND id != ?
        `).run(
            booking.booking_date,
            id
        );

        return {
            success: true,
            rejectedBookings
        };

    });

    const result = transaction();

    if (!result || result.success === false) {
        return result;
    }

    return {
        success: true,
        booking: getBookingById(id),
        rejectedBookings:
            result.rejectedBookings || []
    };

}

// ==================================================
// EXPORT
// ==================================================

module.exports = {

    getBookingsByMonth,

    getBookingById,

    checkConflict,

    countActiveBookings,

    getUpcomingBookings,

    createBooking,

    updateBooking,

    attachExcelToBooking,

    cancelBooking,

    deleteBooking,

    getMonthlySummary,

    findMatchingBooking,

    approveBooking,
    
    getAssetLimit

};