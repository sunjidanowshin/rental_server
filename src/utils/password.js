const { randomBytes, scrypt } = require('node:crypto');

/**
 * BetterAuth's default password hashing (v1.7.x) is scrypt with these
 * parameters and a "saltHex:hashHex" output. Replicating it lets the seed
 * script create an account that BetterAuth can sign in with.
 */
const SCRYPT_CONFIG = Object.freeze({
  N: 16384,
  r: 16,
  p: 1,
  dkLen: 64,
});

const generateKey = (password, salt) =>
  new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFKC'),
      salt,
      SCRYPT_CONFIG.dkLen,
      {
        N: SCRYPT_CONFIG.N,
        r: SCRYPT_CONFIG.r,
        p: SCRYPT_CONFIG.p,
        maxmem: 128 * SCRYPT_CONFIG.N * SCRYPT_CONFIG.r * 2,
      },
      (error, key) => {
        if (error) {
          reject(error);
        } else {
          resolve(key);
        }
      }
    );
  });

const hashPassword = async (password) => {
  const salt = randomBytes(16).toString('hex');
  const key = await generateKey(password, salt);

  return `${salt}:${key.toString('hex')}`;
};

const verifyPassword = async (hash, password) => {
  const [salt, key] = hash.split(':');

  if (!salt || !key) {
    return false;
  }

  const candidate = await generateKey(password, salt);

  return candidate.toString('hex') === key;
};

module.exports = { hashPassword, verifyPassword };
