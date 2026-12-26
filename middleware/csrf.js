const crypto = require("crypto");

function ensureCsrfToken(req, res, next) {
    if (req.session && !req.session.csrfToken) {
        req.session.csrfToken = crypto.randomBytes(24).toString("hex");
    }
    res.locals.csrfToken = req.session ? req.session.csrfToken : "";
    next();
}

function verifyCsrf(req, res, next) {
    const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
    if (safeMethods.has(req.method)) {
        return next();
    }

    const sessionToken = req.session ? req.session.csrfToken : null;
    const supplied =
        (req.body && req.body._csrf) ||
        req.headers["x-csrf-token"] ||
        req.headers["csrf-token"] ||
        (req.query && req.query._csrf);

    if (!sessionToken || !supplied || typeof supplied !== "string") {
        if (req.path.startsWith("/api/")) {
            return res.status(403).json({ error: "Invalid or missing CSRF token." });
        }
        return res.status(403).render("error", {
            title: "Session Expired",
            statusCode: 403,
            message: "Your form security token expired or was invalid. Please go back, refresh, and try again."
        });
    }

    const a = Buffer.from(sessionToken);
    const b = Buffer.from(supplied);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        if (req.path.startsWith("/api/")) {
            return res.status(403).json({ error: "Invalid CSRF token." });
        }
        return res.status(403).render("error", {
            title: "Invalid Request",
            statusCode: 403,
            message: "Request could not be verified. Please refresh the page and try again."
        });
    }

    return next();
}

module.exports = { ensureCsrfToken, verifyCsrf };
