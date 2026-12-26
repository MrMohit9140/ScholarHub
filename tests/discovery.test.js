const test = require("node:test");
const assert = require("node:assert/strict");
const {
    computeFingerprint,
    parseRssOrAtom,
    parseJsonFeed,
    validateAndNormalize
} = require("../services/discoveryService");

test("computeFingerprint is deterministic and normalizes case/query params", () => {
    const a = computeFingerprint("National Merit Scholarship", "Govt of India", "https://scholarships.gov.in/?ref=1");
    const b = computeFingerprint("national  merit scholarship!", "govt of india", "https://scholarships.gov.in/?ref=2");
    assert.equal(a, b);
});

test("parseRssOrAtom extracts valid items from RSS XML", () => {
    const xml = `<?xml version="1.0"?>
        <rss version="2.0"><channel><title>Feed</title>
            <item>
                <title>Example Fellowship 2027</title>
                <link>https://example.org/fellowship-2027</link>
                <description>&lt;p&gt;Fully funded fellowship for undergraduates.&lt;/p&gt;</description>
                <pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate>
            </item>
        </channel></rss>`;
    const items = parseRssOrAtom(xml, { name: "Test Feed", url: "https://example.org/feed", defaultType: "fellowship" });
    assert.equal(items.length, 1);
    assert.equal(items[0].title, "Example Fellowship 2027");
    assert.equal(items[0].officialLink, "https://example.org/fellowship-2027");
    assert.ok(!items[0].description.includes("<p>"));
});

test("parseJsonFeed handles structured JSON API items", () => {
    const raw = {
        items: [
            { title: "Open Tech Grant", url: "https://example.org/grant", description: "Supports open source student builders.", type: "scholarship" }
        ]
    };
    const items = parseJsonFeed(raw, { name: "JSON API", url: "https://example.org/api", defaultType: "scholarship" });
    assert.equal(items.length, 1);
    assert.equal(items[0].type, "scholarship");
});

test("validateAndNormalize flags suspicious items for admin review", () => {
    const res = validateAndNormalize(
        {
            title: "Guaranteed Money Scholarship",
            officialLink: "https://example.org/suspicious",
            description: "Pay fee to claim your prize right away!"
        },
        { _id: "507f1f77bcf86cd799439011", name: "Untrusted", url: "https://example.org", autoApprove: true, verified: true }
    );
    assert.equal(res.doc.reviewStatus, "flagged");
    assert.equal(res.doc.verified, false);
    assert.ok(res.doc.reviewNotes.includes("suspicious"));
});

test("validateAndNormalize rejects unsafe URLs", () => {
    const res = validateAndNormalize(
        { title: "Bad Link Opportunity", officialLink: "javascript:alert(1)", description: "Should be rejected." },
        { _id: "507f1f77bcf86cd799439011", name: "Feed", url: "https://example.org" }
    );
    assert.equal(res.valid, false);
});
