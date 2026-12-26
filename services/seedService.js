const Opportunity = require("../models/opportunity");
const OpportunitySource = require("../models/opportunitySource");
const { computeFingerprint, makeSlug } = require("./discoveryService");
const logger = require("../config/logger");

/**
 * Real, publicly accessible official Indian & global student opportunity portals.
 * Deadlines are left null where annual cycles vary — students are directed to the
 * official portal to verify exact current-year dates.
 */
const CURATED_OPPORTUNITIES = [
    {
        title: "National Scholarship Portal (Central Sector Scheme)",
        type: "scholarship",
        provider: "Ministry of Education, Government of India",
        description: "Central government merit scholarship for undergraduate and postgraduate students from low-income families across India. Applications open annually via the official NSP portal.",
        eligibilitySummary: "Top percentile Class 12 graduates pursuing regular degree courses; verify current-year income cap on NSP.",
        benefitSummary: "Annual financial assistance disbursed via DBT",
        educationLevels: ["Undergraduate", "Postgraduate"],
        fields: ["Engineering", "Science", "Commerce", "Arts", "Medical", "Management", "Law", "Computer Science", "Electronics"],
        states: ["All India"],
        location: "All India",
        categories: ["All"],
        minPercentage: 80,
        maxIncome: 450000,
        officialLink: "https://scholarships.gov.in/",
        requiredDocuments: ["Aadhaar Card", "Class 12 Marksheet", "Income Certificate", "Bank Passbook", "Bonafide Certificate"],
        tags: ["Government", "DBT", "Merit", "NSP"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "AICTE Pragati Scholarship Scheme for Girl Students",
        type: "scholarship",
        provider: "AICTE (All India Council for Technical Education)",
        description: "Dedicated scheme empowering girl students admitted to first year of degree or diploma technical courses in AICTE-approved institutions.",
        eligibilitySummary: "Female students in AICTE-approved technical degree/diploma programs; max 2 girl children per family.",
        benefitSummary: "Up to ₹50,000 per annum towards tuition and academic expenses",
        amount: 50000,
        educationLevels: ["Diploma", "Undergraduate"],
        fields: ["Engineering", "Computer Science", "Electronics"],
        states: ["All India"],
        location: "All India",
        categories: ["All"],
        maxIncome: 800000,
        specialEligibility: { girlStudentOnly: true },
        officialLink: "https://www.aicte-india.org/schemes/students-development-schemes/Pragati",
        requiredDocuments: ["Admission Letter", "Income Certificate", "Previous Marksheet", "Bank Details", "Bonafide Certificate"],
        tags: ["Women in Tech", "AICTE", "Engineering"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "AICTE Saksham Scholarship for Differently-Abled Students",
        type: "scholarship",
        provider: "AICTE",
        description: "Encouragement scholarship supporting specially-abled students (minimum 40% disability) pursuing technical degree or diploma education in AICTE-approved colleges.",
        eligibilitySummary: "Students with ≥40% disability admitted to AICTE-approved technical programs.",
        benefitSummary: "Up to ₹50,000 per annum for academic expenses",
        amount: 50000,
        educationLevels: ["Diploma", "Undergraduate"],
        fields: ["Engineering", "Computer Science", "Electronics"],
        states: ["All India"],
        location: "All India",
        categories: ["All"],
        maxIncome: 800000,
        specialEligibility: { disabilityRequired: true },
        officialLink: "https://www.aicte-india.org/schemes/students-development-schemes/Saksham",
        requiredDocuments: ["Disability Certificate", "Admission Letter", "Income Certificate", "Bank Details"],
        tags: ["Disability", "AICTE", "Technical"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: false
    },
    {
        title: "INSPIRE Scholarship (SHE) — Department of Science & Technology",
        type: "scholarship",
        provider: "Department of Science & Technology, Govt. of India",
        description: "Scholarship for Higher Education supporting top-performing students pursuing Natural and Basic Sciences at B.Sc., BS, and Int. M.Sc./M.S. levels.",
        eligibilitySummary: "Top 1% in Class 12 board exams or JEE/NEET rank qualifiers enrolled in basic/natural sciences.",
        benefitSummary: "Annual scholarship and summer research mentorship grant",
        educationLevels: ["Undergraduate", "Postgraduate"],
        fields: ["Science"],
        states: ["All India"],
        location: "All India",
        categories: ["All"],
        minPercentage: 85,
        officialLink: "https://online-inspire.gov.in/",
        requiredDocuments: ["Class 12 Marksheet", "Endorsement Form", "Rank Certificate (if applicable)", "Bank Passbook"],
        tags: ["Science", "Research", "DST", "Merit"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "Google Summer of Code (GSoC)",
        type: "internship",
        provider: "Google Open Source",
        description: "Global online program pairing university students and open-source beginners with mentoring organizations to contribute real production code during summer.",
        eligibilitySummary: "18+ years old, open-source beginner or student; no GPA or income requirement.",
        benefitSummary: "Paid stipend based on project size and country purchasing power",
        educationLevels: ["Undergraduate", "Postgraduate", "PhD", "Diploma"],
        fields: ["Computer Science", "Engineering", "Electronics", "Science"],
        states: ["All India"],
        location: "Remote / Global",
        categories: ["All"],
        officialLink: "https://summerofcode.withgoogle.com/",
        requiredDocuments: ["Project Proposal", "GitHub / Portfolio Link"],
        tags: ["Open Source", "Coding", "Remote", "Paid", "AI", "Web Development"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "AICTE National Internship Portal",
        type: "internship",
        provider: "AICTE & Ministry of Education",
        description: "Official centralized internship portal connecting Indian students with government ministries, smart cities, PSUs, and vetted private organizations.",
        eligibilitySummary: "Students enrolled in recognized Indian colleges and universities.",
        benefitSummary: "Verified certificates and stipends depending on role",
        educationLevels: ["Diploma", "Undergraduate", "Postgraduate"],
        fields: ["Engineering", "Computer Science", "Electronics", "Management", "Commerce", "Arts", "Science", "Law"],
        states: ["All India"],
        location: "India / Hybrid / Remote",
        categories: ["All"],
        officialLink: "https://internship.aicte-india.org/",
        requiredDocuments: ["Resume", "College ID", "Academic Transcripts"],
        tags: ["Internship", "Government", "PSU", "AICTE"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "Smart India Hackathon (SIH)",
        type: "hackathon",
        provider: "Ministry of Education's Innovation Cell",
        description: "Nationwide product development hackathon inviting student teams to solve real-world software and hardware problem statements from government ministries and industry.",
        eligibilitySummary: "Teams of 6 students from recognized Indian institutions (at least one female team member as per official guidelines).",
        benefitSummary: "Cash prizes, national recognition, and incubation pathways",
        educationLevels: ["Undergraduate", "Postgraduate", "Diploma"],
        fields: ["Engineering", "Computer Science", "Electronics", "Science", "Management"],
        states: ["All India"],
        location: "All India (Grand Finale Centers)",
        categories: ["All"],
        officialLink: "https://www.sih.gov.in/",
        requiredDocuments: ["College Nomination Letter", "Idea Presentation PDF", "Student IDs"],
        tags: ["Hackathon", "Innovation", "Hardware", "Software", "AI"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "NPTEL / SWAYAM Free Certification Courses",
        type: "course",
        provider: "IITs & IISc (Ministry of Education)",
        description: "High-quality university courses in engineering, computer science, humanities, and management taught by IIT and IISc faculty. Learning is free; optional proctored exam fee applies.",
        eligibilitySummary: "Open to all students and lifelong learners worldwide.",
        benefitSummary: "Free video lectures and optional credit-transferable IIT/IISc certificates",
        educationLevels: ["Class 11-12", "Diploma", "Undergraduate", "Postgraduate", "PhD"],
        fields: ["Engineering", "Computer Science", "Electronics", "Science", "Management", "Commerce", "Arts"],
        states: ["All India"],
        location: "Online / Self-Paced",
        categories: ["All"],
        officialLink: "https://nptel.ac.in/",
        requiredDocuments: ["Email Registration"],
        tags: ["Courses", "IIT", "Online Learning", "Programming", "AI", "Electronics"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: false
    },
    {
        title: "Aspire Leaders Program",
        type: "leadership",
        provider: "Aspire Institute",
        description: "Free global leadership development program designed for first-generation and low-income university students, offering mentorship, masterclasses, and seed-funding opportunities.",
        eligibilitySummary: "Undergraduate students aged 18–29 from limited-income or first-generation backgrounds.",
        benefitSummary: "Fully funded virtual leadership curriculum & alumni network",
        educationLevels: ["Undergraduate"],
        fields: ["Engineering", "Computer Science", "Electronics", "Science", "Commerce", "Arts", "Management", "Law", "Medical"],
        states: ["All India"],
        location: "Online / Global",
        categories: ["All"],
        specialEligibility: { firstGenerationOnly: true },
        officialLink: "https://www.aspireleaders.org/",
        requiredDocuments: ["Online Application Form", "Proof of Enrollment (if shortlisted)"],
        tags: ["Leadership", "First-Gen", "Global", "Mentorship"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "MITACS Globalink Research Internship",
        type: "research",
        provider: "Mitacs Canada",
        description: "Competitive 12-week summer research internship connecting senior undergraduate students from partner countries (including India) with faculty labs at Canadian universities.",
        eligibilitySummary: "Full-time undergraduate students with 1–3 semesters remaining and strong academic standing.",
        benefitSummary: "Funded travel, housing, stipend, and international lab mentorship",
        educationLevels: ["Undergraduate"],
        fields: ["Engineering", "Computer Science", "Electronics", "Science", "Medical"],
        states: ["All India"],
        location: "Canada (International)",
        categories: ["All"],
        minCGPA: 7.5,
        officialLink: "https://www.mitacs.ca/our-programs/globalink-research-internship-students/",
        requiredDocuments: ["Official Transcript", "CV", "Reference Letters", "Research Interest Statement"],
        tags: ["Research", "International", "Fellowship", "Summer"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: false
    },
    {
        title: "Teach For India Fellowship",
        type: "fellowship",
        provider: "Teach For India",
        description: "Two-year full-time paid fellowship placing graduates and young professionals in low-income schools to drive educational equity and develop leadership skills.",
        eligibilitySummary: "Graduates holding a bachelor's degree by fellowship start date; Indian citizens or OCIs.",
        benefitSummary: "Monthly stipend, housing allowance (where applicable), and leadership training",
        educationLevels: ["Undergraduate", "Postgraduate"],
        fields: ["Arts", "Science", "Commerce", "Engineering", "Management", "Law", "Computer Science"],
        states: ["All India"],
        location: "Multiple Indian Cities",
        categories: ["All"],
        officialLink: "https://www.teachforindia.org/fellowship",
        requiredDocuments: ["Application Essays", "Resume", "Bachelor's Degree Certificate"],
        tags: ["Fellowship", "Education", "Leadership", "Social Impact"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: false
    },
    {
        title: "Reliance Foundation Undergraduate Scholarship",
        type: "scholarship",
        provider: "Reliance Foundation",
        description: "Merit-cum-means scholarship supporting up to 5,000 first-year undergraduate students across all disciplines in India with funding and a vibrant alumni community.",
        eligibilitySummary: "First-year regular undergraduate students who scored ≥60% in Class 12 with qualifying household income.",
        benefitSummary: "Up to ₹2,00,000 over the duration of the undergraduate degree",
        amount: 200000,
        educationLevels: ["Undergraduate"],
        fields: ["Engineering", "Computer Science", "Electronics", "Science", "Commerce", "Arts", "Management", "Law", "Medical"],
        states: ["All India"],
        location: "All India",
        categories: ["All"],
        minPercentage: 60,
        maxIncome: 1500000,
        officialLink: "https://www.scholarships.reliancefoundation.org/",
        requiredDocuments: ["Class 10 & 12 Marksheets", "Income Proof", "Bonafide Certificate", "Aptitude Test"],
        tags: ["Private", "Merit Cum Means", "Undergraduate"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: true
    },
    {
        title: "ICPC — International Collegiate Programming Contest",
        type: "competition",
        provider: "ICPC Foundation",
        description: "Premier global algorithmic programming competition for university teams. Sharpen data structures, algorithms, and teamwork through regional and world finals.",
        eligibilitySummary: "Teams of 3 enrolled university students meeting ICPC eligibility rules.",
        benefitSummary: "Global recognition, medals, and top tech career visibility",
        educationLevels: ["Undergraduate", "Postgraduate"],
        fields: ["Computer Science", "Engineering", "Electronics", "Science"],
        states: ["All India"],
        location: "Regional Centers & Global Finals",
        categories: ["All"],
        officialLink: "https://icpc.global/",
        requiredDocuments: ["University Coach Registration", "Student Enrollment Proof"],
        tags: ["Programming", "Competition", "Algorithms", "Coding"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: false
    },
    {
        title: "IASc-INSA-NASI Summer Research Fellowship Program",
        type: "research",
        provider: "Indian Academy of Sciences, INSA & NASI",
        description: "Joint national fellowship enabling bright students and teachers to work on two-month summer research projects with leading scientists across premier Indian institutes.",
        eligibilitySummary: "Undergraduate/postgraduate science, engineering, and medicine students meeting program cutoffs.",
        benefitSummary: "Travel support and monthly fellowship stipend",
        educationLevels: ["Undergraduate", "Postgraduate"],
        fields: ["Science", "Engineering", "Computer Science", "Electronics", "Medical"],
        states: ["All India"],
        location: "Premier Institutes Across India",
        categories: ["All"],
        minPercentage: 65,
        officialLink: "https://www.ias.ac.in/",
        requiredDocuments: ["Marksheets", "Statement of Purpose", "Faculty Recommendation"],
        tags: ["Research", "Fellowship", "Science", "Engineering", "Summer"],
        source: "Curated Official Portal",
        verified: true,
        reviewStatus: "approved",
        featured: false
    }
];

const DEFAULT_SOURCES = [
    {
        name: "National Scholarship Portal (NSP)",
        url: "https://scholarships.gov.in/",
        kind: "manual",
        defaultType: "scholarship",
        providerName: "Government of India",
        enabled: true,
        verified: true,
        status: "healthy",
        termsNote: "Official central portal. Manual/admin review recommended — automated scraping avoided to respect portal terms and anti-bot controls."
    },
    {
        name: "AICTE Scholarship & Internship Schemes",
        url: "https://www.aicte-india.org/schemes/students-development-schemes",
        kind: "manual",
        defaultType: "scholarship",
        providerName: "AICTE",
        enabled: true,
        verified: true,
        status: "healthy",
        termsNote: "Official statutory body announcements verified by ScholarHub admins."
    },
    {
        name: "Opportunity Desk (Public RSS)",
        url: "https://opportunitydesk.org/feed/",
        kind: "rss",
        defaultType: "fellowship",
        providerName: "Opportunity Desk",
        enabled: true,
        autoApprove: false,
        verified: false,
        status: "untested",
        termsNote: "Public RSS feed; discovered entries go to admin review queue before publishing."
    },
    {
        name: "Scholars4Dev (Public RSS)",
        url: "https://www.scholars4dev.com/feed/",
        kind: "rss",
        defaultType: "scholarship",
        providerName: "Scholars4Dev",
        enabled: true,
        autoApprove: false,
        verified: false,
        status: "untested",
        termsNote: "Public RSS feed; discovered entries go to admin review queue before publishing."
    }
];

async function seedInitialData() {
    let oppsInserted = 0;
    let sourcesInserted = 0;

    for (const item of CURATED_OPPORTUNITIES) {
        const fingerprint = computeFingerprint(item.title, item.provider, item.officialLink);
        const existing = await Opportunity.findOne({ fingerprint }).lean();
        if (!existing) {
            await Opportunity.create({
                ...item,
                slug: makeSlug(item.title),
                fingerprint,
                lastCheckedAt: new Date()
            });
            oppsInserted++;
        }
    }

    for (const src of DEFAULT_SOURCES) {
        const existing = await OpportunitySource.findOne({ url: src.url }).lean();
        if (!existing) {
            await OpportunitySource.create(src);
            sourcesInserted++;
        }
    }

    if (oppsInserted > 0 || sourcesInserted > 0) {
        logger.info("Seeded initial ScholarHub catalog", { oppsInserted, sourcesInserted });
    }
    return { oppsInserted, sourcesInserted };
}

module.exports = { seedInitialData, CURATED_OPPORTUNITIES, DEFAULT_SOURCES };
