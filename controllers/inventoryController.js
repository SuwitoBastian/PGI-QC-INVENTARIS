const inventoryService = require("../services/inventoryService");
const activityService = require("../services/activityService");
const handoverService = require("../services/handoverService");
const digitalSignatureService =
    require("../services/digitalSignatureService");
const labelPdfService = require("../services/labelPdfService");

// ===========================
// Helper
// ===========================

function getCompany(req) {
    return String(req.company || "").trim().toUpperCase();
}

function isValidCompany(company) {
    return ["PGI", "PEI"].includes(company);
}

function isAuthorizedItem(item, company) {
    return item && item.company === company;
}


// ===========================
// Halaman Inventaris
// ===========================

exports.index = (req, res) => {

    const company = getCompany(req);

    if (!isValidCompany(company)) {
        return res.status(403).send("Company tidak valid.");
    }

    const batch = inventoryService.getActiveBatch(company);

    if (!batch) {
        return res.redirect("/");
    }

    const keyword = req.query.keyword || "";
    const status = req.query.status || "";
    const jenis = req.query.jenis || "";
    const pic = req.query.pic || "";
    const picOptions = inventoryService.getQcNamesByBatch(batch.id);

    const items = inventoryService.searchInventaris(
        batch.id,
        keyword,
        status,
        jenis,
        pic
    );

    // ==========================================
    // HANDOVER GATE
    // Company wajib memiliki GA → IT APPROVED
    // ==========================================

    let handoverLocked = false;

    if (batch.company === company) {

        const gaToItApproved =
            handoverService.isGaToItApproved(batch.id);

        handoverLocked = !gaToItApproved;
    }

    return res.render("inventaris", {

        batch,
        items,

        keyword,
        status,
        jenis,
        pic,
        picOptions,

        isHistory: false,

        currentPage: "inventaris",

        // TRUE = halaman inventaris terkunci
        // FALSE = inventaris normal
        handoverLocked

    });

};


// ===========================
// Detail Inventaris
// ===========================

exports.detail = (req, res) => {

    const company = getCompany(req);

    if (!isValidCompany(company)) {
        return res.status(403).send("Company tidak valid.");
    }

    const item =
        inventoryService.getById(req.params.id);

    if (!item) {

        return res.status(404).send(
            "Data tidak ditemukan"
        );

    }

    // =====================================
    // COMPANY AUTHORIZATION
    // User hanya boleh melihat inventory
    // milik company yang sedang aktif.
    // =====================================

    if (!isAuthorizedItem(item, company)) {

        return res.status(403).send(
            "Anda tidak memiliki akses ke data inventaris ini."
        );

    }

    // =====================================
    // GATE TANDA TERIMA GA → IT
    // =====================================

    const gaToItApproved =
        handoverService.isGaToItApproved(
            item.batch_id
        );

    if (!gaToItApproved) {

        return res.redirect(
            `/inventaris?error=handover-required`
        );

    }

    const signatures =
        digitalSignatureService.getActiveSignatures();

    const itSignatures = signatures.filter(
        signature =>
            String(signature.jabatan || "")
                .trim()
                .toLowerCase() === "it support"
    );

    return res.render("detail", {

        item,

        signatures: itSignatures,

        currentPage:
            "inventaris",

        success:
            req.query.success || null,

        error:
            req.query.error || null

    });

};

// ===========================
// Cetak Label QC
// ===========================

