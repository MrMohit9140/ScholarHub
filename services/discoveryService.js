const crypto = require("crypto");
const cheerio = require("cheerio");
const Opportunity = require("../models/opportunity");
const OpportunitySource = require("../models/opportunitySource");
const DiscoveryLog = require("../models/discoveryLog");
const { safeUrl } = require("./profileService");
const logger = require("../config/logger");

function computeFingerprint(title, provider, officialLink) {
    const key = [
        String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
        String(provider || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
        String(officialLink || "").toLowerCase().split("?")[0].trim()
    ].join("|");
    return crypto.createHash("sha256").update(key).digest("hex");
}

function makeSlug(title) {
    return String(title || "opportunity")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 90);
}

function stripHtml(text) {
    if (!text) return "";
    return cheerio.load(String(text)).text().replace(/\s+/g, " ").trim();
}

function parseRssOrAtom(xmlText, source) {
    const $ = cheerio.load(xmlText, { xmlMode: true });
    const items = [];

    $("item").each((_, el) => {
        const title = $(el).find("title").first().text().trim();
        const link = $(el).find("link").first().text().trim();
        const description = stripHtml($(el).find("description").first().text() || $(el).find("content\\:encoded").first().text());
        const pubDate = $(el).find("pubDate").first().text().trim();
        if (title && link) {
            items.push({
                title,
                officialLink: link,
                description: description || `Discovered from ${source.name}. Check official link for full eligibility and deadlines.`,
                provider: source.providerName || source.name,
                type: source.defaultType || "scholarship",
                source: source.name,
                sourceUrl: source.url,
                startDate: pubDate ? new Date(pubDate) : undefined,
                deadline: null
            });
        }
    });

    if (items.length === 0) {
        $("entry").each((_, el) => {
            const title = $(el).find("title").first().text().trim();
            const link = $(el).find("link").first().attr("href") || $(el).find("link").first().text().trim();
            const description = stripHtml($(el).find("summary").first().text() || $(el).find("content").first().text());
            const updated = $(el).find("updated").first().text().trim() || $(el).find("published").first().text().trim();
            if (title && link) {
                items.push({
                    title,
                    officialLink: link,
                    description: description || `Discovered from ${source.name}. Check official link for details.`,
                    provider: source.providerName || source.name,
                    type: source.defaultType || "scholarship",
                    source: source.name,
                    sourceUrl: source.url,
                    startDate: updated ? new Date(updated) : undefined,
                    deadline: null
                });
            }
        });
    }

    return items;
}

function parseJsonFeed(rawJson, source) {
    const arr = Array.isArray(rawJson)
        ? rawJson
        : Array.isArray(rawJson.items)
            ? rawJson.items
            : Array.isArray(rawJson.results)
                ? rawJson.results
                : Array.isArray(rawJson.data)
                    ? rawJson.data
                    : [];

    return arr.map(entry => ({
        title: entry.title || entry.name || "",
        officialLink: entry.officialLink || entry.url || entry.link || entry.html_url || "",
        description: stripHtml(entry.description || entry.summary || entry.body || ""),
        provider: entry.provider || entry.organization || source.providerName || source.name,
        type: entry.type || source.defaultType || "scholarship",
        educationLevels: Array.isArray(entry.educationLevels) ? entry.educationLevels : [],
        fields: Array.isArray(entry.fields) ? entry.fields : [],
        states: Array.isArray(entry.states) ? entry.states : ["All India"],
        categories: Array.isArray(entry.categories) ? entry.categories : ["All"],
        maxIncome: entry.maxIncome != null ? Number(entry.maxIncome) : null,
        minPercentage: entry.minPercentage != null ? Number(entry.minPercentage) : 0,
        deadline: entry.deadline ? new Date(entry.deadline) : null,
        source: source.name,
        sourceUrl: source.url
    })).filter(x => x.title && x.officialLink);
}

function validateAndNormalize(raw, source) {
    const issues = [];
    const title = String(raw.title || "").trim().slice(0, 220);
    const provider = String(raw.provider || source.providerName || source.name).trim().slice(0, 160);
    const link = safeUrl(raw.officialLink);
    const description = String(raw.description || "").trim().slice(0, 2500);

    if (!title || title.length < 4) issues.push("Title missing or too short.");
    if (!link) issues.push("Invalid or missing official URL.");
    if (!description || description.length < 20) issues.push("Description too short; needs review.");

    const validTypes = new Set([
        "scholarship", "internship", "course", "competition",
        "hackathon", "fellowship", "research", "leadership"
    ]);
    const type = validTypes.has(String(raw.type).toLowerCase())
        ? String(raw.type).toLowerCase()
        : (source.defaultType || "scholarship");

    let deadline = null;
    if (raw.deadline instanceof Date && !Number.isNaN(raw.deadline.getTime())) {
        deadline = raw.deadline;
    }

    const suspiciousPatterns = /\b(guaranteed money|pay fee to claim|whatsapp now|free iphone|click here urgently)\b/i;
    if (suspiciousPatterns.test(`${title} ${description}`)) {
        issues.push("Flagged for suspicious promotional wording.");
    }

    const isExpired = Boolean(deadline && deadline < new Date());
    const reviewStatus = issues.length > 0
        ? "flagged"
        : (source.autoApprove && source.verified ? "approved" : "pending");

    return {
        valid: Boolean(title && link),
        doc: {
            title,
            slug: makeSlug(title),
            type,
            provider,
            description: description || "See official website for complete eligibility and application details.",
            educationLevels: Array.isArray(raw.educationLevels) ? raw.educationLevels : [],
            fields: Array.isArray(raw.fields) ? raw.fields : [],
            states: Array.isArray(raw.states) && raw.states.length ? raw.states : ["All India"],
            location: raw.location || "All India",
            categories: Array.isArray(raw.categories) && raw.categories.length ? raw.categories : ["All"],
            maxIncome: typeof raw.maxIncome === "number" && !Number.isNaN(raw.maxIncome) ? raw.maxIncome : null,
            minPercentage: typeof raw.minPercentage === "number" && !Number.isNaN(raw.minPercentage) ? raw.minPercentage : 0,
            deadline,
            isExpired,
            officialLink: link,
            source: source.name,
            sourceId: source._id,
            sourceUrl: source.url,
            fingerprint: computeFingerprint(title, provider, link),
            verified: reviewStatus === "approved",
            reviewStatus,
            reviewNotes: issues.join(" "),
            lastCheckedAt: new Date()
        }
    };
}

