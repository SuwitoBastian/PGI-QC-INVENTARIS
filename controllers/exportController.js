const exportService = require("../services/exportService");

// ======================================
// Export Batch Aktif
// ======================================
exports.exportExcel = async (req, res) => {

    console.log("Company Export :", req.company);

    try {

        await exportService.exportExcel(req.company, res);

    } catch (err) {

        console.error(err);

        res.status(500).send("Export gagal.");

    }

};

// ======================================
// Export Batch History
// ======================================
// ======================================
// Export Batch History
// ======================================
exports.exportBatch = async (req, res) => {

    try {

        await exportService.exportBatch(
            req.params.id,
            req.company,
            res
        );

    } catch (err) {

        console.error(err);

        res.status(500).send("Export Batch gagal.");

    }

};

exports.exportHistory = async (req, res) => {

    try {

        const scope = String(req.query.scope || "month");
        const month = String(req.query.month || "");
        const jenis = String(req.query.jenis || "");
        const status = String(req.query.status || "");

        if (!["month", "all"].includes(scope)) {
            return res.status(400).send(
                "Pilihan periode export tidak valid."
            );
        }

        if (
            scope === "month" &&
            !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
        ) {
            return res.status(400).send(
                "Format bulan tidak valid."
            );
        }

        await exportService.exportHistory(
            scope,
            month,
            req.company,
            jenis,
            status,
            res
        );

    } catch (err) {

        console.error("Export History Error:", err);

        if (res.headersSent) {
            return;
        }

        res.status(err.statusCode || 500).send(
            err.message || "Export riwayat gagal."
        );

    }

};
