const COMPLETION_FIELDS = [
    { path: "personal.state", label: "State", weight: 10 },
    { path: "personal.dateOfBirth", label: "Date of Birth", weight: 6 },
    { path: "education.level", label: "Education Level", weight: 14 },
    { path: "education.field", label: "Academic Field", weight: 12 },
    { path: "education.course", label: "Course", weight: 8 },
    { path: "education.institution", label: "Institution", weight: 8 },
    { path: "education.institutionType", label: "Institution Type", weight: 6 },
    { path: "education.academicScore", label: "Percentage or CGPA", weight: 10, custom: p => (p.education && (p.education.percentage != null || p.education.cgpa != null)) },
    { path: "financial.incomeAmount", label: "Annual Family Income", weight: 10, custom: p => (p.financial && (p.financial.incomeAmount != null || Boolean(p.financial.incomeRange))) },
    { path: "eligibility.category", label: "Category", weight: 8 },
    { path: "interests", label: "Interests", weight: 8, custom: p => Array.isArray(p.interests) && p.interests.length > 0 }
];

function getNested(obj, pathStr) {
    return pathStr.split(".").reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
}

function calculateProfileCompletion(profile) {
    if (!profile) {
        return {
            percentage: 15,
            missingFields: COMPLETION_FIELDS.map(f => f.label)
        };
    }

    let earned = 0;
    const missingFields = [];

    for (const field of COMPLETION_FIELDS) {
        let filled = false;
        if (field.custom) {
            filled = Boolean(field.custom(profile));
        } else {
            const val = getNested(profile, field.path);
            filled = val !== undefined && val !== null && String(val).trim() !== "";
        }

        if (filled) {
            earned += field.weight;
        } else {
            missingFields.push(field.label);
        }
    }

    return {
        percentage: Math.min(100, Math.round(earned)),
        missingFields
    };
}

/**
 * Safe public projection for community pages.
 * NEVER exposes email, phone, income, category, disability, minority, orphan, or dateOfBirth.
 */
function toPublicUser(user) {
    if (!user) return null;
    return {
        id: user._id ? user._id.toString() : user.id,
        name: user.name,
        username: user.username,
        bio: user.bio || "",
        field: user.field || "",
        institution: user.institution || "",
        interests: Array.isArray(user.publicInterests) ? user.publicInterests : [],
        role: user.role === "admin" ? "admin" : "student",
        joinedAt: user.createdAt,
        lastSeenAt: user.lastSeenAt
    };
}

function escapeRegex(value) {
    return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function safeUrl(value) {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed.toString();
        }
    } catch (_) {
        return "";
    }
    return "";
}

module.exports = {
    calculateProfileCompletion,
    toPublicUser,
    escapeRegex,
    safeUrl
};
