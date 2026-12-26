const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcrypt");
const { z } = require("zod");
const User = require("../models/users");
const { requireLogin, redirectIfAuthenticated, setFlash } = require("../middleware/auth");
const { authLimiter } = require("../middleware/rateLimits");
const { sendPasswordResetEmail, isEmailConfigured } = require("../services/emailService");
const { env } = require("../config/env");
const logger = require("../config/logger");

const router = express.Router();

const registerSchema = z.object({
    name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100),
    username: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9_.]{3,50}$/, "Username must be 3–50 characters using letters, numbers, underscores, or dots."),
    email: z.string().trim().toLowerCase().email("Please enter a valid email address.").max(150),
    password: z.string().min(8, "Password must contain at least 8 characters.").max(72, "Password must be 72 characters or fewer."),
    confirmPassword: z.string(),
    terms: z.any().refine(v => Boolean(v), "Please accept the Terms & Conditions and Privacy Policy.")
}).refine(d => d.password === d.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"]
});

const loginSchema = z.object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
    password: z.string().min(1, "Please enter your password.").max(72),
    remember: z.any().optional()
});

// ================= REGISTER =================

router.get("/home/register", redirectIfAuthenticated, (req, res) => {
    res.render("register", {
        title: "Create Account — ScholarHub",
        error: null,
        formData: {}
    });
});

router.post("/home/register", authLimiter, async (req, res, next) => {
    try {
        const parsed = registerSchema.safeParse(req.body);
        if (!parsed.success) {
            const firstErr = parsed.error.issues[0]?.message || "Invalid registration details.";
            return res.status(400).render("register", {
                title: "Create Account — ScholarHub",
                error: firstErr,
                formData: {
                    name: req.body.name || "",
                    username: req.body.username || "",
                    email: req.body.email || ""
                }
            });
        }

        const { name, username, email, password } = parsed.data;

        const existingUser = await User.findOne({
            $or: [{ email }, { username }]
        }).lean();

        if (existingUser) {
            const msg = existingUser.email === email
                ? "This email address is already registered."
                : "This username is already taken.";
            return res.status(409).render("register", {
                title: "Create Account — ScholarHub",
                error: msg,
                formData: { name, username, email }
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        await User.create({
            name,
            username,
            email,
            password: hashedPassword,
            role: env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.toLowerCase() ? "admin" : "student"
        });

        logger.info("New student registered", { username });
        return res.redirect("/home/login?registered=true");
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).render("register", {
                title: "Create Account — ScholarHub",
                error: "An account with this email or username already exists.",
                formData: {
                    name: req.body.name || "",
                    username: req.body.username || "",
                    email: req.body.email || ""
                }
            });
        }
        return next(err);
    }
});

// ================= LOGIN =================

router.get("/home/login", redirectIfAuthenticated, (req, res) => {
    const accountIssue = req.query.error === "account";
    res.render("login", {
        title: "Login — ScholarHub",
        registered: req.query.registered === "true",
        resetDone: req.query.reset === "true",
        error: accountIssue ? "Your account could not be verified or has been suspended." : null,
        formData: {}
    });
});

router.post("/home/login", authLimiter, async (req, res, next) => {
    try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).render("login", {
                title: "Login — ScholarHub",
                registered: false,
                resetDone: false,
                error: parsed.error.issues[0]?.message || "Please enter valid credentials.",
                formData: { email: req.body.email || "" }
            });
        }

        const { email, password, remember } = parsed.data;
        const user = await User.findOne({ email });

        if (!user) {
            return res.status(401).render("login", {
                title: "Login — ScholarHub",
                registered: false,
                resetDone: false,
                error: "Invalid email or password.",
                formData: { email }
            });
        }

        if (user.isSuspended) {
            return res.status(403).render("login", {
                title: "Login — ScholarHub",
                registered: false,
                resetDone: false,
                error: "This account has been suspended. Contact ScholarHub support.",
                formData: { email }
            });
        }

        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return res.status(401).render("login", {
                title: "Login — ScholarHub",
                registered: false,
                resetDone: false,
                error: "Invalid email or password.",
                formData: { email }
            });
        }

        const returnTo = req.session.returnTo && req.session.returnTo.startsWith("/") && !req.session.returnTo.startsWith("//")
            ? req.session.returnTo
            : "/dashboard";

        // Prevent session fixation
        await new Promise((resolve, reject) => {
            req.session.regenerate(err => (err ? reject(err) : resolve()));
        });

        req.session.userId = user._id.toString();
        req.session.username = user.username;
        req.session.name = user.name;
        req.session.email = user.email;
        req.session.role = user.role;
        req.session.csrfToken = crypto.randomBytes(24).toString("hex");
        req.session.cookie.maxAge = remember ? 1000 * 60 * 60 * 24 * 30 : null;

        user.lastSeenAt = new Date();
        await user.save();

        return res.redirect(returnTo);
    } catch (err) {
        return next(err);
    }
});

// ================= LOGOUT (POST preferred; GET kept for graceful redirect) =================

function performLogout(req, res) {
    req.session.destroy(err => {
        if (err) {
            logger.error("Logout error", err);
            return res.status(500).render("error", {
                title: "Logout Error",
                statusCode: 500,
                message: "Unable to complete logout. Please try again."
            });
        }
        res.clearCookie("scholarhub.sid");
        res.clearCookie("connect.sid");
        return res.redirect("/home/login");
    });
}

router.post("/logout", performLogout);
router.get("/logout", (req, res) => {
    // Redirect safely to dashboard/login; CSRF-safe logout uses POST /logout in the UI
    if (!req.session || !req.session.userId) {
        return res.redirect("/home/login");
    }
    return performLogout(req, res);
});

// ================= FORGOT & RESET PASSWORD =================

