require('dotenv').config({ quiet: true });

const { closeDB, connectDB, getDB } = require('../src/config/db');
const { ensureSeedUser } = require('../src/utils/seedUsers');

const seedAdmin = async () => {
  await connectDB();

  const db = getDB();
  const users = db.collection('user');

  const name = (process.env.ADMIN_NAME || '').trim() || 'Platform Admin';
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase() || 'admin@rentgear.com';

  const roleBackfill = await users.updateMany(
    { $or: [{ role: { $exists: false } }, { role: null }, { role: '' }] },
    { $set: { role: 'customer' } }
  );

  const admin = await ensureSeedUser(db, {
    name,
    email,
    role: 'admin',
    password: process.env.ADMIN_PASSWORD,
  });

  console.log(`Admin user ready: ${admin.email}`);
  console.log('Role: admin');

  if (admin.generatedPassword) {
    console.log(`Generated password: ${admin.generatedPassword}`);
    console.log('Copy this password now; it is not stored anywhere else.');
  } else if (admin.passwordState === 'updated') {
    console.log('Password: updated from ADMIN_PASSWORD');
  } else if (admin.passwordState === 'configured') {
    console.log('Password: set from ADMIN_PASSWORD');
  } else {
    console.log('Password: unchanged (existing credential account)');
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
