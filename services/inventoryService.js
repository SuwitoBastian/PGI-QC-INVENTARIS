const db = require("../config/database");
// Menganggap tanda strip dan placeholder sebagai identitas kosong
function normalizeIdentifier(value) {
    const val = String(value ?? "").trim();

    if (["", "-", "—", "–", "N/A", "NA", "NULL"].includes(val.toUpperCase())) {
        return "";
    }

    return val;
}

/**
 * Membuat Batch Baru
 */
exports.createBatch = (batch) => {

    const stmt = db.prepare(`
        INSERT INTO batch
        (
            batch_code,
            batch_name,
            source_file,
            company,
            total_item,
            status,
            created_at,
            booking_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
        batch.batch_code,
        batch.batch_name,
        batch.source_file,
        batch.company || "PGI",
        batch.total_item,
        "ACTIVE",
        batch.created_at,
        batch.booking_id || null
    );

    return result.lastInsertRowid;

};

/**
 * Menyimpan Inventaris
 */
exports.insertInventaris = (items) => {

    const stmt = db.prepare(`
        INSERT INTO inventaris
        (
            batch_id,
            no,
            tanggal_masuk,
            jenis,
            merk,
            type,
            nf,
            gen,
            ram,
            imei,
            status,
            reject_reason,
            company,
            updated_at
        )
        VALUES
        (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
            CURRENT_TIMESTAMP
        )
    `);

    let inserted = 0;
    let duplicate = 0;

    const seenNF = new Set();
    const seenIMEI = new Set();

    const insertMany = db.transaction((rows) => {

        for (const item of rows) {

            // Nilai asli untuk disimpan ke database
            const nf = String(item.nf || "").trim();
            const imei = String(item.imei || "").trim();

            // Nilai khusus untuk pemeriksaan duplikat
            const nfKey = normalizeIdentifier(nf);
            const imeiKey = normalizeIdentifier(imei);

            // ==========================================
            // CEK DUPLIKAT DALAM FILE EXCEL YANG SAMA
            // ==========================================

            const duplicateNF =
                nfKey !== "" &&
                seenNF.has(nfKey);

            const duplicateIMEI =
                imeiKey !== "" &&
                seenIMEI.has(imeiKey);

            if (duplicateNF || duplicateIMEI) {
                duplicate++;
                continue;
            }

            // ==========================================
            // CEK DUPLIKAT DI BATCH YANG SAMA
            // ==========================================

            const exist = exports.findNFInBatch(
                item.batch_id,
                nfKey,
                imeiKey
            );

            if (exist) {
                duplicate++;
                continue;
            }

            // ==========================================
            // SIMPAN DATA
            // ==========================================

            stmt.run(
                item.batch_id,
                item.no,
                item.tanggal_masuk,
                item.jenis,
                item.merk,
                item.type,
                nf,
                item.gen,
                item.ram,
                imei,
                item.status,
                item.reject_reason,
                item.company || "PGI"
            );

            // Catat identitas yang sudah berhasil masuk.
            if (nfKey !== "") {
                seenNF.add(nfKey);
            }

            if (imeiKey !== "") {
                seenIMEI.add(imeiKey);
            }

            inserted++;
        }
    });

    insertMany(items);

    // Sinkronkan total item berdasarkan data
    // yang benar-benar berhasil masuk.
    if (items.length > 0 && items[0].batch_id) {

        db.prepare(`
            UPDATE batch
            SET total_item = (
                SELECT COUNT(*)
                FROM inventaris
                WHERE batch_id = ?
            )
            WHERE id = ?
        `).run(
            items[0].batch_id,
            items[0].batch_id
        );
    }

    return {
        inserted,
        duplicate
    };
};

/**
 * Batch Aktif
 */
exports.getActiveBatch = (company = "PGI") => {

    return db.prepare(`
        SELECT *
        FROM batch
        WHERE company = ?
        AND status = 'ACTIVE'
        LIMIT 1
    `).get(company);

};

/**
 * Ambil Semua Inventaris
 */
exports.getAllInventaris = () => {

    return db.prepare(`
        SELECT *
        FROM inventaris
        ORDER BY no ASC
    `).all();

};

/**
 * Cari Inventaris berdasarkan NF
 */

/**
 * Update Status
 */
exports.countTotal = (batchId) => {

    return db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE batch_id=?
    `).get(batchId);

};
exports.countPending = (batchId) => {

    return db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE batch_id=?
        AND status='PENDING'
    `).get(batchId);

};
exports.countDone = (batchId) => {

    return db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE batch_id=?
        AND status='DONE'
    `).get(batchId);

};
exports.countReject = (batchId) => {

    return db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE batch_id=?
        AND status='REJECT'
    `).get(batchId);

};

/**
 * Total seluruh inventaris berdasarkan company
 * Mencakup semua batch, bukan hanya batch aktif.
 */
exports.getTotalInventarisByCompany = (company = "PGI") => {
    return db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE company = ?
    `).get(company).total;
};

