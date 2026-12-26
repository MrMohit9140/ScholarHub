const logger = require("../config/logger");
const { env } = require("../config/env");

function notFoundHandler(req, res) {
    if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: "Resource not found." });
    }
    return res.status(404).render("default", {
        title: "Page Not Found"
    });
}

function errorHandler(err, req, res, _next) {
    const statusCode = err.statusCode || err.status || 500;

    if (statusCode >= 500) {
        logger.error("Unhandled server error", {
            path: req.path,
            method: req.method,
            statusCode,
            error: err.message,
            stack: env.IS_PROD ? undefined : err.stack
        });
    }

    const safeMessage = statusCode < 500
        ? err.message
        : "Something went wrong on our end. Please try again in a moment.";

    if (req.path.startsWith("/api/")) {
        return res.status(statusCode).json({ error: safeMessage });
    }

    return res.status(statusCode).render("error", {
        title: statusCode === 403 ? "Access Denied" : "Error",
        statusCode,
        message: safeMessage
    });
}

module.exports = { notFoundHandler, errorHandler };
