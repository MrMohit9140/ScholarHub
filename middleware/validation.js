const { body } = require('express-validator');

const registerValidation = [
  body('fullName')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
  body('username')
    .trim()
    .toLowerCase()
    .matches(/^[a-z0-9_.-]{3,30}$/)
    .withMessage(
      'Username must be 3-30 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
    ),
  body('email')
    .trim()
    .toLowerCase()
    .isEmail()
    .withMessage('Please provide a valid email address.')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be at least 8 characters long.')
    .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
    .withMessage('Password must include at least one letter and one number.'),
  body('confirmPassword').custom((value, { req }) => {
    if (value !== req.body.password) {
      throw new Error('Passwords do not match.');
    }
    return true;
  }),
];

const loginValidation = [
  body('identifier')
    .trim()
    .notEmpty()
    .withMessage('Email or username is required.'),
  body('password')
    .notEmpty()
    .withMessage('Password is required.'),
];

const profileValidation = [
  body('fullName')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be 2 to 100 characters.'),
  body('percentage')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0, max: 100 })
    .withMessage('Percentage must be between 0 and 100.'),
  body('cgpa')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0, max: 10 })
    .withMessage('CGPA must be between 0 and 10.'),
  body('annualFamilyIncome')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 })
    .withMessage('Annual family income must be 0 or greater.'),
  body('currentAcademicYear')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 10 })
    .withMessage('Current academic year must be between 1 and 10.'),
  body('passingYear')
    .optional({ checkFalsy: true })
    .isInt({ min: 1990, max: 2045 })
    .withMessage('Passing year must be between 1990 and 2045.'),
  body('bio')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Bio cannot exceed 500 characters.'),
];

const opportunityValidation = [
  body('title')
    .trim()
    .isLength({ min: 3, max: 200 })
    .withMessage('Title must be between 3 and 200 characters.'),
  body('provider')
    .trim()
    .isLength({ min: 2, max: 160 })
    .withMessage('Provider must be between 2 and 160 characters.'),
  body('type')
    .isIn([
      'Scholarship',
      'Internship',
      'Course',
      'Hackathon',
      'Competition',
      'Fellowship',
      'Leadership Program',
    ])
    .withMessage('Invalid opportunity type.'),
  body('description')
    .trim()
    .isLength({ min: 10, max: 5000 })
    .withMessage('Description must be at least 10 characters.'),
  body('officialApplyUrl')
    .trim()
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Official apply URL must be a valid http(s) URL.'),
  body('minPercentage')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0, max: 100 })
    .withMessage('Minimum percentage must be 0-100.'),
  body('minCgpa')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0, max: 10 })
    .withMessage('Minimum CGPA must be 0-10.'),
  body('maxFamilyIncome')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 })
    .withMessage('Maximum family income must be 0 or greater.'),
];

const applicationValidation = [
  body('opportunityId').isMongoId().withMessage('Invalid opportunity ID.'),
  body('status')
    .isIn([
      'Interested',
      'Planning to Apply',
      'Applied',
      'Under Review',
      'Selected',
      'Rejected',
    ])
    .withMessage('Invalid application status.'),
  body('notes')
    .optional({ checkFalsy: true })
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Notes cannot exceed 2000 characters.'),
];

const sourceValidation = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 160 })
    .withMessage('Source name must be 2-160 characters.'),
  body('adapterType')
    .isIn(['rss', 'json_api', 'university_portal', 'gov_portal', 'manual_feed'])
    .withMessage('Invalid adapter type.'),
  body('sourceUrl')
    .trim()
    .isURL({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
    .withMessage('Source URL must be a valid http(s) URL.'),
];

module.exports = {
  registerValidation,
  loginValidation,
  profileValidation,
  opportunityValidation,
  applicationValidation,
  sourceValidation,
};