exports.printLabel = async (req, res) => {

    try {

        const company = getCompany(req);

        if (!isValidCompany(company)) {
            return res.status(403).send(
                "Company tidak valid."
            );
        }


        const item =
            inventoryService.getById(
                req.params.id
            );


        if (!item) {

            return res.status(404).send(
                "Data inventaris tidak ditemukan."
            );

        }


        // =====================================
        // COMPANY AUTHORIZATION
        // =====================================

        if (!isAuthorizedItem(item, company)) {

            return res.status(403).send(
                "Anda tidak memiliki akses ke data inventaris ini."
            );

        }


        // =====================================
        // LABEL HANYA UNTUK QC SELESAI
        // =====================================

        if (
            item.status !== "DONE" &&
            item.status !== "REJECT"
        ) {

            return res.status(400).send(
                "Label hanya dapat dicetak setelah QC selesai."
            );

        }


        // =====================================
        // VALIDASI DATA QC
        // =====================================

        if (
            !item.qc_name ||
            !item.ssd ||
            !item.ssd_health ||
            !item.bh
        ) {

            return res.status(400).send(
                "Data detail QC belum lengkap."
            );

        }


        // =====================================
        // GENERATE LABEL
        // =====================================

        const result =
            await labelPdfService.generateLabel(
                item
            );


        // =====================================
        // KIRIM PDF
        // =====================================

        return res.sendFile(
            result.filePath
        );


    } catch (error) {

        console.error(
            "❌ printLabel error:",
            error
        );


        return res.status(500).send(
            "Gagal membuat label QC."
        );

    }

};


// ===========================
// Cetak Label QC Massal (DONE)
// ===========================

exports.printBulkLabels = async (req, res) => {
    try {
        const company = getCompany(req);

        if (!isValidCompany(company)) {
            return res.status(403).send("Company tidak valid.");
        }

        const batch = inventoryService.getActiveBatch(company);
        if (!batch) {
            return res.status(404).send("Batch aktif tidak ditemukan.");
        }

        const pic = String(req.body.pic || "").trim();
        const keyword = String(req.body.keyword || "").trim();
        const jenis = String(req.body.jenis || "").trim();

        if (!pic) {
            return res.status(400).send("Pilih Nama PIC terlebih dahulu.");
        }

        // Ambil seluruh hasil filter dari database (tidak terbatas pagination DataTables).
        const items = inventoryService.searchInventaris(
            batch.id,
            keyword,
            "DONE",
            jenis,
            pic
        );

        if (!items.length) {
            return res.status(404).send("Tidak ada inventaris DONE untuk PIC yang dipilih.");
        }

        // Validasi setiap item agar satu data QC yang tidak lengkap tidak menghasilkan label kosong.
        const incomplete = items.filter(item =>
            !item.qc_name ||
            !item.ssd ||
            !item.ssd_health ||
            !item.bh
        );

        if (incomplete.length) {
            const refs = incomplete
                .map(item => item.nf || item.imei || `ID ${item.id}`)
                .join(", ");
            return res.status(400).send(
                `Ada ${incomplete.length} data DONE yang detail QC-nya belum lengkap: ${refs}. Lengkapi data tersebut sebelum cetak massal.`
            );
        }

        // Pastikan semua data masih berada pada company dan batch aktif yang sama.
        if (items.some(item => item.company !== company || item.batch_id !== batch.id || item.status !== "DONE")) {
            return res.status(403).send("Data label tidak sesuai dengan company atau batch aktif.");
        }

        const result = await labelPdfService.generateLabels(items);

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `inline; filename="label_done_${batch.batch_code}_${Date.now()}.pdf"`);
        return res.sendFile(result.filePath);

    } catch (error) {
        console.error("❌ printBulkLabels error:", error);
        return res.status(500).send("Gagal membuat PDF label massal.");
    }
};


// ===========================
// Manual QC
// ===========================

