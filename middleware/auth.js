const User = require("../models/users");
const Notification = require("../models/notification");
const Conversation = require("../models/conversation");

function isApiRequest(req) {
    return req.path.startsWith("/api/") ||
        (req.headers.accept && req.headers.accept.includes("application/json") && !req.headers.accept.includes("text/html"));
}

async function requireLogin(req, res, next) {
    if (!req.session || !req.session.userId) {
        if (isApiRequest(req)) {
            return res.status(401).json({ error: "Authentication required." });
        }
        if (req.originalUrl && req.method === "GET" && req.originalUrl !== "/logout") {
            req.session.returnTo = req.originalUrl;
        }
        return res.redirect("/home/login");
    }

    try {
        const user = await User.findById(req.session.userId).select("-password").lean();
        if (!user || user.isSuspended) {
            req.session.destroy(() => {});
            if (isApiRequest(req)) {
                return res.status(403).json({ error: user && user.isSuspended ? "Account suspended." : "Session invalid." });
            }
            return res.redirect("/home/login?error=account");
        }
        req.currentUser = user;
        res.locals.user = {
            id: user._id.toString(),
            name: user.name,
            username: user.username,
            email: user.email,
            role: user.role,
            profileCompleted: user.profileCompleted,
            bio: user.bio || "",
            field: user.field || ""
        };
        return next();
    } catch (err) {
        return next(err);
    }
}

async function requireAdmin(req, res, next) {
    await requireLogin(req, res, () => {
        if (!req.currentUser || req.currentUser.role !== "admin") {
            if (isApiRequest(req)) {
                return res.status(403).json({ error: "Administrator access required." });
            }
            return res.status(403).render("error", {
                title: "Access Denied",
                statusCode: 403,
                message: "You do not have permission to access the admin console."
            });
        }
        return next();
    });
}

function redirectIfAuthenticated(req, res, next) {
    if (req.session && req.session.userId) {
        return res.redirect("/dashboard");
    }
    return next();
}

async function attachLocals(req, res, next) {
    res.locals.currentPath = req.path;
    res.locals.user = null;
    res.locals.unreadNotifications = 0;
    res.locals.unreadMessages = 0;
    res.locals.flash = req.session && req.session.flash ? req.session.flash : null;
    if (req.session && req.session.flash) {
        delete req.session.flash;
    }

    if (req.session && req.session.userId) {
        res.locals.user = {
            id: req.session.userId,
            name: req.session.name || "",
            username: req.session.username || "",
            email: req.session.email || "",
            role: req.session.role || "student"
        };
        // Skip extra badge queries on static/health endpoints
        if (!req.path.startsWith("/css/") && !req.path.startsWith("/js/") && req.path !== "/health") {
            try {
                const [unreadNotifs, convos] = await Promise.all([
                    Notification.countDocuments({ userId: req.session.userId, read: false }),
                    Conversation.find({ participants: req.session.userId }).select("unreadCounts").lean()
                ]);
                res.locals.unreadNotifications = unreadNotifs;
                let msgTotal = 0;
                const uid = req.session.userId.toString();
                for (const c of convos) {
                    if (c.unreadCounts && typeof c.unreadCounts[uid] === "number") {
                        msgTotal += c.unreadCounts[uid];
                    }
                }
                res.locals.unreadMessages = msgTotal;
            } catch (_) {
                // Non-fatal badge lookup
            }
        }
    }
    next();
}

function setFlash(req, type, message) {
    if (req.session) {
        req.session.flash = { type, message };
    }
}

module.exports = requireLogin;
module.exports.requireLogin = requireLogin;
module.exports.requireAdmin = requireAdmin;
module.exports.redirectIfAuthenticated = redirectIfAuthenticated;
module.exports.attachLocals = attachLocals;
module.exports.setFlash = setFlash;