exports.getDashboardSummary = (company = "PGI") => {

    const batch = exports.getActiveBatch(company);

    if (!batch) return null;

    const total = exports.countTotal(batch.id).total;

    const pending = exports.countPending(batch.id).total;

    const done = exports.countDone(batch.id).total;

    const reject = exports.countReject(batch.id).total;

    return {

        batch,

        total,

        pending,

        done,

        reject,

        progress:
            total === 0
                ? 0
                : Number((((done + reject) / total) * 100).toFixed(2))

    };

};

exports.getDashboardOverallStats = (company = "PGI") => {
    const totalInventaris = db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE company = ?
    `).get(company).total;

    const batchSelesai = db.prepare(`
        SELECT COUNT(*) AS total
        FROM batch
        WHERE company = ?
        AND status = 'FINISHED'
    `).get(company).total;

    const qcDone = db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE company = ?
        AND status = 'DONE'
    `).get(company).total;

    const qcReject = db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE company = ?
        AND status = 'REJECT'
    `).get(company).total;

    const ringkasanJenis = db.prepare(`
        SELECT
            CASE
                WHEN LOWER(TRIM(jenis)) = 'laptop'
                    OR LOWER(TRIM(jenis)) LIKE 'laptop %'
                    THEN 'Laptop'

                WHEN LOWER(TRIM(jenis)) = 'handphone'
                    THEN 'Handphone'

                WHEN LOWER(TRIM(jenis)) IN ('tablet', 'tab')
                    THEN 'Tablet'

                ELSE TRIM(jenis)
            END AS jenis,

            COUNT(*) AS total,

            SUM(
                CASE WHEN status = 'DONE' THEN 1 ELSE 0 END
            ) AS done,

            SUM(
                CASE WHEN status = 'REJECT' THEN 1 ELSE 0 END
            ) AS reject

        FROM inventaris
        WHERE company = ?

        GROUP BY
            CASE
                WHEN LOWER(TRIM(jenis)) = 'laptop'
                    OR LOWER(TRIM(jenis)) LIKE 'laptop %'
                    THEN 'Laptop'

                WHEN LOWER(TRIM(jenis)) = 'handphone'
                    THEN 'Handphone'

                WHEN LOWER(TRIM(jenis)) IN ('tablet', 'tab')
                    THEN 'Tablet'

                ELSE TRIM(jenis)
            END

        ORDER BY total DESC
    `).all(company);


    const qcTrend = db.prepare(`
        WITH RECURSIVE dates(periode) AS (
            SELECT date('now', 'localtime', '-29 days')

            UNION ALL

            SELECT date(periode, '+1 day')
            FROM dates
            WHERE periode < date('now', 'localtime')
        )

        SELECT
            dates.periode,
            COUNT(i.id) AS total
        FROM dates

        LEFT JOIN inventaris i
            ON date(i.last_qc) = dates.periode
            AND i.company = ?
            AND i.status IN ('DONE', 'REJECT')

        GROUP BY dates.periode
        ORDER BY dates.periode ASC
    `).all(company);

    return {
        totalInventaris,
        batchSelesai,
        qcDone,
        qcReject,
        ringkasanJenis,
        qcTrend
    };
};

exports.getInventarisByBatch = (batchId) => {

    return db.prepare(`
        SELECT *
        FROM inventaris
        WHERE batch_id = ?
        ORDER BY no ASC
    `).all(batchId);

};
exports.getQcNamesByBatch = (batchId) => {
    return db.prepare(`
        SELECT DISTINCT TRIM(qc_name) AS qc_name
        FROM inventaris
        WHERE batch_id = ?
        AND TRIM(COALESCE(qc_name, '')) <> ''
        ORDER BY TRIM(qc_name) COLLATE NOCASE ASC
    `).all(batchId).map(row => row.qc_name);
};

exports.searchInventaris = (
    batchId,
    keyword,
    status,
    jenis,
    pic = ""
) => {

    let sql = `
        SELECT *
        FROM inventaris
        WHERE batch_id = ?
    `;

    const params = [batchId];

    if (keyword) {
        sql += `
            AND (
                nf LIKE ?
                OR imei LIKE ?
                OR merk LIKE ?
                OR type LIKE ?
            )
        `;

        params.push(
            `%${keyword}%`,
            `%${keyword}%`,
            `%${keyword}%`,
            `%${keyword}%`
        );
    }

    if (status) {

        sql += `
            AND status = ?
        `;

        params.push(status);

    }

if (jenis) {

    const jenisFilter = String(jenis)
        .trim()
        .toLowerCase();

    if (jenisFilter === "laptop") {

        sql += `
            AND (
                LOWER(TRIM(jenis)) = 'laptop'
                OR LOWER(TRIM(jenis)) LIKE 'laptop %'
            )
        `;

    } else {

        sql += `
            AND LOWER(TRIM(jenis)) = LOWER(TRIM(?))
        `;

        params.push(jenis);

    }
}

    if (pic) {
        sql += `
            AND TRIM(COALESCE(qc_name, '')) = TRIM(?)
        `;
        params.push(pic);
    }

    sql += `
        ORDER BY no ASC
    `;

    return db.prepare(sql).all(...params);

};
/**
 * Ambil 1 Inventaris berdasarkan ID
 */
exports.getById = (id) => {

    return db.prepare(`
        SELECT *
        FROM inventaris
        WHERE id = ?
    `).get(id);

};
// =====================================
// =====================================
// Cari Barang berdasarkan NF pada Batch Aktif
// =====================================

exports.findByNF = (barcode) => {

    return db.prepare(`
        SELECT *
        FROM inventaris
        WHERE
            TRIM(nf)=TRIM(?)
            OR
            TRIM(imei)=TRIM(?)
        LIMIT 1
    `).get(
        barcode,
        barcode
    );

};
// =====================================
// Cari dari banyak kandidat OCR
// Prioritas:
// 1. Inventory PENDING
// 2. Batch ACTIVE
// 3. Jika lebih dari 1 kandidat/item cocok,
//    jangan asal pilih
// =====================================

exports.findByCandidates = (candidates) => {

    if (!Array.isArray(candidates) || candidates.length === 0) {
        return null;
    }

    for (const barcode of candidates) {

        const rows = db.prepare(`
            SELECT
                i.*,
                b.batch_code,
                b.company AS batch_company,
                b.status AS batch_status
            FROM inventaris i
            INNER JOIN batch b
                ON b.id = i.batch_id
            WHERE
                (
                    TRIM(i.nf) = TRIM(?)
                    OR
                    TRIM(i.imei) = TRIM(?)
                )
                AND b.status = 'ACTIVE'
            ORDER BY
                CASE
                    WHEN i.status = 'PENDING' THEN 0
                    ELSE 1
                END,
                i.id DESC
        `).all(
            barcode,
            barcode
        );

        if (!rows.length) {
            continue;
        }

        // =====================================
        // Prioritaskan item PENDING
        // =====================================

        const pendingRows = rows.filter(
            item => item.status === "PENDING"
        );

        // =====================================
        // Jika hanya ada 1 PENDING
        // → aman dipilih
        // =====================================

        if (pendingRows.length === 1) {

            return {
                item: pendingRows[0],
                barcode,
                ambiguous: false
            };

        }

        // =====================================
        // Jika ada >1 PENDING
        // → jangan tebak
        // =====================================

        if (pendingRows.length > 1) {

            return {
                item: null,
                barcode,
                ambiguous: true,
                matches: pendingRows
            };

        }

        // =====================================
        // Kalau tidak ada PENDING,
        // berarti semua sudah diproses
        // → tetap ambil satu untuk memberi
        // informasi status lama
        // =====================================

        return {
            item: rows[0],
            barcode,
            ambiguous: false
        };
    }

    return null;
};
// =====================================
// OCR - Update Status QC berdasarkan ID
// =====================================

// =====================================
// OCR - Update Status + QC berdasarkan ID
// =====================================

exports.updateStatusById = (
    id,
    status,
    rejectReason,
    photoPath,
    qc = {}
) => {

    if (!id) {
        throw new Error(
            "ID inventaris tidak ditemukan."
        );
    }

    const result = db.prepare(`
        UPDATE inventaris
        SET
            status = ?,
            reject_reason = ?,
            qc_name = ?,
            ssd = ?,
            ssd_health = ?,
            bh = ?,
            photo_path = ?,
            last_qc = datetime('now','localtime'),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
        AND status = 'PENDING'
    `).run(

        status,

        rejectReason || "",

        // ==========================
        // DATA QC
        // ==========================

        qc.nama || null,

        qc.ssd || null,

        qc.sh || null,

        qc.bh || null,

        // ==========================
        // FOTO BARCODE
        // ==========================

        photoPath || null,

        id
    );

    if (result.changes === 0) {

        throw new Error(
            "Inventaris tidak dapat diupdate. " +
            "Data mungkin sudah diproses."
        );

    }

    return result;
};
// =====================================
// Cek NF pada Batch
// =====================================


exports.findNFInBatch = (batchId, nf, imei) => {
    const normalizedNF = String(nf || "").trim();
    const normalizedIMEI = String(imei || "").trim();

    // Jangan mencari identitas yang kosong.
    if (!normalizedNF && !normalizedIMEI) {
        return undefined;
    }

    return db.prepare(`
        SELECT id
        FROM inventaris
        WHERE batch_id = ?
        AND (
            (? <> '' AND TRIM(nf) = ?)
            OR
            (? <> '' AND TRIM(COALESCE(imei, '')) = ?)
        )
        LIMIT 1
    `).get(
        batchId,
        normalizedNF,
        normalizedNF,
        normalizedIMEI,
        normalizedIMEI
    );
};

// =====================================
// Ambil Nomor Urut Terakhir
// =====================================

exports.getLastNo = (batchId) => {

    const row = db.prepare(`
        SELECT MAX(no) AS lastNo
        FROM inventaris
        WHERE batch_id = ?
    `).get(batchId);

    return row?.lastNo || 0;

};
// =====================================
// Import Tambahan (Append)
// =====================================


exports.insertInventarisAppend = (batchId, items) => {
    const stmt = db.prepare(`
        INSERT INTO inventaris (
            batch_id,
            no,
            tanggal_masuk,
            jenis,
            merk,
            type,
            nf,
            gen,
            ram,
            imei,
            status,
            reject_reason,
            company,
            updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `);

    let inserted = 0;
    let duplicate = 0;
    let nextNo = exports.getLastNo(batchId) + 1;

    const insertMany = db.transaction((rows) => {
        for (const item of rows) {
            // Nilai asli untuk disimpan
            const nf = String(item.nf || "").trim();
            const imei = String(item.imei || "").trim();

            // Nilai untuk pengecekan duplikat
            const nfKey = normalizeIdentifier(nf);
            const imeiKey = normalizeIdentifier(imei);

            // Periksa identitas yang sudah ada di batch.
            const exist = exports.findNFInBatch(
                batchId,
                nfKey,
                imeiKey
            );

            if (exist) {
                duplicate++;
                continue;
            }

            // Simpan nilai yang sudah dibersihkan.
            stmt.run(
                batchId,
                nextNo,
                item.tanggal_masuk,
                item.jenis,
                item.merk,
                item.type,
                nf,
                item.gen,
                item.ram,
                imei,
                "PENDING",
                "",
                item.company || "PGI"
            );

            inserted++;
            nextNo++;
        }
    });

    insertMany(items);

    db.prepare(`
        UPDATE batch
        SET total_item = (
            SELECT COUNT(*)
            FROM inventaris
            WHERE batch_id = ?
        )
        WHERE id = ?
    `).run(batchId, batchId);

    return { inserted, duplicate };
};

// =====================================
// Tutup Batch Aktif
// =====================================

exports.closeBatch = (company) => {

    return db.prepare(`
        UPDATE batch
        SET
            status = 'FINISHED',
            closed_at = datetime('now','localtime')
        WHERE company = ?
        AND status = 'ACTIVE'
    `).run(company);

};
// =====================================
// Cek apakah Batch Aktif boleh ditutup
// =====================================

exports.canCloseBatch = (company) => {

    const batch = exports.getActiveBatch(company);

    if (!batch) {

        return {
            canClose: false,
            pending: 0
        };

    }

    const row = db.prepare(`
        SELECT COUNT(*) AS total
        FROM inventaris
        WHERE batch_id = ?
        AND status = 'PENDING'
    `).get(batch.id);

    return {

        canClose: row.total === 0,

        pending: row.total

    };

};
// =====================================
// Manual QC dari Dashboard
// =====================================

exports.manualQC = (
    id,
    status,
    rejectReason,
    qcName,
    ssd,
    ssdHealth,
    bh,
    ram = ""
) => {

    const normalizedRam = String(ram || "").trim();

    // Validasi hanya RAM yang akan diisi manual. Jika RAM dari Excel
    // sudah ada (misalnya "8 GB"), jangan validasi atau ubah nilainya.
    const currentItem = db.prepare(`
        SELECT ram
        FROM inventaris
        WHERE id = ?
    `).get(id);

    if (!currentItem) {
        throw new Error("Data inventaris tidak ditemukan.");
    }

    const currentRam = String(currentItem.ram || "").trim();
    const currentRamIsFilled = currentRam !== "" && currentRam !== "-";

    if (
        !currentRamIsFilled &&
        normalizedRam !== "" &&
        !/^(?:[0-9]+|-)$/ .test(normalizedRam)
    ) {
        throw new Error("RAM hanya boleh berisi angka atau tanda -.");
    }

    // Jika RAM sudah ada dari Excel, pertahankan apa adanya.
    const ramToSave = currentRamIsFilled ? currentRam : normalizedRam;

    return db.prepare(`
        UPDATE inventaris
        SET
            ram = CASE
                WHEN TRIM(COALESCE(ram, '')) IN ('', '-') THEN ?
                ELSE ram
            END,
            status = ?,
            reject_reason = ?,
            qc_name = ?,
            ssd = ?,
            ssd_health = ?,
            bh = ?,
            last_qc = datetime('now','localtime'),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(

        ramToSave,
        status,

        status === "REJECT"
            ? rejectReason
            : "",

        qcName || null,
        ssd || null,
        ssdHealth || null,
        bh || null,

        id

    );

};
// =====================================
// Reset QC (Edit QC)
// =====================================