exports.manualQC = (req, res) => {

    const id =
        req.params.id;

    const status =
        req.body.status;

    const rejectReason =
        (
            req.body.reject_reason ||
            ""
        ).trim();

    const qcName =
    (
        req.body.qc_name ||
        ""
    ).trim();

    const ssd =
        (
            req.body.ssd ||
            ""
        ).trim();

    const ssdHealth =
        (
            req.body.ssd_health ||
            ""
        ).trim();

    const bh =
        (
            req.body.bh ||
            ""
        ).trim();

    const submittedRam = String(req.body.ram || "").trim();

    const company = getCompany(req);

    if (!isValidCompany(company)) {
        return res.status(403).send("Company tidak valid.");
    }


    // =====================================
    // Reject wajib memiliki alasan
    // =====================================

    if (
        status === "REJECT" &&
        !rejectReason
    ) {

        return res.redirect(
            `/inventaris/${id}?error=reject-required`
        );

    }


    // =====================================
    // Status QC harus valid
    // =====================================

    if (
        status !== "DONE" &&
        status !== "REJECT"
    ) {

        return res.redirect(
            `/inventaris/${id}?error=invalid-status`
        );

    }

    // =====================================
    // Ambil data inventaris
    // =====================================

    const item =
        inventoryService.getById(id);

    if (!item) {

        return res.redirect(
            "/inventaris?error=not-found"
        );

    }


    // =====================================
    // COMPANY AUTHORIZATION
    // Jangan pernah mengizinkan user
    // mengubah inventory company lain.
    // =====================================

    if (!isAuthorizedItem(item, company)) {

        return res.status(403).send(
            "Anda tidak memiliki akses ke data inventaris ini."
        );

    }


    // =====================================
    // VALIDASI RAM MANUAL
    // RAM dari Excel tidak boleh diubah. Jika RAM kosong,
    // input manual hanya boleh berupa angka atau tanda '-'.
    // =====================================

    const existingRam = String(item.ram || "").trim();
    const ramIsFilled = existingRam !== "" && existingRam !== "-";

    if (!ramIsFilled && submittedRam !== "" && !/^(?:[0-9]+|-)$/ .test(submittedRam)) {
        return res.redirect(`/inventaris/${id}?error=invalid-ram`);
    }

    // Nilai '-' di database diperlakukan sebagai placeholder kosong,
    // sehingga petugas tetap dapat mengisi RAM secara manual.
    const ram = ramIsFilled ? existingRam : submittedRam;

    // =====================================
    // GATE TANDA TERIMA GA → IT
    // =====================================

    const gaToItApproved =
        handoverService.isGaToItApproved(
            item.batch_id
        );

    if (!gaToItApproved) {

        return res.redirect(
            `/inventaris/${id}?error=handover-required`
        );

    }


    // =====================================
    // Hanya PENDING yang boleh di-QC
    // =====================================

    if (
        item.status !== "PENDING"
    ) {

        return res.redirect(
            `/inventaris/${id}?error=already-qc`
        );

    }


    // =====================================
    // Update QC
    // =====================================

    const result =
        inventoryService.manualQC(
            id,
            status,
            rejectReason,
            qcName,
            ssd,
            ssdHealth,
            bh,
            ram
        );


    // =====================================
    // ACTIVITY LOG
    // =====================================

    try {

        if (result && result.changes > 0) {

            if (status === "DONE") {

                activityService.createActivity({

                    company:
                        item.company,

                    type:
                        "QC_DONE",

                    title:
                        "QC Selesai",

                    message:
                        `${item.company} - ` +
                        `${item.jenis || "Asset"} ` +
                        `${item.nf || item.imei || "-"}` +
                        ` dinyatakan DONE.`,

                    reference_id:
                        item.id

                });

            }


            if (status === "REJECT") {

                activityService.createActivity({

                    company:
                        item.company,

                    type:
                        "QC_REJECT",

                    title:
                        "QC Reject",

                    message:
                        `${item.company} - ` +
                        `${item.jenis || "Asset"} ` +
                        `${item.nf || item.imei || "-"}` +
                        ` dinyatakan REJECT.` +
                        ` Alasan: ${rejectReason}`,

                    reference_id:
                        item.id

                });

            }

        }

    } catch (activityError) {

        console.error(
            "⚠️ Gagal membuat activity log QC:",
            activityError
        );

    }


    // =====================================
    // Response
    // =====================================

    return res.redirect(
        `/inventaris/${id}?success=${status.toLowerCase()}`
    );

};


