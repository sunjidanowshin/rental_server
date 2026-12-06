require('dotenv').config({ quiet: true });

const { randomBytes } = require('node:crypto');

const { closeDB, connectDB, getDB } = require('../src/config/db');
const { hashPassword } = require('../src/utils/password');

const generatedPassword = () => randomBytes(12).toString('base64url');

const seedAdmin = async () => {
  await connectDB();

  const db = getDB();
  const users = db.collection('user');
  const accounts = db.collection('account');

  const name = (process.env.ADMIN_NAME || '').trim() || 'Platform Admin';
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase() || 'admin@rentgear.com';
  const configuredPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const password = configuredPassword || generatedPassword();

  const roleBackfill = await users.updateMany(
    { $or: [{ role: { $exists: false } }, { role: null }, { role: '' }] },
    { $set: { role: 'customer' } }
  );

  const now = new Date();

  const existingUser = await users.findOne({ email });
  let userId;

  if (existingUser) {
    userId = existingUser._id;

    await users.updateOne(
      { _id: userId },
      {
        $set: {
          name,
          role: 'admin',
          emailVerified: true,
          updatedAt: now,
        },
      }
    );
  } else {
    const result = await users.insertOne({
      name,
      email,
      emailVerified: true,
      image: null,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });

    userId = result.insertedId;
  }

  const accountId = userId.toString();
  const credentialAccount = await accounts.findOne({
    userId,
    providerId: 'credential',
    accountId,
  });

  let passwordSummary = 'unchanged (existing credential account)';

  if (credentialAccount) {
    if (configuredPassword) {
      await accounts.updateOne(
        { _id: credentialAccount._id },
        { $set: { password: await hashPassword(password), updatedAt: now } }
      );
      passwordSummary = 'updated from ADMIN_PASSWORD';
    }
  } else {
    await accounts.insertOne({
      userId,
      accountId,
      providerId: 'credential',
      password: await hashPassword(password),
      createdAt: now,
      updatedAt: now,
    });

    passwordSummary = configuredPassword ? 'set from ADMIN_PASSWORD' : 'generated';
  }

  console.log(`Admin user ready: ${email}`);
  console.log(`Role: admin`);

  if (passwordSummary === 'generated') {
    console.log(`Generated password: ${password}`);
    console.log('Copy this password now; it is not stored anywhere else.');
  } else {
    console.log(`Password: ${passwordSummary}`);
  }

  if (roleBackfill.modifiedCount > 0) {
    console.log(`Default customer role applied to ${roleBackfill.modifiedCount} existing user(s).`);
  }
};

seedAdmin()
  .catch((error) => {
    console.error('Admin seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
