const ExcelJS = require("exceljs");
const db = require("../config/database");

// ======================================================
// HEADER LAPORAN
// ======================================================

function createReportHeader(
    sheet,
    batch,
    company,
    jenis,
    items
){

    const done = items.filter(x => x.status === "DONE").length;
    const pending = items.filter(x => x.status === "PENDING").length;
    const reject = items.filter(x => x.status === "REJECT").length;

    // Judul
    sheet.mergeCells("A1:L1");
    sheet.getCell("A1").value =
        "LAPORAN HASIL QC INVENTARIS IT SUPPORT";

    sheet.mergeCells("A2:L2");
    sheet.getCell("A2").value =
    company === "PGI"
        ? "PUSAT GADAI INDONESIA"
        : "PUSAT EMAS INDONESIA";

    // Informasi
    sheet.getCell("A4").value = "Batch";
    sheet.getCell("B4").value = batch.batch_name;

    sheet.getCell("A5").value = "Tanggal Export";
    sheet.getCell("B5").value =
        new Date().toLocaleString("id-ID",{
            timeZone:"Asia/Jakarta"
        }) + " WIB";

    sheet.getCell("A6").value = "Jenis Inventaris";
    sheet.getCell("B6").value = jenis;

    sheet.getCell("A7").value = "Total Data";
    sheet.getCell("B7").value = items.length;

    sheet.getCell("D4").value = "Done";
    sheet.getCell("E4").value = done;

    sheet.getCell("D5").value = "Pending";
    sheet.getCell("E5").value = pending;

    sheet.getCell("D6").value = "Reject";
    sheet.getCell("E6").value = reject;

}
// ======================================================
// STYLE HEADER LAPORAN
// ======================================================

function styleReportHeader(sheet){

    sheet.getCell("A1").font = {

        bold:true,
        size:16

    };

    sheet.getCell("A2").font = {

        bold:true,
        size:13

    };

    sheet.getCell("A1").alignment = {

        horizontal:"center"

    };

    sheet.getCell("A2").alignment = {

        horizontal:"center"

    };

}
// ======================================================
// HEADER TABEL
// ======================================================

function createTableHeader(sheet){

    const row = sheet.getRow(9);

    row.values = [

        "No",

        "Tanggal Masuk",

        "Tanggal Selesai",

        "Jenis",

        "Merk",

        "Merk & Type",

        "Nomor Faktur",

        "Processor / Gen",

        "RAM",

        "IMEI",

        "Status QC",

        "Alasan Reject"

    ];

}
// ======================================================
// STYLE HEADER TABEL
// ======================================================

function styleTableHeader(sheet){

    const row = sheet.getRow(9);

    row.height = 22;

    row.eachCell(cell=>{

        cell.font={

            bold:true,

            color:{
                argb:"FF000000"
            }

        };

        cell.fill={

            type:"pattern",

            pattern:"solid",

            fgColor:{
                argb:"FF0D6EFD"
            }

        };

        cell.alignment={

            horizontal:"center",

            vertical:"middle"

        };

        cell.border={

            top:{style:"thin"},

            left:{style:"thin"},

            right:{style:"thin"},

            bottom:{style:"thin"}

        };

    });

}
// ======================================================
// ISI DATA
// ======================================================
function formatJenis(jenis){

    const value = (jenis || "").toLowerCase().trim();

    const labels = {
        "laptop": "Laptop",
        "handphone": "Handphone",
        "tablet": "Tablet",
        "pc all in one": "PC All in One"
    };

    return labels[value] || jenis || "-";
}

function formatTanggal(value) {
    if (value === null || value === undefined || value === "") {
        return "-";
    }

    const text = String(value).trim();

    // Serial date Excel
    const number = Number(text);

    if (Number.isFinite(number) && number > 0) {
        const date = new Date(
            Date.UTC(1899, 11, 30) + Math.round(number * 86400000)
        );

        return formatTanggal(date.toISOString().slice(0, 10));
    }

    // Format YYYY-MM-DD atau YYYY-MM-DD HH:mm:ss
    const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (isoMatch) {
        const date = new Date(
            Date.UTC(
                Number(isoMatch[1]),
                Number(isoMatch[2]) - 1,
                Number(isoMatch[3])
            )
        );

        return date.toLocaleDateString("id-ID", {
            timeZone: "UTC",
            day: "2-digit",
            month: "long",
            year: "numeric"
        });
    }

    // Jika sudah berupa tanggal Indonesia
    return text;
}

