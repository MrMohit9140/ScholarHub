require('dotenv').config();
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const { getOrCreateProfile } = require('../services/profileService');

async function createAdmin() {
  const fullName = process.env.ADMIN_NAME || 'Mohit Kashyap';
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase().trim();
  const email = (process.env.ADMIN_EMAIL || 'admin@scholarhub.local').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'Admin@ScholarHub2026';

  await connectDB();

  let user = await User.findOne({ $or: [{ email }, { username }] });
  const passwordHash = await User.hashPassword(password);

  if (user) {
    user.role = 'admin';
    user.status = 'active';
    user.passwordHash = passwordHash;
    await user.save();
    console.log(`[Seed:Admin] Updated existing admin account: ${user.username} (${user.email})`);
  } else {
    user = await User.create({
      fullName,
      username,
      email,
      passwordHash,
      role: 'admin',
      status: 'active',
    });
    await getOrCreateProfile(user._id, user.fullName);
    console.log(`[Seed:Admin] Created admin account: ${user.username} (${user.email})`);
  }

  await disconnectDB();
}

createAdmin().catch((err) => {
  console.error('[Seed:Admin] Failed:', err);
  process.exit(1);
});