async function fetchWithTimeout(url, timeoutMs = 10000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            headers: {
                "User-Agent": "ScholarHub-DiscoveryBot/1.0 (+https://scholarhub-qfn8.onrender.com)"
            }
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} ${res.statusText}`);
        }
        return await res.text();
    } finally {
        clearTimeout(timer);
    }
}

async function runSourceDiscovery(source) {
    const started = Date.now();
    const logData = {
        sourceId: source._id,
        sourceName: source.name,
        status: "skipped",
        fetchedCount: 0,
        insertedCount: 0,
        updatedCount: 0,
        duplicateCount: 0,
        flaggedCount: 0,
        expiredCount: 0,
        errorMessage: "",
        durationMs: 0
    };

    if (source.kind === "manual") {
        logData.status = "skipped";
        logData.errorMessage = "Manual-only source (no automated feed endpoint).";
        logData.durationMs = Date.now() - started;
        await DiscoveryLog.create(logData);
        return logData;
    }

    try {
        const rawText = await fetchWithTimeout(source.url);
        let parsed = [];
        if (source.kind === "rss") {
            parsed = parseRssOrAtom(rawText, source);
        } else if (source.kind === "json_api") {
            parsed = parseJsonFeed(JSON.parse(rawText), source);
        } else if (source.kind === "html_feed") {
            const $ = cheerio.load(rawText);
            $("a[href]").slice(0, 40).each((_, el) => {
                const title = $(el).text().replace(/\s+/g, " ").trim();
                let href = $(el).attr("href") || "";
                try {
                    href = new URL(href, source.url).toString();
                } catch (_) {
                    href = "";
                }
                if (title.length >= 12 && title.length <= 180 && /scholar|fellow|intern|grant|hackathon|competition|course/i.test(title) && href) {
                    parsed.push({ title, officialLink: href, description: `Listed on ${source.name}. Visit official website for eligibility details.` });
                }
            });
        }

        logData.fetchedCount = parsed.length;

        for (const item of parsed.slice(0, 60)) {
            const { valid, doc } = validateAndNormalize(item, source);
            if (!valid) {
                logData.flaggedCount++;
                continue;
            }
            if (doc.reviewStatus === "flagged") {
                logData.flaggedCount++;
            }

            const existing = await Opportunity.findOne({ fingerprint: doc.fingerprint });
            if (existing) {
                let changed = false;
                if (doc.description && existing.description !== doc.description && doc.description.length > existing.description.length) {
                    existing.description = doc.description;
                    changed = true;
                }
                if (doc.deadline && (!existing.deadline || existing.deadline.getTime() !== doc.deadline.getTime())) {
                    existing.deadline = doc.deadline;
                    existing.isExpired = doc.deadline < new Date();
                    changed = true;
                }
                existing.lastCheckedAt = new Date();
                if (changed) {
                    await existing.save();
                    logData.updatedCount++;
                } else {
                    await existing.save();
                    logData.duplicateCount++;
                }
            } else {
                await Opportunity.create(doc);
                logData.insertedCount++;
            }
        }

        source.status = parsed.length > 0 ? "healthy" : "warning";
        source.lastRunAt = new Date();
        source.lastSuccessAt = new Date();
        source.lastError = parsed.length === 0 ? "Feed responded, but no matching opportunity items were parsed." : "";
        source.itemsFoundLastRun = parsed.length;
        await source.save();

        logData.status = parsed.length > 0 ? "success" : "partial";
    } catch (err) {
        source.status = "unavailable";
        source.lastRunAt = new Date();
        source.lastError = err.message;
        await source.save();

        logData.status = "failed";
        logData.errorMessage = err.message;
        logger.warn("Discovery source unavailable", { source: source.name, error: err.message });
    }

    logData.durationMs = Date.now() - started;
    await DiscoveryLog.create(logData);
    return logData;
}

async function markExpiredOpportunities() {
    const res = await Opportunity.updateMany(
        {
            deadline: { $ne: null, $lt: new Date() },
            isExpired: false
        },
        { $set: { isExpired: true } }
    );
    return res.modifiedCount || 0;
}

async function runDiscoveryPipeline() {
    const expiredCount = await markExpiredOpportunities();
    const sources = await OpportunitySource.find({ enabled: true });
    const results = [];
    for (const source of sources) {
        results.push(await runSourceDiscovery(source));
    }
    return { expiredCount, sourcesProcessed: sources.length, results };
}

module.exports = {
    computeFingerprint,
    makeSlug,
    parseRssOrAtom,
    parseJsonFeed,
    validateAndNormalize,
    runSourceDiscovery,
    markExpiredOpportunities,
    runDiscoveryPipeline
};
