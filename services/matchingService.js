const WEIGHTS = {
  educationLevel: 20,
  courseField: 20,
  state: 15,
  category: 15,
  academicPerformance: 15,
  financialEligibility: 15,
};

function normalizeStr(val) {
  return String(val || '')
    .trim()
    .toLowerCase();
}

function normalizeList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map(normalizeStr).filter(Boolean);
}

function listIncludesAny(list, value) {
  if (!list || list.length === 0) return true;
  if (list.includes('all') || list.includes('all india') || list.includes('any')) {
    return true;
  }
  const target = normalizeStr(value);
  if (!target) return false;
  return list.some((item) => item === target || target.includes(item) || item.includes(target));
}

function evaluateMatch(profile, opportunity) {
  const elig = (opportunity && opportunity.eligibility) || {};
  const matchReasons = [];
  const failedReasons = [];
  const missingInfo = [];

  let totalScore = 0;

  // 1. Education level (20%)
  const reqLevels = normalizeList(elig.educationLevels);
  const studentLevel = profile?.academic?.educationLevel || '';
  if (reqLevels.length === 0 || reqLevels.includes('all')) {
    totalScore += WEIGHTS.educationLevel;
    matchReasons.push('Open to all education levels');
  } else if (!studentLevel) {
    missingInfo.push('Education Level');
  } else if (listIncludesAny(reqLevels, studentLevel)) {
    totalScore += WEIGHTS.educationLevel;
    matchReasons.push(`Education level matches (${studentLevel})`);
  } else {
    failedReasons.push(`Requires education level: ${elig.educationLevels.join(', ')}`);
  }

  // 2. Course / Field (20%)
  const reqCourses = normalizeList([...(elig.courses || []), ...(elig.fields || [])]);
  const studentCourse = [
    profile?.academic?.degreeCourse,
    profile?.academic?.branchStream,
    profile?.academic?.specialization,
  ]
    .filter(Boolean)
    .join(' ');

  if (reqCourses.length === 0 || reqCourses.includes('all')) {
    totalScore += WEIGHTS.courseField;
    matchReasons.push('Open to all courses and streams');
  } else if (!studentCourse) {
    missingInfo.push('Degree / Course or Branch');
  } else if (listIncludesAny(reqCourses, studentCourse)) {
    totalScore += WEIGHTS.courseField;
    matchReasons.push(`Course/stream aligns (${profile.academic.degreeCourse || profile.academic.branchStream})`);
  } else {
    failedReasons.push(`Targeted at: ${[...(elig.courses || []), ...(elig.fields || [])].join(', ')}`);
  }

  // 3. State (15%)
  const reqStates = normalizeList(elig.states);
  const studentState = profile?.personal?.state || '';
  if (reqStates.length === 0 || reqStates.includes('all') || reqStates.includes('all india')) {
    totalScore += WEIGHTS.state;
    matchReasons.push('Available across all states');
  } else if (!studentState) {
    missingInfo.push('State');
  } else if (listIncludesAny(reqStates, studentState)) {
    totalScore += WEIGHTS.state;
    matchReasons.push(`State matches (${studentState})`);
  } else {
    failedReasons.push(`Restricted to state(s): ${elig.states.join(', ')}`);
  }

  // 4. Category (15%)
  const reqCategories = normalizeList(elig.categories);
  const studentCategory = profile?.personal?.category || '';
  if (reqCategories.length === 0 || reqCategories.includes('all')) {
    totalScore += WEIGHTS.category;
    matchReasons.push('Open to all categories');
  } else if (!studentCategory) {
    missingInfo.push('Category');
  } else if (listIncludesAny(reqCategories, studentCategory)) {
    totalScore += WEIGHTS.category;
    matchReasons.push(`Category matches (${studentCategory})`);
  } else {
    failedReasons.push(`Restricted to category: ${elig.categories.join(', ')}`);
  }

  // 5. Academic performance (15%)
  const minPct = elig.minPercentage;
  const minCgpa = elig.minCgpa;
  const studentPct = profile?.academic?.percentage;
  const studentCgpa = profile?.academic?.cgpa;

  if (
    (minPct === null || minPct === undefined) &&
    (minCgpa === null || minCgpa === undefined)
  ) {
    totalScore += WEIGHTS.academicPerformance;
    matchReasons.push('No minimum academic score cutoff');
  } else {
    let hasScoreData = false;
    let passedAcademic = true;

    if (minPct !== null && minPct !== undefined) {
      if (studentPct === null || studentPct === undefined) {
        missingInfo.push('Academic Percentage');
      } else {
        hasScoreData = true;
        if (studentPct >= minPct) {
          matchReasons.push(`Percentage (${studentPct}%) meets minimum ${minPct}%`);
        } else {
          passedAcademic = false;
          failedReasons.push(`Requires at least ${minPct}% (yours: ${studentPct}%)`);
        }
      }
    }

    if (minCgpa !== null && minCgpa !== undefined) {
      if (studentCgpa === null || studentCgpa === undefined) {
        missingInfo.push('CGPA');
      } else {
        hasScoreData = true;
        if (studentCgpa >= minCgpa) {
          matchReasons.push(`CGPA (${studentCgpa}) meets minimum ${minCgpa}`);
        } else {
          passedAcademic = false;
          failedReasons.push(`Requires at least ${minCgpa} CGPA (yours: ${studentCgpa})`);
        }
      }
    }

    if (hasScoreData && passedAcademic) {
      totalScore += WEIGHTS.academicPerformance;
    }
  }

  // 6. Financial eligibility (15%)
  const maxIncome = elig.maxFamilyIncome;
  const studentIncome = profile?.financial?.annualFamilyIncome;

  if (maxIncome === null || maxIncome === undefined) {
    totalScore += WEIGHTS.financialEligibility;
    matchReasons.push('No family income cap');
  } else if (studentIncome === null || studentIncome === undefined) {
    missingInfo.push('Annual Family Income');
  } else if (studentIncome <= maxIncome) {
    totalScore += WEIGHTS.financialEligibility;
    matchReasons.push(`Family income within ₹${maxIncome.toLocaleString('en-IN')} limit`);
  } else {
    failedReasons.push(`Requires annual family income ≤ ₹${maxIncome.toLocaleString('en-IN')}`);
  }

  // Mandatory gender check (not weighted in 100% table, checked separately)
  const reqGenders = normalizeList(elig.genders);
  const studentGender = profile?.personal?.gender || '';
  if (reqGenders.length > 0 && !reqGenders.includes('all')) {
    if (!studentGender) {
      missingInfo.push('Gender');
    } else if (!listIncludesAny(reqGenders, studentGender)) {
      failedReasons.push(`Targeted at gender: ${elig.genders.join(', ')}`);
    } else {
      matchReasons.push(`Gender requirement satisfied (${studentGender})`);
    }
  }

  // Special criteria bonus note (does not break percentage scale)
  if (Array.isArray(elig.specialCriteria) && elig.specialCriteria.length > 0 && profile?.additionalEligibility) {
    const matchedSpecial = elig.specialCriteria.filter(
      (key) => Boolean(profile.additionalEligibility[key])
    );
    if (matchedSpecial.length > 0) {
      matchReasons.push(`Matches special eligibility (${matchedSpecial.join(', ')})`);
    }
  }

  const uniqueMissing = [...new Set(missingInfo)];

  let status = 'Potential Match';
  if (failedReasons.length > 0) {
    status = 'Not Eligible';
  } else if (!profile || uniqueMissing.length >= 2 || (uniqueMissing.length > 0 && totalScore < 65)) {
    status = 'Needs Profile Information';
  } else if (uniqueMissing.length === 0 && totalScore >= 70) {
    status = 'Eligible';
  } else {
    status = 'Potential Match';
  }

  let explanation = '';
  if (status === 'Eligible') {
    explanation = 'Your profile satisfies all verified eligibility criteria for this opportunity.';
  } else if (status === 'Not Eligible') {
    explanation = failedReasons[0];
  } else if (status === 'Needs Profile Information') {
    explanation = `Add ${uniqueMissing.join(', ')} to your profile to verify eligibility.`;
  } else {
    explanation = 'You meet the core verified criteria; review full details before applying.';
  }

  return {
    matchPercentage: Math.min(100, Math.max(0, Math.round(totalScore))),
    status,
    matchReasons,
    failedReasons,
    missingInfo: uniqueMissing,
    explanation,
    weights: WEIGHTS,
  };
}

function getRecommendedOpportunities(profile, opportunities, limit = 6) {
  const statusPriority = {
    Eligible: 4,
    'Potential Match': 3,
    'Needs Profile Information': 2,
    'Not Eligible': 1,
  };

  return opportunities
    .map((opp) => ({
      opportunity: opp,
      match: evaluateMatch(profile, opp),
    }))
    .filter((item) => item.match.status !== 'Not Eligible')
    .sort((a, b) => {
      const pDiff = (statusPriority[b.match.status] || 0) - (statusPriority[a.match.status] || 0);
      if (pDiff !== 0) return pDiff;
      return b.match.matchPercentage - a.match.matchPercentage;
    })
    .slice(0, limit);
}

module.exports = {
  WEIGHTS,
  evaluateMatch,
  getRecommendedOpportunities,
};
