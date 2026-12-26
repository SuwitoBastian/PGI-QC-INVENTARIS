// =====================================
// CALENDAR PAGE CONTROLLER
// =====================================

const fs = require("fs");
const path = require("path");

function index(req, res) {
    const company = req.company || "PGI";

    const user = req.user || req.session?.user || {};

    const role = String(user.role || "")
        .trim()
        .toUpperCase();

    // Ambil data hari libur
    const holidayPath = path.join(
        __dirname,
        "../config/holidays.json"
    );

    let holidays = {};

    try {
        holidays = JSON.parse(
            fs.readFileSync(holidayPath, "utf8")
        );
    } catch (error) {
        console.error(
            "GAGAL MEMBACA HOLIDAYS.JSON:",
            error.message
        );
    }

    res.render("calendar", {
        company,
        currentPage: "calendar",
        role,
        holidays
    });
}

module.exports = {
    index
};