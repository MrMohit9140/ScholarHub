const { rateLimit } = require("express-rate-limit");

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: "Too many authentication attempts. Please wait a few minutes and try again.",
    handler: (req, res) => {
        if (req.path.startsWith("/api/")) {
            return res.status(429).json({ error: "Too many requests. Please try again shortly." });
        }
        return res.status(429).render("error", {
            title: "Too Many Attempts",
            statusCode: 429,
            message: "Too many authentication attempts from your IP. Please wait a few minutes and try again."
        });
    }
});

const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Rate limit exceeded. Please slow down." }
});

const postLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "You are posting too quickly. Please wait a moment." }
});

module.exports = { authLimiter, apiLimiter, postLimiter };
