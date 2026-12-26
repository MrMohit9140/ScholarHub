const nodemailer = require("nodemailer");
const { env } = require("../config/env");
const logger = require("../config/logger");

let cachedTransport = null;

function isEmailConfigured() {
    return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function getTransport() {
    if (!isEmailConfigured()) return null;
    if (!cachedTransport) {
        cachedTransport = nodemailer.createTransport({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            auth: {
                user: env.SMTP_USER,
                pass: env.SMTP_PASS
            }
        });
    }
    return cachedTransport;
}

async function sendPasswordResetEmail(toEmail, resetUrl) {
    const subject = "Reset your ScholarHub password";
    const text = [
        "We received a request to reset your ScholarHub password.",
        "",
        `Open this link within 30 minutes to choose a new password:\n${resetUrl}`,
        "",
        "If you did not request this, you can safely ignore this email."
    ].join("\n");

    const html = `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #0f172a; margin-bottom: 8px;">Reset your ScholarHub password</h2>
            <p style="color: #475569; line-height: 1.6;">We received a request to reset the password for your ScholarHub account. This link expires in 30 minutes.</p>
            <p style="margin: 24px 0;">
                <a href="${resetUrl}" style="display:inline-block;padding:12px 22px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a>
            </p>
            <p style="color: #64748b; font-size: 13px;">If you did not request a password reset, you can safely ignore this email.</p>
        </div>
    `;

    const transport = getTransport();
    if (!transport) {
        logger.warn("SMTP not configured — password reset email not actually sent", { to: toEmail });
        if (!env.IS_PROD) {
            logger.info("DEV password reset URL", { resetUrl });
        }
        return { delivered: false, reason: "SMTP_NOT_CONFIGURED" };
    }

    await transport.sendMail({
        from: env.EMAIL_FROM,
        to: toEmail,
        subject,
        text,
        html
    });
    return { delivered: true };
}

module.exports = { isEmailConfigured, sendPasswordResetEmail };