function parseTanggalUrut(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    // Jika berupa Date
    if (value instanceof Date) {
        return value.getTime();
    }

    const text = String(value).trim();

    // Excel serial date
    if (/^\d+(\.\d+)?$/.test(text)) {
        const number = Number(text);

        if (number > 0) {
            return Date.UTC(1899, 11, 30) +
                Math.round(number * 86400000);
        }
    }

    // Format ISO: YYYY-MM-DD
    const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);

    if (iso) {
        return Date.UTC(
            Number(iso[1]),
            Number(iso[2]) - 1,
            Number(iso[3])
        );
    }

    // Format tanggal Indonesia: DD NamaBulan YYYY
    const bulan = {
        januari: 0,
        februari: 1,
        maret: 2,
        april: 3,
        mei: 4,
        juni: 5,
        juli: 6,
        agustus: 7,
        september: 8,
        oktober: 9,
        november: 10,
        desember: 11
    };

    const indonesia = text.match(
        /^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/i
    );

    if (indonesia) {
        const day = Number(indonesia[1]);
        const month = bulan[indonesia[2].toLowerCase()];
        const year = Number(indonesia[3]);

        if (month !== undefined) {
            return Date.UTC(year, month, day);
        }
    }

    return null;
}

function fillData(sheet, items){

    let rowNumber = 10;

    items.forEach(item => {

        const row = sheet.getRow(rowNumber);

        row.values = [

            rowNumber - 9,

            formatTanggal(item.tanggal_masuk),

            formatTanggal(item.last_qc),

            formatJenis(item.jenis),

            item.merk || "-",

            item.type || "-",

            item.nf || "-",

            item.gen || "-",

            item.ram || "-",

            item.imei || "-",

            item.status || "-",

            item.reject_reason || "-"

        ];

        row.eachCell(cell => {

            cell.border = {

                top:{style:"thin"},
                left:{style:"thin"},
                right:{style:"thin"},
                bottom:{style:"thin"}

            };

            cell.alignment = {

                vertical:"middle"

            };

        });

        // Kolom yang dirata tengah
        [1,2,3,4,8,9,10,11].forEach(col => {

            row.getCell(col).alignment = {

                horizontal:"center",
                vertical:"middle"

            };

        });

        // Highlight REJECT
        if(item.status === "REJECT"){

            row.eachCell(cell => {

                cell.fill = {

                    type:"pattern",
                    pattern:"solid",

                    fgColor:{
                        argb:"FFFF0000"
                    }

                };

                cell.font = {

                    color:{
                        argb:"FFFFFFFF"
                    }

                };

            });

        }

        rowNumber++;

    });

}
// ======================================================
// AUTO WIDTH
// ======================================================

function autoWidth(sheet){

    sheet.getColumn(1).width = 6;   // No

    sheet.getColumn(2).width = 18;  // Tanggal Masuk

    sheet.getColumn(3).width = 18;  // Tanggal Selesai

    sheet.getColumn(4).width = 15;  // Jenis

    sheet.getColumn(5).width = 18;  // Merk

    sheet.getColumn(6).width = 35;  // Merk & Type

    sheet.getColumn(7).width = 22;  // Nomor Faktur

    sheet.getColumn(8).width = 18;  // Processor / Gen

    sheet.getColumn(9).width = 12;  // RAM

    sheet.getColumn(10).width = 22; // IMEI

    sheet.getColumn(11).width = 14; // Status

    sheet.getColumn(12).width = 35; // Alasan Reject

}
// ======================================================
// AUTO FILTER
// ======================================================

function autoFilter(sheet){

    sheet.autoFilter = {

        from:"A9",

        to:"L9"

    };

}
// ======================================================
// EXPORT EXCEL
// ======================================================