exports.resetQC = (id) => {

    return db.prepare(`
        UPDATE inventaris
        SET
            status = 'PENDING',
            reject_reason = '',
            qc_name = NULL,
            ssd = NULL,
            ssd_health = NULL,
            bh = NULL,
            last_qc = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(id);

};


/**
 * Bulk DONE khusus Handphone dan Tablet.
 * Hanya mengubah PENDING dalam batch ACTIVE milik company terkait.
 */
exports.bulkDoneMobileTablet = (batchId, company) => {
    const run = db.transaction(() => {
        const batch = db.prepare(`
            SELECT id, company, status, batch_code
            FROM batch
            WHERE id = ?
              AND company = ?
              AND status = 'ACTIVE'
        `).get(batchId, company);

        if (!batch) {
            throw new Error("Batch aktif tidak ditemukan atau akses ditolak.");
        }

        const result = db.prepare(`
            UPDATE inventaris
            SET
                status = 'DONE',
                last_qc = datetime('now', 'localtime'),
                updated_at = CURRENT_TIMESTAMP
            WHERE batch_id = ?
              AND company = ?
              AND status = 'PENDING'
              AND LOWER(TRIM(COALESCE(jenis, ''))) IN ('handphone', 'tablet')
        `).run(batchId, company);

        return {
            batch,
            updated: result.changes
        };
    });

    return run();
};

// ==========================================
// GET HANDOVER SUMMARY BY BATCH
// ==========================================

exports.getHandoverSummaryByBatch = (batchId) => {
    return db.prepare(`
        SELECT
            jenis,
            COUNT(*) AS qty
        FROM inventaris
        WHERE batch_id = ?
        GROUP BY jenis
        ORDER BY jenis ASC
    `).all(batchId);
};
