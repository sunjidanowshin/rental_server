/**
 * BetterAuth owns login and issues JWTs through its JWT plugin.
 * We verify those tokens with the public keys from BetterAuth's JWKS
 * endpoint, so no shared signing secret is needed in this server.
 */

let josePromise = null;
let remoteJwks = null;

const configError = (message) => {
  const error = new Error(message);
  error.code = 'AUTH_CONFIG_MISSING';
  return error;
};

const getAuthBaseUrl = () => {
  const baseUrl = (process.env.BETTER_AUTH_URL || '').trim().replace(/\/+$/, '');

  if (!baseUrl) {
    throw configError(
      'BETTER_AUTH_URL is not defined. Set it to the client BetterAuth URL, e.g. http://localhost:3000.'
    );
  }

  return baseUrl;
};

const getJwksUrl = () => {
  const override = (process.env.BETTER_AUTH_JWKS_URL || '').trim();

  if (override) {
    return override;
  }

  return `${getAuthBaseUrl()}/api/auth/jwks`;
};

const loadJose = () => {
  if (!josePromise) {
    josePromise = import('jose');
  }

  return josePromise;
};

const getRemoteJwks = async () => {
  if (!remoteJwks) {
    const { createRemoteJWKSet } = await loadJose();
    remoteJwks = createRemoteJWKSet(new URL(getJwksUrl()), {
      cacheMaxAge: 10 * 60 * 1000,
      cooldownDuration: 30 * 1000,
    });
  }

  return remoteJwks;
};

const verifyAuthToken = async (token) => {
  const { jwtVerify } = await loadJose();
  const issuer = getAuthBaseUrl();

  const { payload } = await jwtVerify(token, await getRemoteJwks(), {
    issuer,
    audience: issuer,
    algorithms: ['EdDSA', 'ES256', 'ES512', 'PS256', 'RS256'],
    clockTolerance: 10,
  });

  return payload;
};

module.exports = { verifyAuthToken, getAuthBaseUrl, getJwksUrl };