router.get("/home/forgot-password", (req, res) => {
    res.render("forget", {
        title: "Forgot Password — ScholarHub",
        message: null,
        error: null,
        smtpReady: isEmailConfigured()
    });
});

router.post("/home/forgot-password", authLimiter, async (req, res, next) => {
    try {
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!email || !email.includes("@")) {
            return res.status(400).render("forget", {
                title: "Forgot Password — ScholarHub",
                message: null,
                error: "Please enter a valid registered email address.",
                smtpReady: isEmailConfigured()
            });
        }

        const user = await User.findOne({ email });
        if (user) {
            const rawToken = crypto.randomBytes(32).toString("hex");
            const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
            user.resetPasswordTokenHash = tokenHash;
            user.resetPasswordExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
            await user.save();

            const resetUrl = `${env.APP_URL}/home/reset-password/${rawToken}`;
            await sendPasswordResetEmail(user.email, resetUrl);
        }

        // Always show a generic response to prevent account enumeration
        const msg = isEmailConfigured()
            ? "If an account exists with that email, a password reset link has been sent."
            : "Password reset token created. Note: SMTP email delivery is not configured on this server yet — contact the administrator or configure SMTP_* environment variables.";

        return res.render("forget", {
            title: "Forgot Password — ScholarHub",
            message: msg,
            error: null,
            smtpReady: isEmailConfigured()
        });
    } catch (err) {
        return next(err);
    }
});

router.get("/home/reset-password/:token", async (req, res, next) => {
    try {
        const tokenHash = crypto.createHash("sha256").update(String(req.params.token || "")).digest("hex");
        const user = await User.findOne({
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpiresAt: { $gt: new Date() }
        }).lean();

        if (!user) {
            return res.status(400).render("error", {
                title: "Invalid Reset Link",
                statusCode: 400,
                message: "This password reset link is invalid or has expired. Please request a new one."
            });
        }

        return res.render("reset-password", {
            title: "Reset Password — ScholarHub",
            token: req.params.token,
            error: null
        });
    } catch (err) {
        return next(err);
    }
});

router.post("/home/reset-password/:token", authLimiter, async (req, res, next) => {
    try {
        const { password, confirmPassword } = req.body;
        const tokenHash = crypto.createHash("sha256").update(String(req.params.token || "")).digest("hex");
        const user = await User.findOne({
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpiresAt: { $gt: new Date() }
        });

        if (!user) {
            return res.status(400).render("error", {
                title: "Expired Reset Link",
                statusCode: 400,
                message: "This password reset link is invalid or has expired."
            });
        }

        if (!password || password.length < 8 || password.length > 72 || password !== confirmPassword) {
            return res.status(400).render("reset-password", {
                title: "Reset Password — ScholarHub",
                token: req.params.token,
                error: "Passwords must match and contain 8–72 characters."
            });
        }

        user.password = await bcrypt.hash(password, 12);
        user.resetPasswordTokenHash = null;
        user.resetPasswordExpiresAt = null;
        await user.save();

        return res.redirect("/home/login?reset=true");
    } catch (err) {
        return next(err);
    }
});

// ================= SETTINGS =================

router.get("/settings", requireLogin, async (req, res, next) => {
    try {
        const user = await User.findById(req.session.userId).select("-password").lean();
        res.render("settings", {
            title: "Settings — ScholarHub",
            account: user
        });
    } catch (err) {
        return next(err);
    }
});

router.post("/settings/account", requireLogin, async (req, res, next) => {
    try {
        const name = String(req.body.name || "").trim().slice(0, 100);
        const bio = String(req.body.bio || "").trim().slice(0, 300);
        const field = String(req.body.field || "").trim().slice(0, 120);
        const institution = String(req.body.institution || "").trim().slice(0, 160);
        const showInCommunity = req.body.showInCommunity === "on";

        if (name.length < 2) {
            setFlash(req, "error", "Name must be at least 2 characters.");
            return res.redirect("/settings");
        }

        await User.findByIdAndUpdate(req.session.userId, {
            name,
            bio,
            field,
            institution,
            showInCommunity
        });
        req.session.name = name;
        setFlash(req, "success", "Account settings updated.");
        return res.redirect("/settings");
    } catch (err) {
        return next(err);
    }
});

router.post("/settings/notifications", requireLogin, async (req, res, next) => {
    try {
        const prefs = {
            matchedOpportunities: req.body.matchedOpportunities === "on",
            deadlines: req.body.deadlines === "on",
            savedUpdates: req.body.savedUpdates === "on",
            applications: req.body.applications === "on",
            messages: req.body.messages === "on",
            community: req.body.community === "on"
        };
        await User.findByIdAndUpdate(req.session.userId, { notificationPreferences: prefs });
        setFlash(req, "success", "Notification preferences saved.");
        return res.redirect("/settings");
    } catch (err) {
        return next(err);
    }
});

router.post("/settings/password", requireLogin, authLimiter, async (req, res, next) => {
    try {
        const { currentPassword, newPassword, confirmPassword } = req.body;
        const user = await User.findById(req.session.userId);
        if (!user) return res.redirect("/home/login");

        const valid = await bcrypt.compare(String(currentPassword || ""), user.password);
        if (!valid) {
            setFlash(req, "error", "Current password is incorrect.");
            return res.redirect("/settings");
        }
        if (!newPassword || newPassword.length < 8 || newPassword.length > 72 || newPassword !== confirmPassword) {
            setFlash(req, "error", "New passwords must match and be 8–72 characters.");
            return res.redirect("/settings");
        }
        user.password = await bcrypt.hash(newPassword, 12);
        await user.save();
        setFlash(req, "success", "Password updated successfully.");
        return res.redirect("/settings");
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
