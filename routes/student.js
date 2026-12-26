const express = require("express");
const User = require("../models/users");
const StudentProfile = require("../models/scholarprofile");
const CommunityPost = require("../models/communityPost");
const { requireLogin, setFlash } = require("../middleware/auth");
const { calculateProfileCompletion, toPublicUser } = require("../services/profileService");

const router = express.Router();

function parseOptionalNumber(val, min, max) {
    if (val === undefined || val === null || String(val).trim() === "") return undefined;
    const n = Number(val);
    if (Number.isNaN(n)) return undefined;
    if (min !== undefined && n < min) return min;
    if (max !== undefined && n > max) return max;
    return n;
}

async function renderProfileForm(req, res, next) {
    try {
        const [user, profile] = await Promise.all([
            User.findById(req.session.userId).select("-password").lean(),
            StudentProfile.findOne({ userId: req.session.userId }).lean()
        ]);
        const completion = calculateProfileCompletion(profile);
        res.render("profile", {
            title: "Student Profile — ScholarHub",
            account: user,
            profile,
            completion
        });
    } catch (err) {
        return next(err);
    }
}

router.get("/profile", requireLogin, renderProfileForm);
router.get("/profile/edit", requireLogin, renderProfileForm);

router.post("/profile", requireLogin, async (req, res, next) => {
    try {
        const {
            dateOfBirth,
            gender,
            state,
            district,
            disability,
            minority,
            educationLevel,
            course,
            field,
            specialization,
            institution,
            institutionType,
            year,
            academicYear,
            percentage,
            cgpa,
            incomeRange,
            incomeAmount,
            incomeCertificateAvailable,
            category,
            firstGenerationStudent,
            singleParent,
            orphan,
            defenceWard,
            girlStudent,
            ruralStudent,
            hosteller,
            interests,
            bio
        } = req.body;

        const cleanInterests = Array.isArray(interests)
            ? interests.map(i => String(i).trim()).filter(Boolean).slice(0, 20)
            : interests
                ? [String(interests).trim()].filter(Boolean)
                : [];

        let parsedDob;
        if (dateOfBirth) {
            const d = new Date(dateOfBirth);
            if (!Number.isNaN(d.getTime())) parsedDob = d;
        }

        const profileData = {
            userId: req.session.userId,
            personal: {
                dateOfBirth: parsedDob,
                gender: gender || "",
                state: String(state || "").trim().slice(0, 80),
                district: String(district || "").trim().slice(0, 80),
                disability: disability === "on",
                minority: minority === "on"
            },
            education: {
                level: educationLevel || "",
                course: String(course || "").trim().slice(0, 120),
                field: String(field || "").trim().slice(0, 100),
                specialization: String(specialization || "").trim().slice(0, 120),
                institution: String(institution || "").trim().slice(0, 160),
                institutionType: institutionType || "",
                year: parseOptionalNumber(year, 1, 10),
                academicYear: String(academicYear || "").trim().slice(0, 20),
                percentage: parseOptionalNumber(percentage, 0, 100),
                cgpa: parseOptionalNumber(cgpa, 0, 10)
            },
            financial: {
                incomeRange: String(incomeRange || "").trim().slice(0, 60),
                incomeAmount: parseOptionalNumber(incomeAmount, 0, 1000000000),
                incomeCertificateAvailable: incomeCertificateAvailable === "on"
            },
            eligibility: {
                category: category || "",
                firstGenerationStudent: firstGenerationStudent === "on",
                singleParent: singleParent === "on",
                orphan: orphan === "on",
                defenceWard: defenceWard === "on",
                girlStudent: girlStudent === "on" || gender === "Female",
                ruralStudent: ruralStudent === "on",
                hosteller: hosteller === "on"
            },
            interests: cleanInterests
        };

        const updatedProfile = await StudentProfile.findOneAndUpdate(
            { userId: req.session.userId },
            profileData,
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true }
        );

        const completion = calculateProfileCompletion(updatedProfile);
        const userUpdates = {
            profileCompleted: completion.percentage >= 70,
            field: profileData.education.field || "",
            institution: profileData.education.institution || "",
            publicInterests: cleanInterests
        };
        if (typeof bio === "string") {
            userUpdates.bio = bio.trim().slice(0, 300);
        }
        await User.findByIdAndUpdate(req.session.userId, userUpdates);

        setFlash(req, "success", `Profile saved! Completion is now ${completion.percentage}%.`);
        return res.redirect("/dashboard");
    } catch (err) {
        return next(err);
    }
});

// Safe public student profile (NO sensitive personal/financial/category fields exposed)
router.get("/students/:username", async (req, res, next) => {
    try {
        const username = String(req.params.username || "").trim().toLowerCase();
        const student = await User.findOne({ username, isSuspended: false })
            .select("name username bio field institution publicInterests role createdAt lastSeenAt showInCommunity")
            .lean();

        if (!student) {
            return res.status(404).render("default", { title: "Student Not Found" });
        }

        const isOwner = req.session && req.session.userId === student._id.toString();
        if (!student.showInCommunity && !isOwner) {
            return res.status(403).render("error", {
                title: "Private Profile",
                statusCode: 403,
                message: "This student profile is private."
            });
        }

        const posts = await CommunityPost.find({ authorId: student._id, isHidden: false })
            .sort({ createdAt: -1 })
            .limit(10)
            .lean();

        return res.render("student-profile", {
            title: `${student.name} (@${student.username}) — ScholarHub`,
            student: toPublicUser(student),
            posts,
            isOwner
        });
    } catch (err) {
        return next(err);
    }
});

module.exports = router;
