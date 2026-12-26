const test = require("node:test");
const assert = require("node:assert/strict");
const calculateMatch = require("../services/matchingService");
const { calculateProfileCompletion, toPublicUser, safeUrl } = require("../services/profileService");

test("calculateMatch: fully eligible student scores high and is likely_eligible", () => {
    const student = {
        personal: { state: "Gujarat", gender: "Female" },
        education: { level: "Undergraduate", field: "Engineering", course: "B.Tech", institutionType: "Government", percentage: 86, cgpa: 8.8 },
        financial: { incomeAmount: 300000 },
        eligibility: { category: "OBC", girlStudent: true, firstGenerationStudent: false },
        interests: ["AI", "Engineering"]
    };
    const opp = {
        type: "scholarship",
        educationLevels: ["Undergraduate", "Diploma"],
        fields: ["Engineering", "Computer Science"],
        states: ["All India"],
        categories: ["All"],
        maxIncome: 800000,
        minPercentage: 60,
        specialEligibility: { girlStudentOnly: true },
        tags: ["Engineering", "Women in Tech"]
    };

    const result = calculateMatch(student, opp);
    assert.equal(result.eligibilityStatus, "likely_eligible");
    assert.equal(result.score, 100);
    assert.equal(result.missingInfo.length, 0);
    assert.ok(result.reasons.length >= 4);
});

test("calculateMatch: ineligible student fails hard requirement transparently", () => {
    const student = {
        personal: { state: "Maharashtra", gender: "Male" },
        education: { level: "Undergraduate", field: "Commerce", percentage: 55 },
        financial: { incomeAmount: 1200000 },
        eligibility: { category: "General", girlStudent: false },
        interests: []
    };
    const opp = {
        type: "scholarship",
        educationLevels: ["Undergraduate"],
        fields: ["Engineering"],
        states: ["Gujarat"],
        categories: ["SC", "ST"],
        maxIncome: 500000,
        minPercentage: 75,
        specialEligibility: { girlStudentOnly: true }
    };

    const result = calculateMatch(student, opp);
    assert.equal(result.eligibilityStatus, "not_eligible");
    assert.ok(result.failedRequirements.length >= 4);
    assert.ok(result.score < 30);
});

test("calculateMatch: missing profile data never falsely declares student eligible", () => {
    const opp = {
        type: "scholarship",
        educationLevels: ["Undergraduate"],
        states: ["Gujarat"],
        maxIncome: 400000,
        categories: ["EWS", "OBC"],
        minPercentage: 70
    };

    const result = calculateMatch(null, opp);
    assert.equal(result.eligibilityStatus, "incomplete_profile");
    assert.equal(result.eligibilityLabel, "Complete Profile to Verify");
    assert.ok(result.missingInfo.includes("Education level"));
    assert.ok(result.missingInfo.includes("Annual family income"));
    assert.ok(result.missingInfo.includes("Category"));
    assert.ok(result.missingInfo.includes("State / location"));
});

test("calculateProfileCompletion: empty vs filled profile", () => {
    const empty = calculateProfileCompletion(null);
    assert.equal(empty.percentage, 15);
    assert.ok(empty.missingFields.length > 5);

    const full = calculateProfileCompletion({
        personal: { state: "Delhi", dateOfBirth: new Date("2005-01-01") },
        education: { level: "Undergraduate", field: "Computer Science", course: "B.Tech", institution: "DTU", institutionType: "Government", cgpa: 8.5 },
        financial: { incomeAmount: 250000 },
        eligibility: { category: "General" },
        interests: ["AI"]
    });
    assert.equal(full.percentage, 100);
    assert.equal(full.missingFields.length, 0);
});

test("toPublicUser strips all sensitive personal/financial/account fields", () => {
    const pub = toPublicUser({
        _id: "507f1f77bcf86cd799439011",
        name: "Aarav",
        username: "aarav",
        email: "secret@example.com",
        password: "hashedvalue",
        phone: "9999999999",
        bio: "CS student",
        field: "Computer Science",
        publicInterests: ["Web Development"]
    });
    assert.equal(pub.email, undefined);
    assert.equal(pub.password, undefined);
    assert.equal(pub.phone, undefined);
    assert.equal(pub.username, "aarav");
});

test("safeUrl accepts http/https and rejects javascript: URLs", () => {
    assert.equal(safeUrl("https://scholarships.gov.in/"), "https://scholarships.gov.in/");
    assert.equal(safeUrl("javascript:alert(1)"), "");
    assert.equal(safeUrl("not a url"), "");
});
