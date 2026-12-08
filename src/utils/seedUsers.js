const { randomBytes } = require('node:crypto');

const { hashPassword } = require('./password');

const generatePassword = () => randomBytes(12).toString('base64url');

/**
 * Create or update a user in the BetterAuth Mongo schema, including a
 * credential account so email/password login works.
 */
const ensureSeedUser = async (db, { name, email, role, password }) => {
  const users = db.collection('user');
  const accounts = db.collection('account');

  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const configuredPassword = (password || '').trim();
  const finalPassword = configuredPassword || generatePassword();
  const now = new Date();

  const existingUser = await users.findOne({ email: normalizedEmail });
  let userId;

  if (existingUser) {
    userId = existingUser._id;

    await users.updateOne(
      { _id: userId },
      {
        $set: {
          name: normalizedName,
          role,
          emailVerified: true,
          updatedAt: now,
        },
      }
    );
  } else {
    const result = await users.insertOne({
      name: normalizedName,
      email: normalizedEmail,
      emailVerified: true,
      image: null,
      role,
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

  let passwordState;

  if (credentialAccount) {
    if (configuredPassword) {
      await accounts.updateOne(
        { _id: credentialAccount._id },
        { $set: { password: await hashPassword(finalPassword), updatedAt: now } }
      );
      passwordState = 'updated';
    } else {
      passwordState = 'unchanged';
    }
  } else {
    await accounts.insertOne({
      userId,
      accountId,
      providerId: 'credential',
      password: await hashPassword(finalPassword),
      createdAt: now,
      updatedAt: now,
    });

    passwordState = configuredPassword ? 'configured' : 'generated';
  }

  return {
    id: accountId,
    name: normalizedName,
    email: normalizedEmail,
    role,
    generatedPassword: passwordState === 'generated' ? finalPassword : null,
    passwordState,
  };
};

module.exports = { ensureSeedUser };
