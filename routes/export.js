const express = require("express");
const router = express.Router();

const exportController = require("../controllers/exportController");

router.get(
    "/excel",
    exportController.exportExcel
);

router.get(
    "/batch/:id",
    exportController.exportBatch
);


router.get(
    "/history",
    exportController.exportHistory
);


module.exports = router;