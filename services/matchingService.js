/**
 * Explainable, null-safe personalized opportunity matching engine.
 * Clearly distinguishes:
 *  1. Hard eligibility requirements (hardRequirements)
 *  2. Optional / preference signals (preferences)
 *  3. Missing profile information (missingInfo)
 * Never declares a student "eligible" when required profile data is missing.
 */

function normalizeStr(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function includesCaseInsensitive(list, target) {
    if (!Array.isArray(list) || list.length === 0) return false;
    const t = normalizeStr(target);
    if (!t) return false;
    return list.some(item => {
        const n = normalizeStr(item);
        return n === t || n.includes(t) || t.includes(n);
    });
}

function calculateMatch(student, opportunity) {
    const profile = student || {};
    const personal = profile.personal || {};
    const education = profile.education || {};
    const financial = profile.financial || {};
    const eligibility = profile.eligibility || {};
    const interests = Array.isArray(profile.interests) ? profile.interests : [];

    const reasons = [];
    const hardRequirements = [];
    const preferences = [];
    const missingInfo = [];
    const failedRequirements = [];

    let earnedWeight = 0;
    let totalWeight = 0;
    let hasHardFailure = false;

    const eduLevels = Array.isArray(opportunity.educationLevels) ? opportunity.educationLevels.filter(Boolean) : [];
    const fields = Array.isArray(opportunity.fields) ? opportunity.fields.filter(Boolean) : [];
    const states = Array.isArray(opportunity.states) ? opportunity.states.filter(Boolean) : [];
    const categories = Array.isArray(opportunity.categories) ? opportunity.categories.filter(Boolean) : [];
    const instTypes = Array.isArray(opportunity.institutionTypes) ? opportunity.institutionTypes.filter(Boolean) : [];
    const special = opportunity.specialEligibility || {};

    // 1. Education level (Hard requirement, weight 22)
    if (eduLevels.length > 0 && !includesCaseInsensitive(eduLevels, "all")) {
        totalWeight += 22;
        if (!education.level) {
            missingInfo.push("Education level");
            hardRequirements.push({ label: "Education level", required: eduLevels.join(", "), status: "missing" });
        } else if (includesCaseInsensitive(eduLevels, education.level)) {
            earnedWeight += 22;
            reasons.push(`Your education level (${education.level}) matches.`);
            hardRequirements.push({ label: "Education level", required: eduLevels.join(", "), status: "met" });
        } else {
            hasHardFailure = true;
            failedRequirements.push(`Requires education level: ${eduLevels.join(", ")}.`);
            hardRequirements.push({ label: "Education level", required: eduLevels.join(", "), status: "not_met" });
        }
    }

    // 2. Location / State (Hard requirement when restricted, weight 12)
    const isAllIndia = states.length === 0 || states.some(s => ["all india", "all", "india", "remote", "global", "international"].includes(normalizeStr(s)));
    if (!isAllIndia) {
        totalWeight += 12;
        if (!personal.state) {
            missingInfo.push("State / location");
            hardRequirements.push({ label: "State / location", required: states.join(", "), status: "missing" });
        } else if (includesCaseInsensitive(states, personal.state)) {
            earnedWeight += 12;
            reasons.push(`Open to students from ${personal.state}.`);
            hardRequirements.push({ label: "State / location", required: states.join(", "), status: "met" });
        } else {
            hasHardFailure = true;
            failedRequirements.push(`Restricted to: ${states.join(", ")}.`);
            hardRequirements.push({ label: "State / location", required: states.join(", "), status: "not_met" });
        }
    } else {
        reasons.push("Open across India / global / remote.");
    }

    // 3. Family Income (Hard requirement, weight 18)
    if (opportunity.maxIncome != null && opportunity.maxIncome > 0) {
        totalWeight += 18;
        const limitLabel = `Up to ₹${Number(opportunity.maxIncome).toLocaleString("en-IN")}/year`;
        if (financial.incomeAmount == null || Number.isNaN(Number(financial.incomeAmount))) {
            missingInfo.push("Annual family income");
            hardRequirements.push({ label: "Family income", required: limitLabel, status: "missing" });
        } else if (Number(financial.incomeAmount) <= Number(opportunity.maxIncome)) {
            earnedWeight += 18;
            reasons.push(`Your family income is within the ₹${Number(opportunity.maxIncome).toLocaleString("en-IN")} limit.`);
            hardRequirements.push({ label: "Family income", required: limitLabel, status: "met" });
        } else {
            hasHardFailure = true;
            failedRequirements.push(`Income limit is ₹${Number(opportunity.maxIncome).toLocaleString("en-IN")}/year.`);
            hardRequirements.push({ label: "Family income", required: limitLabel, status: "not_met" });
        }
    }

    // 4. Category eligibility (Hard requirement when restricted, weight 10)
    const isAllCategories = categories.length === 0 || categories.some(c => ["all", "any"].includes(normalizeStr(c)));
    if (!isAllCategories) {
        totalWeight += 10;
        if (!eligibility.category || eligibility.category === "Prefer not to say") {
            missingInfo.push("Category");
            hardRequirements.push({ label: "Category", required: categories.join(", "), status: "missing" });
        } else if (includesCaseInsensitive(categories, eligibility.category)) {
            earnedWeight += 10;
            reasons.push(`Eligible for ${eligibility.category} category.`);
            hardRequirements.push({ label: "Category", required: categories.join(", "), status: "met" });
        } else {
            hasHardFailure = true;
            failedRequirements.push(`Open to categories: ${categories.join(", ")}.`);
            hardRequirements.push({ label: "Category", required: categories.join(", "), status: "not_met" });
        }
    }

    // 5. Academic score: percentage or CGPA (Hard requirement, weight 12)
    if ((opportunity.minPercentage && opportunity.minPercentage > 0) || (opportunity.minCGPA && opportunity.minCGPA > 0)) {
        totalWeight += 12;
        const pct = education.percentage != null ? Number(education.percentage) : null;
        const cgpa = education.cgpa != null ? Number(education.cgpa) : null;
        const estPctFromCgpa = cgpa != null ? cgpa * 9.5 : null;
        const estCgpaFromPct = pct != null ? pct / 9.5 : null;

        const reqParts = [];
        if (opportunity.minPercentage > 0) reqParts.push(`${opportunity.minPercentage}%`);
        if (opportunity.minCGPA > 0) reqParts.push(`${opportunity.minCGPA} CGPA`);
        const reqLabel = `Min ${reqParts.join(" / ")}`;

        if (pct == null && cgpa == null) {
            missingInfo.push("Percentage or CGPA");
            hardRequirements.push({ label: "Academic score", required: reqLabel, status: "missing" });
        } else {
            const pctOk = !opportunity.minPercentage || (pct != null ? pct >= opportunity.minPercentage : estPctFromCgpa >= opportunity.minPercentage);
            const cgpaOk = !opportunity.minCGPA || (cgpa != null ? cgpa >= opportunity.minCGPA : estCgpaFromPct >= opportunity.minCGPA);
            if (pctOk && cgpaOk) {
                earnedWeight += 12;
                reasons.push(`Meets academic requirement (${reqLabel}).`);
                hardRequirements.push({ label: "Academic score", required: reqLabel, status: "met" });
            } else {
                hasHardFailure = true;
                failedRequirements.push(`Requires minimum academic score: ${reqLabel}.`);
                hardRequirements.push({ label: "Academic score", required: reqLabel, status: "not_met" });
            }
        }
    }

    // 6. Institution type (Hard requirement when restricted, weight 6)
    if (instTypes.length > 0 && !instTypes.some(i => ["any", "all"].includes(normalizeStr(i)))) {
        totalWeight += 6;
        if (!education.institutionType) {
            missingInfo.push("Institution type");
            hardRequirements.push({ label: "Institution type", required: instTypes.join(", "), status: "missing" });
        } else if (includesCaseInsensitive(instTypes, education.institutionType)) {
            earnedWeight += 6;
            reasons.push(`Institution type (${education.institutionType}) qualifies.`);
            hardRequirements.push({ label: "Institution type", required: instTypes.join(", "), status: "met" });
        } else {
            hasHardFailure = true;
            failedRequirements.push(`For students at: ${instTypes.join(", ")} institutions.`);
            hardRequirements.push({ label: "Institution type", required: instTypes.join(", "), status: "not_met" });
        }
    }

    // 7. Special hard eligibility flags
    const specialChecks = [
        { flag: special.girlStudentOnly, check: personal.gender === "Female" || eligibility.girlStudent, label: "Female student eligibility", missingCond: !personal.gender && !eligibility.girlStudent, missingLabel: "Gender / girl student status" },
        { flag: special.disabilityRequired, check: Boolean(personal.disability), label: "Disability eligibility", missingCond: false },
        { flag: special.firstGenerationOnly, check: Boolean(eligibility.firstGenerationStudent), label: "First-generation student", missingCond: false },
        { flag: special.ruralOnly, check: Boolean(eligibility.ruralStudent), label: "Rural student", missingCond: false },
        { flag: special.minorityOnly, check: Boolean(personal.minority), label: "Minority status", missingCond: false },
        { flag: special.defenceWardOnly, check: Boolean(eligibility.defenceWard), label: "Defence ward", missingCond: false },
        { flag: special.orphanOnly, check: Boolean(eligibility.orphan), label: "Orphan student", missingCond: false },
        { flag: special.singleParentOnly, check: Boolean(eligibility.singleParent), label: "Single-parent household", missingCond: false }
    ];

    for (const sc of specialChecks) {
        if (!sc.flag) continue;
        totalWeight += 10;
        if (sc.check) {
            earnedWeight += 10;
            reasons.push(`Meets special condition: ${sc.label}.`);
            hardRequirements.push({ label: sc.label, required: "Required", status: "met" });
        } else if (sc.missingCond) {
            missingInfo.push(sc.missingLabel);
            hardRequirements.push({ label: sc.label, required: "Required", status: "missing" });
        } else {
            hasHardFailure = true;
            failedRequirements.push(`Restricted to: ${sc.label}.`);
            hardRequirements.push({ label: sc.label, required: "Required", status: "not_met" });
        }
    }

    // 8. Academic field preference (Optional / Preference, weight 14)
    const isAllFields = fields.length === 0 || fields.some(f => ["all", "any", "all fields", "open"].includes(normalizeStr(f)));
    if (!isAllFields) {
        totalWeight += 14;
        if (!education.field) {
            missingInfo.push("Academic field");
            preferences.push({ label: "Academic field", value: fields.join(", "), status: "missing" });
        } else if (includesCaseInsensitive(fields, education.field) || includesCaseInsensitive(fields, education.course) || includesCaseInsensitive(fields, education.specialization)) {
            earnedWeight += 14;
            reasons.push(`Strong match for your field (${education.field}).`);
            preferences.push({ label: "Academic field", value: fields.join(", "), status: "met" });
        } else {
            preferences.push({ label: "Academic field", value: fields.join(", "), status: "partial" });
        }
    }

    // 9. Interests alignment (Optional / Preference, weight 10)
    const oppKeywords = [
        opportunity.type,
        ...fields,
        ...(Array.isArray(opportunity.tags) ? opportunity.tags : [])
    ].filter(Boolean);

    if (interests.length > 0 && oppKeywords.length > 0) {
        totalWeight += 10;
        const matchedInterests = interests.filter(interest =>
            oppKeywords.some(k => {
                const a = normalizeStr(interest);
                const b = normalizeStr(k);
                return a && b && (a === b || b.includes(a) || a.includes(b));
            })
        );
        if (matchedInterests.length > 0) {
            earnedWeight += 10;
            reasons.push(`Aligns with your interests: ${matchedInterests.slice(0, 3).join(", ")}.`);
            preferences.push({ label: "Interests", value: matchedInterests.join(", "), status: "met" });
        } else {
            preferences.push({ label: "Interests", value: oppKeywords.slice(0, 3).join(", "), status: "partial" });
        }
    }

    // Score calculation — never inflate or exclude strictly on optional missing fields
    const score = totalWeight > 0
        ? Math.min(100, Math.max(0, Math.round((earnedWeight / totalWeight) * 100)))
        : 70;

    // Determine transparent eligibility status
    let eligibilityStatus;
    if (hasHardFailure) {
        eligibilityStatus = "not_eligible";
    } else if (missingInfo.length > 0) {
        eligibilityStatus = "incomplete_profile";
    } else {
        eligibilityStatus = "likely_eligible";
    }

    const eligibilityLabel = {
        likely_eligible: "Likely Eligible",
        incomplete_profile: "Complete Profile to Verify",
        not_eligible: "Requirements Not Met"
    }[eligibilityStatus];

    return {
        score,
        eligibilityStatus,
        eligibilityLabel,
        reasons,
        failedRequirements,
        hardRequirements,
        preferences,
        missingInfo: [...new Set(missingInfo)]
    };
}

module.exports = calculateMatch;
