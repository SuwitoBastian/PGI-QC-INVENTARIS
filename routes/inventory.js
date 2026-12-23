const express = require("express");

const router = express.Router();

const inventoryController = require("../controllers/inventoryController");

// Daftar Inventaris
router.get("/", inventoryController.index);

// Cetak Label QC satuan
router.get(
    "/:id/label",
    inventoryController.printLabel
);

router.post(
    "/bulk-done",
    inventoryController.bulkDoneMobileTablet
);


// Cetak Label QC massal
router.post(
    "/label/bulk",
    inventoryController.printBulkLabels
);

// Detail Inventaris
router.get("/:id", inventoryController.detail);

router.post("/:id/edit-qc", inventoryController.editQC);

// ===========================
// Manual QC
// ===========================
router.post(
    "/:id/manual-qc",
    inventoryController.manualQC
);

module.exports = router;