exports.exportExcel = async (company, res) => {

    // ===============================
    // Ambil Batch Aktif
    // ===============================

    const batch = db.prepare(`
        SELECT *
        FROM batch
        WHERE company = ?
        AND status='ACTIVE'
        LIMIT 1
    `).get(company);

    if(!batch){

        throw new Error("Batch aktif tidak ditemukan.");

    }

    // ===============================
    // Ambil Data Inventaris
    // ===============================

    const items = db.prepare(`
        SELECT *
        FROM inventaris
        WHERE batch_id = ?
        ORDER BY no ASC
    `).all(batch.id);

    // ===============================
    // Pisahkan Laptop & Handphone
    // ===============================

    const laptops = items.filter(item => {

        const jenis = String(item.jenis || "")
            .trim()
            .toLowerCase();

        return jenis === "laptop"
            || jenis.startsWith("laptop ")
            || jenis === "pc all in one";

    });

    const handphones = items.filter(item => {

        const jenis = (item.jenis || "").toLowerCase();

        return jenis === "handphone"
            || jenis === "tablet";

    });

    // ===============================
    // Workbook
    // ===============================

    const workbook = new ExcelJS.Workbook();

    workbook.creator = "Monitoring QC Inventaris";

    workbook.created = new Date();

    workbook.modified = new Date();

    workbook.company =
    company === "PGI"
        ? "Pusat Gadai Indonesia"
        : "Pusat Emas Indonesia";

    workbook.subject = "Laporan Hasil QC Inventaris";

    workbook.title = "QC Inventaris";

    workbook.category = "QC";
    // ===============================
    // SHEET LAPTOP
    // ===============================

    const sheetLaptop =
    workbook.addWorksheet("Laptop");

        createReportHeader(
            sheetLaptop,
            batch,
            company,
            "Laptop",
            laptops
        );

        styleReportHeader(sheetLaptop);

        createTableHeader(sheetLaptop);

        styleTableHeader(sheetLaptop);

        fillData(
            sheetLaptop,
            laptops
        );

        autoWidth(sheetLaptop);

        autoFilter(sheetLaptop);
    // ===============================
    // SHEET HANDPHONE
    // ===============================

    const sheetHandphone =
        workbook.addWorksheet("Handphone");

            createReportHeader(
            sheetHandphone,
            batch,
            company,
            "Handphone",
            handphones
        );

        styleReportHeader(sheetHandphone);

        createTableHeader(sheetHandphone);

        styleTableHeader(sheetHandphone);

        fillData(
            sheetHandphone,
            handphones
        );

        autoWidth(sheetHandphone);

        autoFilter(sheetHandphone);
        // ===============================
    // Nama File
    // ===============================

    const fileName =
    `QC_INV_${company}_${batch.batch_name.replace(/\s+/g,"_")}.xlsx`;

    // ===============================
    // Response Header
    // ===============================

    res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName}"`
    );

    // ===============================
    // Download
    // ===============================

    await workbook.xlsx.write(res);

    res.end();

};
exports.exportBatch = async (batchId, company, res) => {

    // ===============================
    // Ambil Batch Sesuai Company
    // ===============================

    const batch = db.prepare(`
        SELECT *
        FROM batch
        WHERE id = ?
        AND company = ?
    `).get(batchId, company);

    if (!batch) {

        throw new Error("Batch tidak ditemukan.");

    }

    // ===============================
    // Ambil Inventaris
    // ===============================

    const items = db.prepare(`
        SELECT *
        FROM inventaris
        WHERE batch_id = ?
        ORDER BY no ASC
    `).all(batch.id);

    const laptops = items.filter(item => {

        const jenis = String(item.jenis || "")
            .trim()
            .toLowerCase();

        return jenis === "laptop"
            || jenis.startsWith("laptop ")
            || jenis === "pc all in one";

    });

    const handphones = items.filter(item => {

        const jenis = (item.jenis || "").toLowerCase();

        return jenis === "handphone"
            || jenis === "tablet";

    });

    const workbook = new ExcelJS.Workbook();

    const sheetLaptop =
        workbook.addWorksheet("Laptop");

    createReportHeader(
        sheetLaptop,
        batch,
        batch.company,
        "Laptop",
        laptops
    );

    styleReportHeader(sheetLaptop);
    createTableHeader(sheetLaptop);
    styleTableHeader(sheetLaptop);
    fillData(sheetLaptop, laptops);
    autoWidth(sheetLaptop);
    autoFilter(sheetLaptop);

    const sheetHandphone =
        workbook.addWorksheet("Handphone");

    createReportHeader(
        sheetHandphone,
        batch,
        batch.company,
        "Handphone",
        handphones
    );

    styleReportHeader(sheetHandphone);
    createTableHeader(sheetHandphone);
    styleTableHeader(sheetHandphone);
    fillData(sheetHandphone, handphones);
    autoWidth(sheetHandphone);
    autoFilter(sheetHandphone);

    const fileName =
        `QC_INV_${batch.batch_code}.xlsx`;

    res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName}"`
    );

    await workbook.xlsx.write(res);

    res.end();

};


