const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/users");
const CommunityPost = require("../models/communityPost");
const Comment = require("../models/comment");
const Report = require("../models/report");
const Opportunity = require("../models/opportunity");
const { requireLogin, setFlash } = require("../middleware/auth");
const { postLimiter, apiLimiter } = require("../middleware/rateLimits");
const { toPublicUser, escapeRegex } = require("../services/profileService");
const { createNotification } = require("../services/notificationService");

const router = express.Router();

const POST_CATEGORIES = [
    "General",
    "Scholarships",
    "Internships",
    "Study Tips",
    "Competitions",
    "Questions",
    "Wins"
];

async function renderCommunity(req, res, next) {
    try {
        const tab = req.query.tab === "students" ? "students" : "feed";
        const q = String(req.query.q || "").trim().slice(0, 100);
        const category = POST_CATEGORIES.includes(req.query.category) ? req.query.category : "";
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = 12;

        const studentFilter = { showInCommunity: true, isSuspended: false };
        const postFilter = { isHidden: false };
        if (category) postFilter.category = category;
        if (q) {
            const rx = new RegExp(escapeRegex(q), "i");
            studentFilter.$or = [{ name: rx }, { username: rx }, { field: rx }, { bio: rx }, { publicInterests: rx }];
            postFilter.$or = [{ title: rx }, { content: rx }, { tags: rx }];
        }

        const [
            totalStudents,
            totalOpps,
            studentsRaw,
            totalPosts,
            postsRaw
        ] = await Promise.all([
            User.countDocuments({ showInCommunity: true, isSuspended: false }),
            Opportunity.countDocuments({ verified: true, isExpired: false }),
            User.find(studentFilter)
                .sort({ lastSeenAt: -1, createdAt: -1 })
                .limit(24)
                .select("name username bio field institution publicInterests role createdAt lastSeenAt")
                .lean(),
            CommunityPost.countDocuments(postFilter),
            CommunityPost.find(postFilter)
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .populate("authorId", "name username field institution role")
                .lean()
        ]);

        const postIds = postsRaw.map(p => p._id);
        const commentsRaw = postIds.length > 0
            ? await Comment.find({ postId: { $in: postIds }, isHidden: false })
                .sort({ createdAt: 1 })
                .populate("authorId", "name username")
                .lean()
            : [];

        const commentsByPost = {};
        for (const c of commentsRaw) {
            const pid = c.postId.toString();
            if (!commentsByPost[pid]) commentsByPost[pid] = [];
            commentsByPost[pid].push(c);
        }

        const currentUserId = req.session && req.session.userId ? req.session.userId.toString() : null;
        const posts = postsRaw.map(p => ({
            ...p,
            likedByMe: currentUserId ? (p.likes || []).some(id => id.toString() === currentUserId) : false,
            likeCount: (p.likes || []).length,
            comments: commentsByPost[p._id.toString()] || []
        }));

        res.render("community", {
            title: "Community — ScholarHub",
            tab,
            q,
            category,
            categories: POST_CATEGORIES,
            users: studentsRaw.map(toPublicUser),
            posts,
            page,
            totalPages: Math.max(1, Math.ceil(totalPosts / limit)),
            stats: {
                students: totalStudents,
                posts: totalPosts,
                opportunities: totalOpps
            }
        });
    } catch (err) {
        return next(err);
    }
}

router.get("/home/community", renderCommunity);
router.get("/community", renderCommunity);

// Create community post
router.post("/community/posts", requireLogin, postLimiter, async (req, res, next) => {
    try {
        const title = String(req.body.title || "").trim().slice(0, 180);
        const content = String(req.body.content || "").trim().slice(0, 3000);
        const category = POST_CATEGORIES.includes(req.body.category) ? req.body.category : "General";
        const tags = String(req.body.tags || "")
            .split(",")
            .map(t => t.trim().replace(/^#/, ""))
            .filter(Boolean)
            .slice(0, 6);

        if (content.length < 5) {
            setFlash(req, "error", "Post content must be at least 5 characters.");
            return res.redirect("/community");
        }

        await CommunityPost.create({
            authorId: req.session.userId,
            title,
            content,
            category,
            tags
        });

        setFlash(req, "success", "Post shared with the ScholarHub community!");
        return res.redirect("/community");
    } catch (err) {
        return next(err);
    }
});

// Toggle like on post
router.post("/api/community/posts/:id/like", requireLogin, apiLimiter, async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: "Invalid post ID." });
        }
        const post = await CommunityPost.findOne({ _id: req.params.id, isHidden: false });
        if (!post) return res.status(404).json({ error: "Post not found." });

        const uid = req.session.userId.toString();
        const idx = post.likes.findIndex(id => id.toString() === uid);
        let liked;
        if (idx >= 0) {
            post.likes.splice(idx, 1);
            liked = false;
        } else {
            post.likes.push(uid);
            liked = true;
            if (post.authorId.toString() !== uid) {
                createNotification({
                    userId: post.authorId,
                    type: "community",
                    title: `${req.session.name} liked your post`,
                    body: post.title || post.content.slice(0, 90),
                    link: "/community",
                    dedupKey: `like:${post._id}:${uid}`
                });
            }
        }
        await post.save();
        return res.json({ ok: true, liked, count: post.likes.length });
    } catch (err) {
        return next(err);
    }
});

// Add comment to post
router.post("/community/posts/:id/comments", requireLogin, postLimiter, async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.redirect("/community");
        }
        const content = String(req.body.content || "").trim().slice(0, 1200);
        if (!content) {
            setFlash(req, "error", "Comment cannot be empty.");
            return res.redirect("/community");
        }

        const post = await CommunityPost.findOne({ _id: req.params.id, isHidden: false });
        if (!post) return res.redirect("/community");

        await Comment.create({
            postId: post._id,
            authorId: req.session.userId,
            content
        });
        post.commentsCount = (post.commentsCount || 0) + 1;
        await post.save();

        if (post.authorId.toString() !== req.session.userId.toString()) {
            await createNotification({
                userId: post.authorId,
                type: "community",
                title: `${req.session.name} commented on your post`,
                body: content.slice(0, 120),
                link: "/community"
            });
        }

        setFlash(req, "success", "Comment posted.");
        return res.redirect("/community");
    } catch (err) {
        return next(err);
    }
});

// Delete own post (or admin)
router.post("/community/posts/:id/delete", requireLogin, async (req, res, next) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.redirect("/community");
        const post = await CommunityPost.findById(req.params.id);
        if (post && (post.authorId.toString() === req.session.userId.toString() || req.currentUser.role === "admin")) {
            await Comment.deleteMany({ postId: post._id });
            await CommunityPost.deleteOne({ _id: post._id });
            setFlash(req, "success", "Post deleted.");
        }
        return res.redirect("/community");
    } catch (err) {
        return next(err);
    }
});

// Report content
router.post("/reports", requireLogin, postLimiter, async (req, res, next) => {
    try {
        const allowedTypes = new Set(["post", "comment", "user", "message", "opportunity"]);
        const targetType = allowedTypes.has(req.body.targetType) ? req.body.targetType : "post";
        const targetId = String(req.body.targetId || "").trim();
        const reason = String(req.body.reason || "").trim().slice(0, 800);

        if (!targetId || reason.length < 4) {
            setFlash(req, "error", "Please provide a brief reason for your report.");
            return res.redirect(req.get("referer") || "/community");
        }

        await Report.create({
            reporterId: req.session.userId,
            targetType,
            targetId,
            reason
        });

        setFlash(req, "success", "Thank you — your report has been submitted for admin review.");
        return res.redirect(req.get("referer") || "/community");
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