// ===========================
// Edit / Reset QC
// ===========================

exports.editQC = (req, res) => {

    const id =
        req.params.id;

    const company = getCompany(req);

    if (!isValidCompany(company)) {
        return res.status(403).send("Company tidak valid.");
    }


    const item =
        inventoryService.getById(id);


    if (!item) {

        return res.redirect(
            "/inventaris?error=not-found"
        );

    }


    // =====================================
    // COMPANY AUTHORIZATION
    // =====================================

    if (!isAuthorizedItem(item, company)) {

        return res.status(403).send(
            "Anda tidak memiliki akses ke data inventaris ini."
        );

    }


    // =====================================
    // GATE TANDA TERIMA GA → IT
    // =====================================

    const gaToItApproved =
        handoverService.isGaToItApproved(
            item.batch_id
        );

    if (!gaToItApproved) {

        return res.redirect(
            `/inventaris/${id}?error=handover-required`
        );

    }


    // =====================================
    // Hanya hasil QC yang boleh di-reset
    // =====================================

    if (
        item.status === "PENDING"
    ) {

        return res.redirect(
            `/inventaris/${id}?error=already-pending`
        );

    }


    // =====================================
    // Reset QC
    // =====================================

    const result =
        inventoryService.resetQC(id);


    // =====================================
    // ACTIVITY LOG
    // =====================================

    try {

        if (result && result.changes > 0) {

            activityService.createActivity({

                company:
                    item.company,

                type:
                    "QC_RESET",

                title:
                    "QC Diulang",

                message:
                    `${item.company} - ` +
                    `${item.jenis || "Asset"} ` +
                    `${item.nf || item.imei || "-"}` +
                    ` dikembalikan ke status PENDING ` +
                    `untuk pemeriksaan ulang.`,

                reference_id:
                    item.id

            });

        }

    } catch (activityError) {

        console.error(
            "⚠️ Gagal membuat activity log reset QC:",
            activityError
        );

    }


    return res.redirect(
        `/inventaris/${id}?success=edit`
    );

};

exports.bulkDoneMobileTablet = (req, res) => {
    try {
        const company = getCompany(req);

        if (!isValidCompany(company)) {
            return res.status(403).json({
                success: false,
                message: "Company tidak valid."
            });
        }

        const batch = inventoryService.getActiveBatch(company);

        if (!batch) {
            return res.status(404).json({
                success: false,
                message: "Batch aktif tidak ditemukan."
            });
        }

        // Pastikan tanda terima GA → IT sudah disetujui.
        if (!handoverService.isGaToItApproved(batch.id)) {
            return res.status(403).json({
                success: false,
                message: "Bulk DONE tidak dapat dilakukan sebelum handover GA ke IT disetujui."
            });
        }

        const result = inventoryService.bulkDoneMobileTablet(
            batch.id,
            company
        );

        if (result.updated > 0) {
            try {
                activityService.createActivity({
                    company,
                    type: "QC_BULK_DONE",
                    title: "Bulk QC Selesai",
                    message:
                        `${result.updated} inventaris Handphone/Tablet ` +
                        `pada batch ${result.batch.batch_code} ` +
                        `diubah dari PENDING menjadi DONE.`,
                    reference_id: result.batch.id
                });
            } catch (activityError) {
                console.error("Gagal membuat activity log Bulk DONE:", activityError);
            }
        }

        return res.json({
            success: true,
            updated: result.updated,
            message: result.updated > 0
                ? `${result.updated} data Handphone/Tablet berhasil ditandai DONE.`
                : "Tidak ada data PENDING Handphone/Tablet pada batch ini."
        });

    } catch (error) {
        console.error("bulkDoneMobileTablet error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Gagal melakukan Bulk DONE."
        });
    }
};