exports.exportHistory = async (
    scope,
    month,
    company,
    jenis,
    status,
    res
) => {

    // ======================================
    // VALIDASI SCOPE
    // ======================================

    if (!["month", "all"].includes(scope)) {
        throw new Error("Scope export tidak valid.");
    }

    const conditions = [
        "b.company = ?",
        "b.status = 'FINISHED'"
    ];

    const params = [company];

    // ======================================
    // FILTER BULAN
    // ======================================

    if (scope === "month") {
        conditions.push("substr(b.closed_at, 1, 7) = ?");
        params.push(month);
    }

    // ======================================
    // FILTER JENIS
    // ======================================

    if (jenis) {

        const jenisValue = String(jenis)
            .trim()
            .toLowerCase();

        if (jenisValue === "laptop") {
            conditions.push(
                "lower(trim(i.jenis)) LIKE 'laptop%'"
            );
        } else if (jenisValue === "pc all in one") {
            conditions.push(
                "lower(trim(i.jenis)) = ?"
            );
            params.push("pc all in one");
        } else if (
            jenisValue === "handphone" ||
            jenisValue === "tablet"
        ) {
            conditions.push(
                "lower(trim(i.jenis)) = ?"
            );
            params.push(jenisValue);
        } else {
            throw new Error("Filter jenis tidak valid.");
        }
    }

    // ======================================
    // FILTER STATUS
    // ======================================

    if (status) {

        const statusValue = String(status)
            .trim()
            .toUpperCase();

        if (!["DONE", "PENDING", "REJECT"].includes(statusValue)) {
            throw new Error("Filter status tidak valid.");
        }

        conditions.push("upper(i.status) = ?");
        params.push(statusValue);
    }

    // ======================================
    // AMBIL DATA INVENTARIS
    // ======================================

    const items = db.prepare(`
        SELECT
            i.*,
            b.closed_at AS batch_closed_at
        FROM inventaris i
        INNER JOIN batch b
            ON b.id = i.batch_id
        WHERE ${conditions.join(" AND ")}
        ORDER BY i.no ASC
    `).all(...params);

    // Urutkan berdasarkan tanggal masuk tertua ke terbaru
items.sort((a, b) => {
    const dateA = parseTanggalUrut(a.tanggal_masuk);
    const dateB = parseTanggalUrut(b.tanggal_masuk);

    // Tanggal kosong atau tidak valid diletakkan paling bawah
    if (dateA === null && dateB === null) return 0;
    if (dateA === null) return 1;
    if (dateB === null) return -1;

    return dateA - dateB ||
        String(a.batch_closed_at || "").localeCompare(
            String(b.batch_closed_at || "")
        ) ||
        Number(a.no || 0) - Number(b.no || 0);
});

    if (!items.length) {
        const error = new Error(
            "Tidak ada data inventaris untuk filter yang dipilih."
        );
        error.statusCode = 404;
        throw error;
    }

    // ======================================
    // PISAHKAN LAPTOP & HANDPHONE
    // ======================================

    const laptops = items.filter(item => {

        const value = String(item.jenis || "")
            .trim()
            .toLowerCase();

        return value.startsWith("laptop")
            || value === "pc all in one";

    });

    const handphones = items.filter(item => {

        const value = String(item.jenis || "")
            .trim()
            .toLowerCase();

        return value === "handphone"
            || value === "tablet";

    });

    // ======================================
    // INFORMASI HEADER
    // ======================================

    const batchInfo = {
        batch_name: scope === "all"
            ? "Semua Periode"
            : `Periode ${month}`
    };

    // ======================================
    // WORKBOOK
    // ======================================

    const workbook = new ExcelJS.Workbook();

    workbook.creator = "Monitoring QC Inventaris";
    workbook.created = new Date();
    workbook.modified = new Date();

    workbook.company =
        company === "PGI"
            ? "Pusat Gadai Indonesia"
            : "Pusat Emas Indonesia";

    workbook.subject = "Laporan Hasil QC Inventaris";
    workbook.title = "QC Inventaris";
    workbook.category = "QC";

    // ======================================
    // SHEET LAPTOP
    // ======================================

    const sheetLaptop = workbook.addWorksheet("Laptop");

    createReportHeader(
        sheetLaptop,
        batchInfo,
        company,
        "Laptop",
        laptops
    );

    styleReportHeader(sheetLaptop);
    createTableHeader(sheetLaptop);
    styleTableHeader(sheetLaptop);
    fillData(sheetLaptop, laptops);
    autoWidth(sheetLaptop);
    autoFilter(sheetLaptop);

    // ======================================
    // SHEET HANDPHONE
    // ======================================

    const sheetHandphone = workbook.addWorksheet("Handphone");

    createReportHeader(
        sheetHandphone,
        batchInfo,
        company,
        "Handphone",
        handphones
    );

    styleReportHeader(sheetHandphone);
    createTableHeader(sheetHandphone);
    styleTableHeader(sheetHandphone);
    fillData(sheetHandphone, handphones);
    autoWidth(sheetHandphone);
    autoFilter(sheetHandphone);

    // ======================================
    // NAMA FILE
    // ======================================

    const fileName = scope === "all"
        ? `QC_INV_${company}_SEMUA_PERIODE.xlsx`
        : `QC_INV_${company}_${month}.xlsx`;

    // ======================================
    // RESPONSE
    // ======================================

    res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName}"`
    );

    await workbook.xlsx.write(res);

    res.end();

};
