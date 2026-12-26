
const holidays = require("../config/holidays.json");

function getTodayKey() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const values = Object.fromEntries(
        parts.map(part => [part.type, part.value])
    );

    return `${values.year}-${values.month}-${values.day}`;
}

function getHolidayInfo(dateString) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateString || ""))) {
        return { valid: false };
    }

    const date = new Date(`${dateString}T00:00:00.000Z`);

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== dateString
    ) {
        return { valid: false };
    }

    // Minggu selalu dilarang untuk semua role.
    if (date.getUTCDay() === 0) {
        return {
            valid: true,
            isSunday: true,
            isHoliday: false,
            type: "SUNDAY",
            name: "Hari Minggu"
        };
    }

    const yearData = holidays[dateString.slice(0, 4)] || {};

    if (yearData.national?.[dateString]) {
        return {
            valid: true,
            isSunday: false,
            isHoliday: true,
            type: "NATIONAL",
            name: yearData.national[dateString]
        };
    }

    if (yearData.collectiveLeave?.[dateString]) {
        return {
            valid: true,
            isSunday: false,
            isHoliday: true,
            type: "COLLECTIVE_LEAVE",
            name: yearData.collectiveLeave[dateString]
        };
    }

    return {
        valid: true,
        isSunday: false,
        isHoliday: false,
        type: null,
        name: null
    };
}

function validateBookingDate(dateString, role, urgent, reason) {
    const normalizedRole = String(role || "").trim().toUpperCase();
    const info = getHolidayInfo(dateString);

    if (!info.valid) {
        return {
            allowed: false,
            message: "Format tanggal booking tidak valid."
        };
    }

    // BACKDATE: hanya IT, maksimal 7 hari.
    const today = getTodayKey();

    if (dateString < today) {
        if (normalizedRole !== "IT") {
            return {
                allowed: false,
                message: "Booking tanggal lampau hanya diperbolehkan untuk Staff IT."
            };
        }

        const selectedTime = Date.parse(`${dateString}T00:00:00.000Z`);
        const todayTime = Date.parse(`${today}T00:00:00.000Z`);
        const daysBack = Math.floor(
            (todayTime - selectedTime) / 86400000
        );

        if (daysBack > 7) {
            return {
                allowed: false,
                message: "Booking backdate maksimal 7 hari ke belakang."
            };
        }
    }

    // Minggu tetap dilarang untuk semua role, termasuk IT.
    if (info.isSunday) {
        return {
            allowed: false,
            message: "Booking pada hari Minggu tidak diperbolehkan."
        };
    }

    // Hari libur nasional dan cuti bersama.
    if (info.isHoliday) {
        if (normalizedRole !== "IT") {
            return {
                allowed: false,
                message: `${info.name}. Booking hanya diperbolehkan untuk Staff IT dengan kebutuhan urgent.`
            };
        }

        if (urgent !== true && urgent !== 1) {
            return {
                allowed: false,
                message: "Booking pada hari libur wajib ditandai sebagai urgent."
            };
        }

        if (!String(reason || "").trim()) {
            return {
                allowed: false,
                message: "Alasan booking urgent wajib diisi."
            };
        }
    }

    return {
        allowed: true,
        holiday: info
    };
}

module.exports = {
    getHolidayInfo,
    validateBookingDate
};
