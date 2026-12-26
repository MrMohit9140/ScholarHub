const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const NODE_ENV = process.env.NODE_ENV || "development";
const IS_PROD = NODE_ENV === "production";

const env = {
    NODE_ENV,
    IS_PROD,
    PORT: Number(process.env.PORT) || 8080,
    MONGO_URI: process.env.MONGO_URI || "",
    SESSION_SECRET: process.env.SESSION_SECRET || "",
    APP_URL: (process.env.APP_URL || `http://localhost:${Number(process.env.PORT) || 8080}`).replace(/\/$/, ""),
    REDIS_URL: process.env.REDIS_URL || "",
    SMTP_HOST: process.env.SMTP_HOST || "",
    SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
    SMTP_SECURE: process.env.SMTP_SECURE === "true",
    SMTP_USER: process.env.SMTP_USER || "",
    SMTP_PASS: process.env.SMTP_PASS || "",
    EMAIL_FROM: process.env.EMAIL_FROM || "ScholarHub <no-reply@scholarhub.local>",
    DISCOVERY_ENABLED: process.env.DISCOVERY_ENABLED !== "false",
    DISCOVERY_CRON: process.env.DISCOVERY_CRON || "0 */6 * * *",
    DEADLINE_REMINDER_CRON: process.env.DEADLINE_REMINDER_CRON || "0 8 * * *",
    ADMIN_EMAIL: process.env.ADMIN_EMAIL || "",
    TRUST_PROXY: process.env.TRUST_PROXY !== "false" && IS_PROD
};

function validateEnv() {
    const warnings = [];
    if (!env.MONGO_URI) {
        warnings.push("MONGO_URI is not set. Database operations will fail until configured.");
    }
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
        if (IS_PROD) {
            throw new Error("SESSION_SECRET must be set to at least 16 characters in production.");
        }
        warnings.push("SESSION_SECRET is missing or short; using temporary dev-only secret.");
        env.SESSION_SECRET = env.SESSION_SECRET || "scholarhub-dev-only-secret-change-me";
    }
    if (!env.SMTP_HOST) {
        warnings.push("SMTP_HOST not configured; password reset emails will be logged in development mode.");
    }
    return warnings;
}

module.exports = { env, validateEnv };
