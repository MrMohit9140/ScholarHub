const crypto = require('crypto');
const Parser = require('rss-parser');
const Opportunity = require('../models/Opportunity');
const OpportunitySource = require('../models/OpportunitySource');
const { notifyAdminsForReview } = require('./notificationService');

const FETCH_TIMEOUT_MS = Number(process.env.DISCOVERY_FETCH_TIMEOUT_MS) || 10000;

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getByPath(obj, pathStr) {
  if (!obj || !pathStr) return undefined;
  return String(pathStr)
    .split('.')
    .reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

function buildContentHash(payload) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        title: payload.title,
        provider: payload.provider,
        description: payload.description,
        deadline: payload.deadline,
        officialApplyUrl: payload.officialApplyUrl,
      })
    )
    .digest('hex');
}

function normalizeCandidate(raw, source) {
  const mapping = source.fieldMapping || {};
  const title = String(
    getByPath(raw, mapping.title || 'title') || raw.name || ''
  ).trim();
  const officialApplyUrl = String(
    getByPath(raw, mapping.officialApplyUrl || 'officialApplyUrl') ||
      raw.link ||
      raw.url ||
      raw.applyUrl ||
      ''
  ).trim();

  if (!title || !officialApplyUrl) {
    return null;
  }

  const description = stripHtml(
    getByPath(raw, mapping.description || 'description') ||
      raw.contentSnippet ||
      raw.summary ||
      raw.content ||
      title
  ).slice(0, 4800);

  const provider = String(
    getByPath(raw, mapping.provider || 'provider') ||
      raw.creator ||
      raw.author ||
      source.name
  ).trim();

  const deadlineRaw = getByPath(raw, mapping.deadline || 'deadline') || raw.closingDate || null;
  const parsedDeadline = deadlineRaw ? new Date(deadlineRaw) : null;
  const deadline =
    parsedDeadline && !Number.isNaN(parsedDeadline.getTime()) ? parsedDeadline : null;

  const externalId = String(
    getByPath(raw, mapping.externalId || 'externalId') ||
      raw.id ||
      raw.guid ||
      officialApplyUrl
  ).trim();

  const validTypes = Opportunity.OPPORTUNITY_TYPES;
  const rawType = String(getByPath(raw, mapping.type || 'type') || source.defaultType || 'Scholarship');
  const type = validTypes.includes(rawType) ? rawType : source.defaultType || 'Scholarship';

  const normalized = {
    title: title.slice(0, 200),
    provider: provider.slice(0, 160),
    type,
    category: String(getByPath(raw, mapping.category || 'category') || 'General').slice(0, 100),
    description: description || `${title} from ${provider}`,
    amountOrBenefit: String(raw.amountOrBenefit || raw.amount || '').slice(0, 200),
    officialApplyUrl,
    deadline,
    eligibility: {
      educationLevels: Array.isArray(raw.educationLevels) ? raw.educationLevels : [],
      courses: Array.isArray(raw.courses) ? raw.courses : [],
      fields: Array.isArray(raw.fields) ? raw.fields : [],
      states: Array.isArray(raw.states) ? raw.states : [],
      categories: Array.isArray(raw.categories) ? raw.categories : [],
      minPercentage:
        typeof raw.minPercentage === 'number' ? raw.minPercentage : null,
      minCgpa: typeof raw.minCgpa === 'number' ? raw.minCgpa : null,
      maxFamilyIncome:
        typeof raw.maxFamilyIncome === 'number' ? raw.maxFamilyIncome : null,
      summary: String(raw.eligibilitySummary || '').slice(0, 1000),
    },
    requiredDocuments: Array.isArray(raw.requiredDocuments) ? raw.requiredDocuments : [],
    externalId,
  };

  normalized.contentHash = buildContentHash(normalized);
  return normalized;
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'ScholarHub-DiscoveryBot/1.0 (+https://github.com/MrMohit9140/ScholarHub)',
        Accept: 'application/json, application/rss+xml, application/xml, text/xml',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

const ADAPTERS = {
  async rss(source) {
    const response = await fetchWithTimeout(source.sourceUrl);
    const xml = await response.text();
    const parser = new Parser();
    const feed = await parser.parseString(xml);
    return (feed.items || []).map((item) => normalizeCandidate(item, source)).filter(Boolean);
  },

  async json_api(source) {
    const response = await fetchWithTimeout(source.sourceUrl);
    const payload = await response.json();
    const list = Array.isArray(payload)
      ? payload
      : payload.items || payload.data || payload.results || payload.opportunities || [];
    if (!Array.isArray(list)) {
      throw new Error('JSON API response did not contain an array of opportunities.');
    }
    return list.map((item) => normalizeCandidate(item, source)).filter(Boolean);
  },

  async gov_portal(source) {
    const response = await fetchWithTimeout(source.sourceUrl);
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = await response.json();
      const list = Array.isArray(payload)
        ? payload
        : payload.items || payload.data || payload.schemes || payload.scholarships || [];
      return list.map((item) => normalizeCandidate(item, source)).filter(Boolean);
    }
    if (contentType.includes('xml') || contentType.includes('rss')) {
      const xml = await response.text();
      const parser = new Parser();
      const feed = await parser.parseString(xml);
      return (feed.items || []).map((item) => normalizeCandidate(item, source)).filter(Boolean);
    }
    throw new Error(
      'Configured government portal URL did not return structured JSON or RSS/XML. HTML scraping/CAPTCHA bypass is disallowed.'
    );
  },

  async university_portal(source) {
    return ADAPTERS.gov_portal(source);
  },

  async manual_feed(source) {
    if (Array.isArray(source.fieldMapping?.inlineItems)) {
      return source.fieldMapping.inlineItems
        .map((item) => normalizeCandidate(item, source))
        .filter(Boolean);
    }
    return ADAPTERS.json_api(source);
  },
};

