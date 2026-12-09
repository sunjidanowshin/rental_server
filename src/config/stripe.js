const Stripe = require('stripe');

const { HttpError } = require('../utils/httpError');

let stripeClient = null;

/**
 * Create the Stripe client lazily so the server can boot without billing
 * configured, and reuse it across requests in the same serverless instance.
 */
const getStripe = () => {
  if (stripeClient) {
    return stripeClient;
  }

  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();

  if (!secretKey) {
    throw new HttpError(
      503,
      'Stripe is not configured. Set STRIPE_SECRET_KEY in the server environment.'
    );
  }

  stripeClient = new Stripe(secretKey);
  return stripeClient;
};

const getStripeCurrency = () =>
  (process.env.STRIPE_CURRENCY || 'usd').trim().toLowerCase() || 'usd';

// Test-only seam so integration tests can exercise checkout without live keys.
const setStripeClient = (client) => {
  stripeClient = client;
};

module.exports = { getStripe, getStripeCurrency, setStripeClient };
