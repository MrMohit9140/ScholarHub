require('dotenv').config();
const { connectDB, disconnectDB } = require('../config/db');
const Opportunity = require('../models/Opportunity');

const OFFICIAL_OPPORTUNITIES = [
  {
    title: 'Post-Matric Scholarship for Minorities (NSP)',
    provider: 'Ministry of Minority Affairs, Govt. of India',
    type: 'Scholarship',
    category: 'Government / Means-Based',
    description:
      'Financial assistance for students from notified minority communities pursuing Class 11, 12, Undergraduate, Postgraduate, M.Phil., or Ph.D. programs in recognized institutions.',
    amountOrBenefit: 'Admission & Tuition Fee + Maintenance Allowance',
    eligibility: {
      educationLevels: ['High School', 'Diploma', 'Undergraduate', 'Postgraduate', 'Doctorate'],
      courses: ['All'],
      fields: ['All'],
      states: ['All India'],
      categories: ['Minority'],
      minPercentage: 50,
      maxFamilyIncome: 200000,
      summary: 'Minimum 50% marks in previous final examination; annual family income ≤ ₹2,00,000.',
    },
    requiredDocuments: ['Aadhaar Card', 'Income Certificate', 'Previous Marksheet', 'Bonafide Certificate'],
    deadline: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://scholarships.gov.in/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: true,
    sourceInfo: { sourceName: 'National Scholarship Portal (Official Reference)', sourceUrl: 'https://scholarships.gov.in/' },
  },
  {
    title: 'AICTE Pragati Scholarship for Girl Students',
    provider: 'All India Council for Technical Education (AICTE)',
    type: 'Scholarship',
    category: 'STEM / Women in Tech',
    description:
      'AICTE scheme supporting meritorious female students admitted to First Year of Degree/Diploma technical courses in AICTE-approved institutions.',
    amountOrBenefit: '₹50,000 per annum',
    eligibility: {
      educationLevels: ['Diploma', 'Undergraduate'],
      courses: ['B.Tech', 'B.E.', 'Diploma Engineering', 'Technical'],
      fields: ['Engineering', 'Technology', 'Computer Science'],
      states: ['All India'],
      categories: ['All'],
      genders: ['Female'],
      maxFamilyIncome: 800000,
      summary: 'Female students in AICTE-approved technical diploma/degree programs; family income ≤ ₹8,00,000.',
    },
    requiredDocuments: ['10th & 12th Marksheet', 'Income Certificate', 'Admission Letter', 'Bank Passbook'],
    deadline: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://www.aicte-india.org/schemes/students-development-schemes/Pragati',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: true,
    sourceInfo: { sourceName: 'AICTE Official Portal', sourceUrl: 'https://www.aicte-india.org/' },
  },
  {
    title: 'INSPIRE Scholarship for Higher Education (SHE)',
    provider: 'Department of Science & Technology (DST), Govt. of India',
    type: 'Scholarship',
    category: 'Merit-Based / Natural Sciences',
    description:
      'Merit scholarship encouraging talented youth to undertake higher education in Natural and Basic Sciences at B.Sc., B.S., and Integrated M.Sc. levels.',
    amountOrBenefit: '₹80,000 per annum',
    eligibility: {
      educationLevels: ['Undergraduate'],
      courses: ['B.Sc.', 'B.S.', 'Integrated M.Sc.'],
      fields: ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Basic Sciences'],
      states: ['All India'],
      categories: ['All'],
      minPercentage: 85,
      summary: 'Top 1% in Class 12 board exams or JEE/NEET top rankers enrolled in Basic & Natural Sciences.',
    },
    requiredDocuments: ['Class 12 Marksheet', 'Endorsement Certificate', 'Rank Card (if applicable)'],
    deadline: new Date(Date.now() + 50 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://online-inspire.gov.in/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: true,
    sourceInfo: { sourceName: 'DST INSPIRE Portal', sourceUrl: 'https://online-inspire.gov.in/' },
  },
  {
    title: 'Central Sector Scheme of Scholarship for College & University Students',
    provider: 'Department of Higher Education, Ministry of Education',
    type: 'Scholarship',
    category: 'Merit & Means',
    description:
      'Provides financial support to meritorious students from low-income families to meet day-to-day expenses while pursuing regular degree courses.',
    amountOrBenefit: '₹12,000 – ₹20,000 per annum',
    eligibility: {
      educationLevels: ['Undergraduate', 'Postgraduate'],
      courses: ['All'],
      fields: ['All'],
      states: ['All India'],
      categories: ['All'],
      minPercentage: 80,
      maxFamilyIncome: 450000,
      summary: 'Above 80th percentile in Class 12 board exam; family income ≤ ₹4,50,000.',
    },
    requiredDocuments: ['Class 12 Marksheet', 'Income Certificate', 'College Verification'],
    deadline: new Date(Date.now() + 35 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://scholarships.gov.in/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: false,
    sourceInfo: { sourceName: 'National Scholarship Portal', sourceUrl: 'https://scholarships.gov.in/' },
  },
  {
    title: 'Smart India Hackathon (SIH)',
    provider: 'Ministry of Education Innovation Cell & AICTE',
    type: 'Hackathon',
    category: 'Innovation / Engineering',
    description:
      'Nationwide innovation initiative providing students a platform to solve pressing real-world problem statements posed by government ministries and industries.',
    amountOrBenefit: '₹1,00,000 per winning problem statement + mentorship',
    eligibility: {
      educationLevels: ['Undergraduate', 'Postgraduate', 'Diploma'],
      courses: ['B.Tech', 'B.E.', 'BCA', 'MCA', 'M.Tech', 'B.Sc.'],
      fields: ['Computer Science', 'Information Technology', 'Engineering', 'Design'],
      states: ['All India'],
      categories: ['All'],
      summary: 'Open to teams of 6 students from recognized Indian HEIs.',
    },
    requiredDocuments: ['College ID Card', 'SPOC Nomination Letter', 'Idea Presentation'],
    deadline: new Date(Date.now() + 40 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://www.sih.gov.in/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: true,
    sourceInfo: { sourceName: 'SIH Official Portal', sourceUrl: 'https://www.sih.gov.in/' },
  },
  {
    title: 'Google STEP Internship',
    provider: 'Google',
    type: 'Internship',
    category: 'Software Engineering',
    description:
      '10-12 week developmental internship for first and second-year undergraduate students passionate about computer science and software development.',
    amountOrBenefit: 'Paid Internship + Technical Mentorship',
    eligibility: {
      educationLevels: ['Undergraduate'],
      courses: ['B.Tech', 'B.E.', 'B.Sc.'],
      fields: ['Computer Science', 'Information Technology', 'Software Engineering'],
      states: ['All India'],
      categories: ['All'],
      minCgpa: 7.0,
      summary: 'Undergraduate students in 2nd year pursuing Computer Science or related technical field.',
    },
    requiredDocuments: ['Resume / CV', 'Academic Transcripts'],
    deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://buildyourfuture.withgoogle.com/programs/step',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: true,
    sourceInfo: { sourceName: 'Google Build Your Future', sourceUrl: 'https://buildyourfuture.withgoogle.com/' },
  },
  {
    title: 'Prime Minister’s Research Fellowship (PMRF)',
    provider: 'Ministry of Education, Govt. of India',
    type: 'Fellowship',
    category: 'Doctoral Research',
    description:
      'Prestigious doctoral fellowship to attract top talent into research in science and technology across IITs, IISERs, NITs, and IISc.',
    amountOrBenefit: '₹70,000 – ₹80,000/month + ₹2,00,000 annual research grant',
    eligibility: {
      educationLevels: ['Postgraduate', 'Doctorate'],
      courses: ['M.Tech', 'M.Sc.', 'B.Tech', 'Ph.D.'],
      fields: ['Engineering', 'Science', 'Technology', 'Research'],
      states: ['All India'],
      categories: ['All'],
      minCgpa: 8.0,
      summary: 'Minimum 8.0 CGPA and admission to Ph.D. in a PMRF-granting institution.',
    },
    requiredDocuments: ['Degree Transcripts', 'Research Proposal', 'Recommendation Letters'],
    deadline: new Date(Date.now() + 75 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://www.pmrf.in/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: true,
    sourceInfo: { sourceName: 'PMRF Official Portal', sourceUrl: 'https://www.pmrf.in/' },
  },
  {
    title: 'NPTEL Online Certification Courses (SWAYAM)',
    provider: 'IITs & IISc via Ministry of Education',
    type: 'Course',
    category: 'MOOC / Skill Development',
    description:
      'Free online engineering, science, and humanities courses taught by IIT and IISc faculty with optional proctored certification exams and fee waivers for SC/ST/PwD/EWS.',
    amountOrBenefit: 'Free Learning + 50% Exam Fee Waiver for Eligible Categories',
    eligibility: {
      educationLevels: ['High School', 'Diploma', 'Undergraduate', 'Postgraduate', 'Doctorate'],
      courses: ['All'],
      fields: ['All'],
      states: ['All India'],
      categories: ['All'],
      summary: 'Open to all students and lifelong learners across India.',
    },
    requiredDocuments: ['Valid Student ID (for fee waiver)'],
    deadline: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://nptel.ac.in/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: false,
    sourceInfo: { sourceName: 'NPTEL SWAYAM', sourceUrl: 'https://nptel.ac.in/' },
  },
  {
    title: 'Gandhi Fellowship Program',
    provider: 'Piramal Foundation',
    type: 'Leadership Program',
    category: 'Public Policy & Education Leadership',
    description:
      'Two-year intensive grassroots leadership fellowship transforming public education systems across districts in India.',
    amountOrBenefit: 'Monthly Grant + Field Accommodation & Mentorship',
    eligibility: {
      educationLevels: ['Undergraduate', 'Postgraduate'],
      courses: ['All'],
      fields: ['All'],
      states: ['All India'],
      categories: ['All'],
      summary: 'Graduates or final-year students committed to social impact and leadership.',
    },
    requiredDocuments: ['Application Essays', 'Academic Records'],
    deadline: new Date(Date.now() + 55 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://gandhifellowship.org/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: false,
    sourceInfo: { sourceName: 'Gandhi Fellowship Official', sourceUrl: 'https://gandhifellowship.org/' },
  },
  {
    title: 'ICPC Asia Regional Programming Contest',
    provider: 'ICPC Foundation',
    type: 'Competition',
    category: 'Competitive Programming',
    description:
      'Premier global algorithmic programming contest for university teams solving complex algorithmic problems under time constraints.',
    amountOrBenefit: 'Global Finals Qualification & Industry Recognition',
    eligibility: {
      educationLevels: ['Undergraduate', 'Postgraduate'],
      courses: ['B.Tech', 'B.E.', 'BCA', 'MCA', 'M.Tech', 'B.Sc.'],
      fields: ['Computer Science', 'Mathematics', 'Engineering'],
      states: ['All India'],
      categories: ['All'],
      summary: 'Teams of 3 enrolled university students.',
    },
    requiredDocuments: ['University Enrollment Verification'],
    deadline: new Date(Date.now() + 42 * 24 * 60 * 60 * 1000),
    officialApplyUrl: 'https://icpc.global/',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    isFeatured: false,
    sourceInfo: { sourceName: 'ICPC Official', sourceUrl: 'https://icpc.global/' },
  },
];

async function seedOpportunities() {
  await connectDB();

  let inserted = 0;
  let skipped = 0;

  for (const opp of OFFICIAL_OPPORTUNITIES) {
    const exists = await Opportunity.findOne({ title: opp.title, provider: opp.provider }).lean();
    if (!exists) {
      await Opportunity.create(opp);
      inserted += 1;
    } else {
      skipped += 1;
    }
  }

  console.log(`[Seed:Opportunities] Inserted: ${inserted}, Skipped existing: ${skipped}`);
  await disconnectDB();
}

seedOpportunities().catch((err) => {
  console.error('[Seed:Opportunities] Failed:', err);
  process.exit(1);
});