async function discoverFromSource(sourceIdOrDoc) {
  const source =
    typeof sourceIdOrDoc === 'string' || !sourceIdOrDoc.save
      ? await OpportunitySource.findById(sourceIdOrDoc._id || sourceIdOrDoc)
      : sourceIdOrDoc;

  if (!source) {
    throw new Error('OpportunitySource not found');
  }

  const adapter = ADAPTERS[source.adapterType];
  if (!adapter) {
    throw new Error(`Unsupported adapter type: ${source.adapterType}`);
  }

  const now = new Date();
  let imported = 0;
  let updated = 0;
  let skippedDuplicates = 0;

  try {
    const candidates = await adapter(source);

    for (const item of candidates) {
      const existing = await Opportunity.findOne({
        $or: [
          {
            'sourceInfo.sourceId': source._id,
            'sourceInfo.externalId': item.externalId,
          },
          { officialApplyUrl: item.officialApplyUrl },
          {
            title: item.title,
            provider: item.provider,
          },
        ],
      });

      if (!existing) {
        await Opportunity.create({
          title: item.title,
          provider: item.provider,
          type: item.type,
          category: item.category,
          description: item.description,
          amountOrBenefit: item.amountOrBenefit,
          eligibility: item.eligibility,
          requiredDocuments: item.requiredDocuments,
          deadline: item.deadline,
          officialApplyUrl: item.officialApplyUrl,
          verificationStatus:
            item.deadline && item.deadline < now ? 'Expired' : 'Discovered',
          sourceInfo: {
            sourceId: source._id,
            sourceName: source.name,
            sourceUrl: source.sourceUrl,
            externalId: item.externalId,
            discoveredAt: now,
            lastCheckedAt: now,
            lastUpdatedAt: now,
            syncError: '',
            contentHash: item.contentHash,
          },
        });
        imported += 1;
      } else if (existing.sourceInfo?.contentHash !== item.contentHash) {
        existing.description = item.description;
        existing.amountOrBenefit = item.amountOrBenefit || existing.amountOrBenefit;
        existing.deadline = item.deadline || existing.deadline;
        existing.sourceInfo.lastCheckedAt = now;
        existing.sourceInfo.lastUpdatedAt = now;
        existing.sourceInfo.syncError = '';
        existing.sourceInfo.contentHash = item.contentHash;
        if (existing.deadline && existing.deadline < now) {
          existing.verificationStatus = 'Expired';
        }
        await existing.save();
        updated += 1;
      } else {
        existing.sourceInfo.lastCheckedAt = now;
        await existing.save();
        skippedDuplicates += 1;
      }
    }

    source.lastCheckedAt = now;
    source.lastSuccessAt = now;
    source.lastStatus = 'success';
    source.lastError = '';
    source.itemsImportedCount += imported;
    source.itemsUpdatedCount += updated;
    await source.save();

    if (imported > 0) {
      await notifyAdminsForReview({
        title: `${imported} newly discovered opportunities need review`,
        message: `Source "${source.name}" imported ${imported} new item(s) awaiting admin verification.`,
        link: '/admin/opportunities?status=Discovered',
      });
    }

    return {
      sourceId: source._id,
      sourceName: source.name,
      status: 'success',
      imported,
      updated,
      skippedDuplicates,
    };
  } catch (err) {
    source.lastCheckedAt = now;
    source.lastStatus = 'failed';
    source.lastError = err.message || 'Unknown source sync error';
    await source.save();

    await notifyAdminsForReview({
      title: `Discovery source failed: ${source.name}`,
      message: `Sync error: ${source.lastError}`,
      link: '/admin/opportunities#sources',
    });

    return {
      sourceId: source._id,
      sourceName: source.name,
      status: 'failed',
      error: source.lastError,
      imported,
      updated,
      skippedDuplicates,
    };
  }
}

async function runAllActiveSources() {
  const sources = await OpportunitySource.find({ isActive: true });
  if (sources.length === 0) {
    return {
      liveDiscoveryActive: false,
      configuredSources: 0,
      message:
        'Live discovery is not yet active because no external OpportunitySource entries are configured.',
      results: [],
    };
  }

  const results = [];
  for (const source of sources) {
    results.push(await discoverFromSource(source));
  }

  return {
    liveDiscoveryActive: true,
    configuredSources: sources.length,
    results,
  };
}

async function markExpiredOpportunities() {
  const now = new Date();
  const result = await Opportunity.updateMany(
    {
      deadline: { $lt: now },
      verificationStatus: { $in: ['Discovered', 'Pending Review', 'Verified'] },
    },
    {
      $set: { verificationStatus: 'Expired' },
    }
  );
  return { expiredCount: result.modifiedCount || 0 };
}

async function detectDuplicateOpportunities() {
  const groups = await Opportunity.aggregate([
    {
      $group: {
        _id: {
          title: { $toLower: '$title' },
          provider: { $toLower: '$provider' },
        },
        ids: { $push: '$_id' },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
  ]);
  return groups;
}

module.exports = {
  ADAPTERS,
  discoverFromSource,
  runAllActiveSources,
  markExpiredOpportunities,
  detectDuplicateOpportunities,
};
