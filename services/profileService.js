const StudentProfile = require('../models/StudentProfile');

const TRACKED_FIELDS = [
  { key: 'personal.fullName', label: 'Full Name', getter: (p) => p.personal?.fullName },
  { key: 'personal.dateOfBirth', label: 'Date of Birth', getter: (p) => p.personal?.dateOfBirth },
  { key: 'personal.gender', label: 'Gender', getter: (p) => p.personal?.gender },
  { key: 'personal.state', label: 'State', getter: (p) => p.personal?.state },
  { key: 'personal.city', label: 'City', getter: (p) => p.personal?.city },
  { key: 'personal.category', label: 'Category', getter: (p) => p.personal?.category },
  {
    key: 'academic.educationLevel',
    label: 'Education Level',
    getter: (p) => p.academic?.educationLevel,
  },
  {
    key: 'academic.degreeCourse',
    label: 'Degree / Course',
    getter: (p) => p.academic?.degreeCourse,
  },
  {
    key: 'academic.branchStream',
    label: 'Branch / Stream',
    getter: (p) => p.academic?.branchStream,
  },
  {
    key: 'academic.collegeInstitution',
    label: 'College / Institution',
    getter: (p) => p.academic?.collegeInstitution,
  },
  {
    key: 'academic.passingYear',
    label: 'Passing Year',
    getter: (p) => p.academic?.passingYear,
  },
  {
    key: 'academic.percentage',
    label: 'Percentage or CGPA',
    getter: (p) =>
      p.academic?.percentage !== null && p.academic?.percentage !== undefined
        ? p.academic.percentage
        : p.academic?.cgpa,
  },
  {
    key: 'financial.annualFamilyIncome',
    label: 'Annual Family Income',
    getter: (p) =>
      p.financial?.annualFamilyIncome !== null && p.financial?.annualFamilyIncome !== undefined
        ? p.financial.annualFamilyIncome
        : p.financial?.incomeRange,
  },
  {
    key: 'interests',
    label: 'Interests',
    getter: (p) => (Array.isArray(p.interests) && p.interests.length > 0 ? p.interests : null),
  },
];

function calculateCompletion(profile) {
  if (!profile) {
    return {
      percentage: 0,
      completedCount: 0,
      totalCount: TRACKED_FIELDS.length,
      missingFields: TRACKED_FIELDS.map((f) => f.label),
    };
  }

  let completedCount = 0;
  const missingFields = [];

  for (const field of TRACKED_FIELDS) {
    const val = field.getter(profile);
    const hasValue = val !== null && val !== undefined && val !== '';
    if (hasValue) {
      completedCount += 1;
    } else {
      missingFields.push(field.label);
    }
  }

  const percentage = Math.round((completedCount / TRACKED_FIELDS.length) * 100);
  return {
    percentage,
    completedCount,
    totalCount: TRACKED_FIELDS.length,
    missingFields,
  };
}

async function getOrCreateProfile(userId, defaultFullName = '') {
  let profile = await StudentProfile.findOne({ userId });
  if (!profile) {
    profile = await StudentProfile.create({
      userId,
      personal: { fullName: defaultFullName },
      completionPercentage: defaultFullName ? Math.round((1 / TRACKED_FIELDS.length) * 100) : 0,
    });
  }
  return profile;
}

function sanitizePublicProfile(profile, user) {
  if (!profile || !profile.isPublic || !user || user.status === 'suspended') {
    return null;
  }

  return {
    userId: user._id,
    username: user.username,
    fullName: profile.personal?.fullName || user.fullName,
    bio: profile.bio || '',
    state: profile.personal?.state || '',
    city: profile.personal?.city || '',
    educationLevel: profile.academic?.educationLevel || '',
    degreeCourse: profile.academic?.degreeCourse || '',
    branchStream: profile.academic?.branchStream || '',
    collegeInstitution: profile.academic?.collegeInstitution || '',
    passingYear: profile.academic?.passingYear || null,
    interests: profile.interests || [],
    isOnline: user.privacySettings?.showOnlineStatus ? Boolean(user.isOnline) : false,
    lastActiveAt: user.privacySettings?.showLastActive ? user.lastActiveAt : null,
  };
}

module.exports = {
  calculateCompletion,
  getOrCreateProfile,
  sanitizePublicProfile,
};
