require('dotenv').config({ quiet: true });

const http = require('http');
const { randomUUID } = require('crypto');
const { ObjectId } = require('mongodb');

const RUN = `api-test-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const results = [];
const servers = [];

const listen = (server) =>
  new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });

const closeServer = (server) =>
  new Promise((resolve) => {
    if (!server || !server.listening) {
      resolve();
      return;
    }

    server.close(() => resolve());
  });

const expect = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const expectStatus = (response, status, label) => {
  expect(
    response.status === status,
    `${label}: expected ${status}, got ${response.status} ${JSON.stringify(response.body)}`
  );
};

const expectMessage = (response, fragment, label) => {
  const message =
    typeof response.body?.message === 'string' ? response.body.message : '';

  expect(
    message.toLowerCase().includes(fragment.toLowerCase()),
    `${label}: expected message containing "${fragment}", got "${message}"`
  );
};

const main = async () => {
  const { exportJWK, generateKeyPair, SignJWT } = await import('jose');

  const { privateKey: wrongPrivateKey } = await generateKeyPair('RS256', {
    modulusLength: 2048,
  });

  // By default the suite uses tokens issued by the real BetterAuth server
  // (BETTER_AUTH_URL). TEST_AUTH_MODE=fake starts a local JWKS endpoint so the
  // server can be tested without running the client; TEST_AUTH_MODE=real
  // requires BetterAuth to be reachable.
  const requestedMode = (process.env.TEST_AUTH_MODE || 'auto').toLowerCase();
  let authMode = requestedMode === 'fake' ? 'fake' : 'real';
  let authBase = (process.env.BETTER_AUTH_URL || '').trim().replace(/\/+$/, '');
  let fakePrivateKey = null;

  if (authMode === 'real') {
    const reachable = authBase
      ? await fetch(`${authBase}/api/auth/jwks`)
          .then((response) => response.ok)
          .catch(() => false)
      : false;

    if (!reachable) {
      if (requestedMode === 'real') {
        throw new Error(
          `BetterAuth is not reachable at ${authBase || '(BETTER_AUTH_URL is unset)'}`
        );
      }

      authMode = 'fake';
    }
  }

  if (authMode === 'fake') {
    const { publicKey, privateKey } = await generateKeyPair('RS256', {
      modulusLength: 2048,
    });
    const publicJwk = {
      ...(await exportJWK(publicKey)),
      kid: 'test-key',
      alg: 'RS256',
      use: 'sig',
    };

    const jwksServer = http.createServer((req, res) => {
      if (req.url === '/jwks') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ keys: [publicJwk] }));
        return;
      }

      res.statusCode = 404;
      res.end('Not found');
    });
    await listen(jwksServer);
    servers.push(jwksServer);

    authBase = `http://127.0.0.1:${jwksServer.address().port}`;
    fakePrivateKey = privateKey;

    process.env.BETTER_AUTH_URL = authBase;
    process.env.BETTER_AUTH_JWKS_URL = `${authBase}/jwks`;
  }

  process.env.CLIENT_URL = 'https://rental-client-pearl.vercel.app';
  process.env.STRIPE_CURRENCY = 'usd';

  const app = require('../src/app');
  const { closeDB, connectDB, getDB } = require('../src/config/db');
  const { setStripeClient } = require('../src/config/stripe');

  await connectDB();
  const db = getDB();

  const appServer = http.createServer(app);
  await listen(appServer);
  servers.push(appServer);
  const baseUrl = `http://127.0.0.1:${appServer.address().port}`;

  console.log(`Auth mode: ${authMode} (${authBase})`);

  const signToken = (subject, key = fakePrivateKey, kid = 'test-key') => {
    if (!key) {
      throw new Error('Local token signing is only available in fake auth mode');
    }

    return new SignJWT({})
      .setProtectedHeader({ alg: 'RS256', kid })
      .setSubject(subject)
      .setIssuer(authBase)
      .setAudience(authBase)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);
  };

  const request = async (method, path, { token, body, rawBody } = {}) => {
    const headers = {};

    if (token) {
      headers.authorization = `Bearer ${token}`;
    }

    if (body !== undefined || rawBody !== undefined) {
      headers['content-type'] = 'application/json';
    }

    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body:
        rawBody !== undefined
          ? rawBody
          : body !== undefined
            ? JSON.stringify(body)
            : undefined,
    });
    const text = await response.text();
    let parsed = null;

    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    return { status: response.status, body: parsed, text };
  };

  const check = async (method, route, role, name, fn) => {
    try {
      await fn();
      results.push({ method, route, role, name, pass: true });
      console.log(`PASS ${method} ${route} [${role}] ${name}`);
    } catch (error) {
      results.push({ method, route, role, name, pass: false, error: error.message });
      console.log(`FAIL ${method} ${route} [${role}] ${name}: ${error.message}`);
    }
  };

  const sessions = new Map();
  const stripe = { error: null, lastCreate: null };

  setStripeClient({
    checkout: {
      sessions: {
        create: async (params) => {
          stripe.lastCreate = params;

          if (stripe.error) {
            throw stripe.error;
          }

          const id = `cs_test_${randomUUID()}`;
          const lineItem = params.line_items[0];
          const session = {
            id,
            url: `https://checkout.stripe.test/${id}`,
            payment_status: 'paid',
            amount_total: lineItem.price_data.unit_amount,
            currency: lineItem.price_data.currency,
            metadata: params.metadata,
            client_reference_id: params.client_reference_id,
            payment_intent: `pi_test_${randomUUID()}`,
          };

          sessions.set(id, session);

          return { ...session };
        },
        retrieve: async (id) => {
          const session = sessions.get(id);

          if (!session) {
            const error = new Error('No such Stripe checkout session');
            error.statusCode = 404;
            throw error;
          }

          return { ...session };
        },
      },
    },
  });

  const now = new Date();
  const userCollection = db.collection('user');
  const equipmentCollection = db.collection('equipment');
  const bookingCollection = db.collection('bookings');
  const favoriteCollection = db.collection('favorites');
  const paymentCollection = db.collection('payments');

  const insertUser = async (label, role) => {
    const name = `API Test ${label}`;
    const email = `${RUN}-${label}@example.test`;

    if (authMode === 'fake') {
      const _id = new ObjectId();

      await userCollection.insertOne({
        _id,
        name,
        email,
        role,
        emailVerified: true,
        image: null,
        phone: null,
        address: null,
        createdAt: now,
        updatedAt: now,
      });

      return {
        _id,
        id: _id.toString(),
        name,
        email,
        role,
        token: await signToken(_id.toString()),
      };
    }

    // Create the account through the real BetterAuth server, then set the
    // role directly in MongoDB (BetterAuth never accepts a client-chosen role)
    // and request a genuine BetterAuth JWT for the account.
    const signUp = await fetch(`${authBase}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: authBase },
      body: JSON.stringify({ name, email, password: `ApiTest-${randomUUID()}aA1!` }),
    });
    const signUpBody = await signUp.text();

    if (!signUp.ok) {
      throw new Error(`BetterAuth sign-up failed (${signUp.status}): ${signUpBody}`);
    }

    const created = JSON.parse(signUpBody);
    const id = created.user?.id;

    if (!id) {
      throw new Error(`BetterAuth sign-up returned no user id: ${signUpBody}`);
    }

    const _id = new ObjectId(id);
    await userCollection.updateOne({ _id }, { $set: { role, updatedAt: now } });

    const cookies = signUp.headers.getSetCookie
      ? signUp.headers.getSetCookie()
      : [signUp.headers.get('set-cookie')].filter(Boolean);
    const cookieHeader = cookies.map((value) => value.split(';')[0]).join('; ');
    const tokenResponse = await fetch(`${authBase}/api/auth/token`, {
      method: 'GET',
      headers: { cookie: cookieHeader, accept: 'application/json' },
    });
    const tokenBody = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenBody.token) {
      throw new Error(
        `BetterAuth token request failed (${tokenResponse.status}): ${JSON.stringify(tokenBody)}`
      );
    }

    return {
      _id,
      id,
      name,
      email,
      role,
      token: tokenBody.token,
    };
  };

  const equipmentPayload = (suffix) => ({
    name: `${RUN} ${suffix}`,
    description: `Temporary equipment created by the ${RUN} API test suite.`,
    category: 'Construction Equipment',
    location: 'Test City, TX',
    rentalPrice: 100,
    rentalType: 'daily',
    availableQuantity: 2,
    condition: 'Good',
    brand: 'Test Brand',
    model: 'TEST-1',
    image: 'https://example.com/test-equipment.jpg',
    terms: 'Temporary rental terms for API integration testing.',
  });

  const insertEquipment = async (owner, overrides = {}) => {
    const document = {
      ...equipmentPayload(overrides.suffix || 'Equipment'),
      ...overrides,
      status: overrides.status || 'approved',
      ownerId: owner.id,
      ownerName: owner.name,
      ownerEmail: owner.email,
      createdAt: now,
      updatedAt: now,
    };

    delete document.suffix;

    const result = await equipmentCollection.insertOne(document);

    return {
      ...document,
      _id: result.insertedId,
      id: result.insertedId.toString(),
    };
  };

  const bookingBody = (equipmentId, start, end, quantity = 1) => ({
    equipmentId,
    rentalStartDate: start,
    rentalEndDate: end,
    requiredQuantity: quantity,
    contactNumber: '+1 555 010 2000',
    deliveryAddress: '100 Test Street, Test City',
    additionalNotes: 'API integration test booking',
  });

  const checkout = (customer, equipmentId, start, end, quantity = 1) =>
    request('POST', '/bookings/checkout', {
      token: customer.token,
      body: bookingBody(equipmentId, start, end, quantity),
    });

  const confirm = (customer, sessionId) =>
    request(
      'GET',
      `/bookings/confirm?session_id=${encodeURIComponent(sessionId)}`,
      { token: customer.token }
    );

  const admin = await insertUser('admin', 'admin');
  const owner1 = await insertUser('owner1', 'owner');
  const owner2 = await insertUser('owner2', 'owner');
  const customer1 = await insertUser('customer1', 'customer');
  const customer2 = await insertUser('customer2', 'customer');
  const roleTarget = await insertUser('roletarget', 'customer');

  const testUsers = [admin, owner1, owner2, customer1, customer2, roleTarget];
  const testUserIds = testUsers.map((user) => user._id);
  const testUserIdStrings = testUsers.map((user) => user.id);

  const wrongToken = await signToken(customer1.id, wrongPrivateKey, 'wrong-key');
  const malformedToken = 'this-is-not-a-valid-jwt';

  const eqAvailable = await insertEquipment(owner1, {
    suffix: 'Available Excavator',
    availableQuantity: 2,
    rentalPrice: 100,
  });
  const eqOwner2 = await insertEquipment(owner2, {
    suffix: 'Owner Two Camera',
    availableQuantity: 1,
    rentalPrice: 75,
    category: 'Photography Equipment',
  });
  const eqAdminEdit = await insertEquipment(owner1, {
    suffix: 'Admin Edit Item',
    status: 'pending',
  });
  const eqAdminDelete = await insertEquipment(owner1, {
    suffix: 'Admin Delete Item',
    status: 'pending',
  });
  const eqApproveReject = await insertEquipment(owner2, {
    suffix: 'Approval Item',
    status: 'pending',
  });

  const testEquipmentIds = [
    eqAvailable.id,
    eqOwner2.id,
    eqAdminEdit.id,
    eqAdminDelete.id,
    eqApproveReject.id,
  ];

  try {
    await check('GET', '/', 'public', 'health check', async () => {
      const response = await request('GET', '/');
      expectStatus(response, 200, 'health');
      expect(response.text === 'Server running', 'health body mismatch');
    });

    await check('GET', '/unknown-route', 'public', 'unknown route returns 404', async () => {
      const response = await request('GET', '/unknown-route');
      expectStatus(response, 404, 'unknown route');
      expectMessage(response, 'Route not found', 'unknown route');
    });

    await check('POST', '/bookings/checkout', 'customer', 'malformed JSON returns 400', async () => {
      const response = await request('POST', '/bookings/checkout', {
        token: customer1.token,
        rawBody: '{"equipmentId":',
      });
      expectStatus(response, 400, 'malformed JSON');
      expectMessage(response, 'Invalid JSON body', 'malformed JSON');
    });

    await check('GET', '/equipment', 'public', 'list approved equipment', async () => {
      const response = await request('GET', '/equipment');
      expectStatus(response, 200, 'equipment list');
      expect(
        Array.isArray(response.body) &&
          response.body.some((item) => item.id === eqAvailable.id),
        'created approved equipment missing from list'
      );
    });

    await check('GET', '/equipment/featured', 'public', 'featured equipment', async () => {
      const response = await request('GET', '/equipment/featured');
      expectStatus(response, 200, 'featured');
      expect(Array.isArray(response.body), 'featured response is not an array');
    });

    await check('GET', '/equipment/:id', 'public', 'equipment details', async () => {
      const response = await request('GET', `/equipment/${eqAvailable.id}`);
      expectStatus(response, 200, 'equipment details');
      expect(response.body.id === eqAvailable.id, 'wrong equipment returned');
    });

    await check('GET', '/equipment/:id/availability', 'public', 'empty booked ranges', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAvailable.id}/availability`
      );
      expectStatus(response, 200, 'availability');
      expect(response.body.totalQuantity === 2, 'wrong totalQuantity');
      expect(
        Array.isArray(response.body.bookedRanges) &&
          response.body.bookedRanges.length === 0,
        'new equipment should have no booked ranges'
      );
    });

    await check('GET', '/equipment/:id', 'public', 'invalid id returns 400', async () => {
      const response = await request('GET', '/equipment/not-an-object-id');
      expectStatus(response, 400, 'invalid id');
      expectMessage(response, 'Invalid equipment id', 'invalid id');
    });

    await check('GET', '/equipment/:id', 'public', 'unknown id returns 404', async () => {
      const response = await request(
        'GET',
        `/equipment/${new ObjectId().toString()}`
      );
      expectStatus(response, 404, 'unknown id');
    });

    const filterResponse = () => request('GET', `/equipment?search=${encodeURIComponent(RUN)}`);

    await check('GET', '/equipment', 'public', 'search by name returns approved matches only', async () => {
      const response = await filterResponse();
      expectStatus(response, 200, 'search');
      expect(
        response.body.some((item) => item.id === eqAvailable.id),
        'search did not return approved test equipment'
      );
      expect(
        !response.body.some((item) => item.id === eqAdminEdit.id),
        'search leaked pending equipment'
      );
    });

    await check('GET', '/equipment', 'public', 'filter by category', async () => {
      const response = await request(
        'GET',
        `/equipment?search=${encodeURIComponent(RUN)}&category=Photography%20Equipment`
      );
      expectStatus(response, 200, 'category filter');
      expect(
        response.body.length === 1 && response.body[0].id === eqOwner2.id,
        'category filter returned the wrong items'
      );
    });

    await check('GET', '/equipment', 'public', 'filter by rental type and price range', async () => {
      const response = await request(
        'GET',
        `/equipment?search=${encodeURIComponent(RUN)}&rentalType=daily&minPrice=80&maxPrice=120`
      );
      expectStatus(response, 200, 'price filter');
      expect(
        response.body.every(
          (item) =>
            item.rentalType === 'daily' &&
            item.rentalPrice >= 80 &&
            item.rentalPrice <= 120
        ),
        'price/type filter returned out-of-range items'
      );
      expect(
        response.body.some((item) => item.id === eqAvailable.id),
        'price/type filter missed the expected item'
      );
    });

    await check('GET', '/equipment', 'public', 'sort by price ascending', async () => {
      const response = await request(
        'GET',
        `/equipment?search=${encodeURIComponent(RUN)}&sort=price_asc`
      );
      expectStatus(response, 200, 'sort');
      const prices = response.body.map((item) => item.rentalPrice);
      expect(
        prices.every((price, index) => index === 0 || prices[index - 1] <= price),
        'sort=price_asc is not ordered'
      );
    });

    await check('GET', '/equipment', 'public', 'invalid sort returns 400', async () => {
      const response = await request('GET', '/equipment?sort=cheapest');
      expectStatus(response, 400, 'invalid sort');
      expectMessage(response, 'Sort must be one of', 'invalid sort');
    });

    await check('GET', '/equipment/:id/availability', 'anonymous', 'pending equipment is hidden', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAdminEdit.id}/availability`
      );
      expectStatus(response, 404, 'pending availability anonymous');
    });

    await check('GET', '/equipment/:id/availability', 'owner', 'owner can read pending availability', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAdminEdit.id}/availability`,
        { token: owner1.token }
      );
      expectStatus(response, 200, 'pending availability owner');
      expect(response.body.totalQuantity === 2, 'wrong pending totalQuantity');
    });

    await check('GET', '/equipment/:id/availability', 'admin', 'admin can read pending availability', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAdminEdit.id}/availability`,
        { token: admin.token }
      );
      expectStatus(response, 200, 'pending availability admin');
    });

    await check('GET', '/equipment/:id/availability', 'owner', 'other owner gets 404 for pending item', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAdminEdit.id}/availability`,
        { token: owner2.token }
      );
      expectStatus(response, 404, 'pending availability other owner');
    });

    await check('GET', '/users/me', 'admin', 'current admin profile', async () => {
      const response = await request('GET', '/users/me', { token: admin.token });
      expectStatus(response, 200, 'admin profile');
      expect(response.body.role === 'admin', 'admin role missing');
    });

    await check('GET', '/users/me', 'owner', 'current owner profile', async () => {
      const response = await request('GET', '/users/me', { token: owner1.token });
      expectStatus(response, 200, 'owner profile');
      expect(response.body.role === 'owner', 'owner role missing');
    });

    await check('GET', '/users/me', 'customer', 'current customer profile', async () => {
      const response = await request('GET', '/users/me', {
        token: customer1.token,
      });
      expectStatus(response, 200, 'customer profile');
      expect(response.body.role === 'customer', 'customer role missing');
    });

    await check('GET', '/users/me', 'anonymous', 'missing token returns 401', async () => {
      const response = await request('GET', '/users/me');
      expectStatus(response, 401, 'missing token');
    });

    await check('GET', '/users/me', 'customer', 'wrong token returns 401', async () => {
      const response = await request('GET', '/users/me', {
        token: wrongToken,
      });
      expectStatus(response, 401, 'wrong token');
    });

    await check('PATCH', '/users/me', 'customer', 'update profile phone and address', async () => {
      const response = await request('PATCH', '/users/me', {
        token: customer1.token,
        body: {
          phone: '+1 555 010 9999',
          address: '200 Updated Street, Test City',
        },
      });
      expectStatus(response, 200, 'profile update');
      expect(response.body.phone === '+1 555 010 9999', 'phone not saved');
      expect(
        response.body.address === '200 Updated Street, Test City',
        'address not saved'
      );
    });

    await check('GET', '/users', 'admin', 'list all users', async () => {
      const response = await request('GET', '/users', { token: admin.token });
      expectStatus(response, 200, 'users list');
      expect(
        Array.isArray(response.body) &&
          testUsers.every((user) =>
            response.body.some((row) => row.id === user.id)
          ),
        'test users missing from admin list'
      );
    });

    await check('GET', '/users', 'owner', 'owner gets 403', async () => {
      const response = await request('GET', '/users', { token: owner1.token });
      expectStatus(response, 403, 'owner users');
    });

    await check('GET', '/users', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/users', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer users');
    });

    await check('PATCH', '/users/:id/role', 'admin', 'change customer to owner instantly', async () => {
      const change = await request('PATCH', `/users/${roleTarget.id}/role`, {
        token: admin.token,
        body: { role: 'owner' },
      });
      expectStatus(change, 200, 'role change');
      expect(change.body.role === 'owner', 'changed role not returned');

      const ownerRoute = await request('GET', '/equipment/my', {
        token: roleTarget.token,
      });
      expectStatus(ownerRoute, 200, 'role change effective immediately');

      const revert = await request('PATCH', `/users/${roleTarget.id}/role`, {
        token: admin.token,
        body: { role: 'customer' },
      });
      expectStatus(revert, 200, 'role revert');
      expect(revert.body.role === 'customer', 'reverted role not returned');
    });

    await check('PATCH', '/users/:id/role', 'admin', 'reject invalid role', async () => {
      const response = await request('PATCH', `/users/${roleTarget.id}/role`, {
        token: admin.token,
        body: { role: 'superadmin' },
      });
      expectStatus(response, 400, 'invalid role');
      expectMessage(response, 'Role must be one of', 'invalid role');
    });

    await check('PATCH', '/users/:id/role', 'admin', 'reject self demotion', async () => {
      const response = await request('PATCH', `/users/${admin.id}/role`, {
        token: admin.token,
        body: { role: 'customer' },
      });
      expectStatus(response, 400, 'self demotion');
      expectMessage(response, 'cannot remove your own admin role', 'self demotion');
    });

    await check('PATCH', '/users/:id/role', 'owner', 'owner gets 403', async () => {
      const response = await request('PATCH', `/users/${roleTarget.id}/role`, {
        token: owner1.token,
        body: { role: 'owner' },
      });
      expectStatus(response, 403, 'owner role change');
    });

    await check('PATCH', '/users/:id/role', 'customer', 'customer gets 403', async () => {
      const response = await request('PATCH', `/users/${roleTarget.id}/role`, {
        token: customer1.token,
        body: { role: 'owner' },
      });
      expectStatus(response, 403, 'customer role change');
    });

    await check('GET', '/equipment/all', 'admin', 'list all equipment', async () => {
      const response = await request('GET', '/equipment/all', {
        token: admin.token,
      });
      expectStatus(response, 200, 'all equipment');
      expect(
        Array.isArray(response.body) &&
          response.body.some((item) => item.id === eqAdminEdit.id),
        'pending equipment missing from admin list'
      );
    });

    await check('GET', '/equipment/all', 'admin', 'filter by status', async () => {
      const response = await request('GET', '/equipment/all?status=pending', {
        token: admin.token,
      });
      expectStatus(response, 200, 'status filter');
      expect(
        response.body.every((item) => item.status === 'pending'),
        'status filter returned non-pending items'
      );
    });

    await check('GET', '/equipment/all', 'owner', 'owner gets 403', async () => {
      const response = await request('GET', '/equipment/all', {
        token: owner1.token,
      });
      expectStatus(response, 403, 'owner all equipment');
    });

    await check('GET', '/equipment/all', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/equipment/all', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer all equipment');
    });

    await check('POST', '/equipment', 'owner', 'add equipment as pending', async () => {
      const response = await request('POST', '/equipment', {
        token: owner1.token,
        body: equipmentPayload('Owner Added Item'),
      });
      expectStatus(response, 201, 'add equipment');
      expect(response.body.status === 'pending', 'new equipment is not pending');
      expect(response.body.owner.id === owner1.id, 'wrong equipment owner');
      testEquipmentIds.push(response.body.id);
    });

    const createdEquipmentId = testEquipmentIds[testEquipmentIds.length - 1];

    await check('PATCH', '/equipment/:id', 'owner', 'update own equipment', async () => {
      const response = await request('PATCH', `/equipment/${createdEquipmentId}`, {
        token: owner1.token,
        body: { name: `${RUN} Owner Added Item Updated`, location: 'New Test City' },
      });
      expectStatus(response, 200, 'update equipment');
      expect(response.body.name.endsWith('Updated'), 'equipment name not updated');
    });

    await check('PATCH', '/equipment/:id', 'owner', 'other owner gets 403', async () => {
      const response = await request('PATCH', `/equipment/${createdEquipmentId}`, {
        token: owner2.token,
        body: { name: 'Should Not Change' },
      });
      expectStatus(response, 403, 'other owner update');
    });

    await check('GET', '/equipment/my', 'owner', 'list only own equipment', async () => {
      const response = await request('GET', '/equipment/my', {
        token: owner1.token,
      });
      expectStatus(response, 200, 'owner equipment');
      expect(
        response.body.every((item) => item.owner.id === owner1.id),
        'owner list contains another owner equipment'
      );
      expect(
        response.body.some((item) => item.id === createdEquipmentId),
        'new equipment missing from owner list'
      );
    });

    await check('GET', '/equipment/my', 'owner', 'exclude other owner equipment', async () => {
      const response = await request('GET', '/equipment/my', {
        token: owner2.token,
      });
      expectStatus(response, 200, 'owner two equipment');
      expect(
        !response.body.some((item) => item.id === createdEquipmentId),
        'other owner equipment leaked into list'
      );
    });

    await check('GET', '/equipment/my', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/equipment/my', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer owner equipment');
    });

    await check('DELETE', '/equipment/:id', 'owner', 'other owner cannot delete', async () => {
      const response = await request('DELETE', `/equipment/${createdEquipmentId}`, {
        token: owner2.token,
      });
      expectStatus(response, 403, 'other owner delete');
    });

    await check('DELETE', '/equipment/:id', 'owner', 'delete own equipment', async () => {
      const response = await request('DELETE', `/equipment/${createdEquipmentId}`, {
        token: owner1.token,
      });
      expectStatus(response, 200, 'delete equipment');
    });

    await check('POST', '/equipment', 'customer', 'customer gets 403', async () => {
      const response = await request('POST', '/equipment', {
        token: customer1.token,
        body: equipmentPayload('Customer Item'),
      });
      expectStatus(response, 403, 'customer add equipment');
    });

    await check('POST', '/equipment', 'admin', 'admin gets 403', async () => {
      const response = await request('POST', '/equipment', {
        token: admin.token,
        body: equipmentPayload('Admin Item'),
      });
      expectStatus(response, 403, 'admin add equipment');
    });

    await check('PATCH', '/equipment/:id/status', 'admin', 'approve equipment', async () => {
      const response = await request(
        'PATCH',
        `/equipment/${eqApproveReject.id}/status`,
        { token: admin.token, body: { status: 'approved' } }
      );
      expectStatus(response, 200, 'approve equipment');
      expect(response.body.status === 'approved', 'equipment not approved');
    });

    await check('PATCH', '/equipment/:id/status', 'admin', 'reject equipment', async () => {
      const response = await request(
        'PATCH',
        `/equipment/${eqApproveReject.id}/status`,
        { token: admin.token, body: { status: 'rejected' } }
      );
      expectStatus(response, 200, 'reject equipment');
      expect(response.body.status === 'rejected', 'equipment not rejected');
    });

    await check('PATCH', '/equipment/:id/status', 'owner', 'owner gets 403', async () => {
      const response = await request(
        'PATCH',
        `/equipment/${eqApproveReject.id}/status`,
        { token: owner1.token, body: { status: 'approved' } }
      );
      expectStatus(response, 403, 'owner status change');
    });

    await check('PATCH', '/equipment/:id/status', 'customer', 'customer gets 403', async () => {
      const response = await request(
        'PATCH',
        `/equipment/${eqApproveReject.id}/status`,
        { token: customer1.token, body: { status: 'approved' } }
      );
      expectStatus(response, 403, 'customer status change');
    });

    await check('PATCH', '/equipment/:id', 'admin', 'admin updates any equipment', async () => {
      const response = await request('PATCH', `/equipment/${eqAdminEdit.id}`, {
        token: admin.token,
        body: { condition: 'Excellent' },
      });
      expectStatus(response, 200, 'admin update equipment');
      expect(response.body.condition === 'Excellent', 'condition not updated');
    });

    await check('DELETE', '/equipment/:id', 'admin', 'admin deletes any equipment', async () => {
      const response = await request('DELETE', `/equipment/${eqAdminDelete.id}`, {
        token: admin.token,
      });
      expectStatus(response, 200, 'admin delete equipment');
    });

    await check('POST', '/favorites', 'customer', 'add favorite', async () => {
      const response = await request('POST', '/favorites', {
        token: customer1.token,
        body: { equipmentId: eqAvailable.id },
      });
      expectStatus(response, 201, 'add favorite');
      expect(response.body.equipment.id === eqAvailable.id, 'wrong favorite equipment');
    });

    await check('POST', '/favorites', 'customer', 'duplicate favorite is idempotent', async () => {
      const response = await request('POST', '/favorites', {
        token: customer1.token,
        body: { equipmentId: eqAvailable.id },
      });
      expectStatus(response, 200, 'duplicate favorite');
      expectMessage(response, 'already in favorites', 'duplicate favorite');
    });

    await check('GET', '/favorites', 'customer', 'list own favorites', async () => {
      const response = await request('GET', '/favorites', {
        token: customer1.token,
      });
      expectStatus(response, 200, 'favorites list');
      expect(
        response.body.some((item) => item.id === eqAvailable.id),
        'favorite missing from list'
      );
    });

    await check('DELETE', '/favorites/:equipmentId', 'customer', 'remove favorite', async () => {
      const response = await request('DELETE', `/favorites/${eqAvailable.id}`, {
        token: customer1.token,
      });
      expectStatus(response, 200, 'remove favorite');
    });

    await check('DELETE', '/favorites/:equipmentId', 'customer', 'missing favorite returns 404', async () => {
      const response = await request('DELETE', `/favorites/${eqAvailable.id}`, {
        token: customer1.token,
      });
      expectStatus(response, 404, 'missing favorite');
    });

    await check('GET', '/favorites', 'owner', 'owner gets 403', async () => {
      const response = await request('GET', '/favorites', { token: owner1.token });
      expectStatus(response, 403, 'owner favorites');
    });

    await check('GET', '/favorites', 'admin', 'admin gets 403', async () => {
      const response = await request('GET', '/favorites', { token: admin.token });
      expectStatus(response, 403, 'admin favorites');
    });

    await check('POST', '/bookings', 'customer', 'create pending booking', async () => {
      const response = await request('POST', '/bookings', {
        token: customer1.token,
        body: bookingBody(eqAvailable.id, '2030-01-01', '2030-01-03', 1),
      });
      expectStatus(response, 201, 'create booking');
      expect(response.body.paymentStatus === 'pending', 'booking is not pending');
      expect(response.body.bookingStatus === 'pending', 'booking status is not pending');
    });

    await check('POST', '/bookings', 'customer', 'create booking on second owner equipment', async () => {
      const response = await request('POST', '/bookings', {
        token: customer1.token,
        body: bookingBody(eqOwner2.id, '2030-01-05', '2030-01-06', 1),
      });
      expectStatus(response, 201, 'second owner booking');
      expect(response.body.ownerId === owner2.id, 'wrong booking owner');
    });

    await check('GET', '/bookings/my', 'customer', 'list own bookings', async () => {
      const response = await request('GET', '/bookings/my', {
        token: customer1.token,
      });
      expectStatus(response, 200, 'my bookings');
      expect(
        response.body.every((row) => row.customerId === customer1.id),
        'my bookings contains another customer'
      );
    });

    await check('GET', '/bookings/my', 'customer', 'exclude other customer bookings', async () => {
      const response = await request('GET', '/bookings/my', {
        token: customer2.token,
      });
      expectStatus(response, 200, 'customer two bookings');
      expect(
        !response.body.some((row) => row.customerId === customer1.id),
        'other customer bookings leaked'
      );
    });

    await check('GET', '/bookings/owner', 'owner', 'only own equipment bookings', async () => {
      const response = await request('GET', '/bookings/owner', {
        token: owner1.token,
      });
      expectStatus(response, 200, 'owner bookings');
      expect(
        response.body.every((row) => row.ownerId === owner1.id),
        'owner bookings contains another owner equipment'
      );
      expect(
        !response.body.some((row) => row.ownerId === owner2.id),
        'second owner booking leaked into first owner list'
      );
    });

    await check('GET', '/bookings/owner', 'owner', 'second owner sees own booking', async () => {
      const response = await request('GET', '/bookings/owner', {
        token: owner2.token,
      });
      expectStatus(response, 200, 'owner two bookings');
      expect(
        response.body.some((row) => row.ownerId === owner2.id),
        'owner two booking missing'
      );
    });

    await check('GET', '/bookings', 'admin', 'list all bookings', async () => {
      const response = await request('GET', '/bookings', { token: admin.token });
      expectStatus(response, 200, 'all bookings');
      expect(
        response.body.some((row) => row.ownerId === owner1.id) &&
          response.body.some((row) => row.ownerId === owner2.id),
        'admin bookings missing test owners'
      );
    });

    await check('GET', '/bookings/owner', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/bookings/owner', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer owner bookings');
    });

    await check('GET', '/bookings/owner', 'admin', 'admin gets 403', async () => {
      const response = await request('GET', '/bookings/owner', {
        token: admin.token,
      });
      expectStatus(response, 403, 'admin owner bookings');
    });

    await check('GET', '/bookings', 'owner', 'owner gets 403', async () => {
      const response = await request('GET', '/bookings', { token: owner1.token });
      expectStatus(response, 403, 'owner all bookings');
    });

    await check('GET', '/bookings', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/bookings', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer all bookings');
    });

    await check('POST', '/bookings', 'owner', 'owner gets 403', async () => {
      const response = await request('POST', '/bookings', {
        token: owner1.token,
        body: bookingBody(eqAvailable.id, '2030-01-20', '2030-01-21', 1),
      });
      expectStatus(response, 403, 'owner create booking');
    });

    await check('POST', '/bookings', 'admin', 'admin gets 403', async () => {
      const response = await request('POST', '/bookings', {
        token: admin.token,
        body: bookingBody(eqAvailable.id, '2030-01-20', '2030-01-21', 1),
      });
      expectStatus(response, 403, 'admin create booking');
    });

    await check('POST', '/bookings/checkout', 'customer', 'missing phone returns 400', async () => {
      const body = bookingBody(eqAvailable.id, '2030-04-01', '2030-04-02', 1);
      delete body.contactNumber;
      const response = await request('POST', '/bookings/checkout', {
        token: customer1.token,
        body,
      });
      expectStatus(response, 400, 'missing phone');
      expectMessage(response, 'Contact number is required', 'missing phone');
    });

    await check('POST', '/bookings/checkout', 'customer', 'missing address returns 400', async () => {
      const body = bookingBody(eqAvailable.id, '2030-04-01', '2030-04-02', 1);
      delete body.deliveryAddress;
      const response = await request('POST', '/bookings/checkout', {
        token: customer1.token,
        body,
      });
      expectStatus(response, 400, 'missing address');
      expectMessage(response, 'Delivery address is required', 'missing address');
    });

    await check('POST', '/bookings/checkout', 'customer', 'end before start returns 400', async () => {
      const response = await checkout(
        customer1,
        eqAvailable.id,
        '2030-04-05',
        '2030-04-01',
        1
      );
      expectStatus(response, 400, 'end before start');
      expectMessage(response, 'end date must be on or after', 'end before start');
    });

    await check('POST', '/bookings/checkout', 'customer', 'invalid date returns 400', async () => {
      const response = await checkout(
        customer1,
        eqAvailable.id,
        'not-a-date',
        '2030-04-05',
        1
      );
      expectStatus(response, 400, 'invalid date');
      expectMessage(response, 'must be a valid date', 'invalid date');
    });

    await check('POST', '/bookings/checkout', 'customer', 'quantity too high returns 400', async () => {
      const response = await checkout(
        customer1,
        eqAvailable.id,
        '2030-04-10',
        '2030-04-11',
        3
      );
      expectStatus(response, 400, 'quantity too high');
      expectMessage(response, 'exceeds the available quantity', 'quantity too high');
    });

    await check('POST', '/bookings/checkout', 'customer', 'zero quantity returns 400', async () => {
      const response = await checkout(
        customer1,
        eqAvailable.id,
        '2030-04-10',
        '2030-04-11',
        0
      );
      expectStatus(response, 400, 'zero quantity');
      expectMessage(response, 'greater than 0', 'zero quantity');
    });

    await check('POST', '/bookings/checkout', 'customer', 'invalid equipment id returns 400', async () => {
      const body = bookingBody('not-an-id', '2030-04-10', '2030-04-11', 1);
      const response = await request('POST', '/bookings/checkout', {
        token: customer1.token,
        body,
      });
      expectStatus(response, 400, 'invalid equipment id');
      expectMessage(response, 'Invalid equipment id', 'invalid equipment id');
    });

    await check('POST', '/bookings/checkout', 'customer', 'unknown equipment returns 404', async () => {
      const response = await checkout(
        customer1,
        new ObjectId().toString(),
        '2030-04-10',
        '2030-04-11',
        1
      );
      expectStatus(response, 404, 'unknown equipment');
      expectMessage(response, 'Equipment not found', 'unknown equipment');
    });

    await check('POST', '/bookings', 'customer', 'missing phone returns 400', async () => {
      const body = bookingBody(eqAvailable.id, '2030-04-01', '2030-04-02', 1);
      delete body.contactNumber;
      const response = await request('POST', '/bookings', {
        token: customer1.token,
        body,
      });
      expectStatus(response, 400, 'booking missing phone');
      expectMessage(response, 'Contact number is required', 'booking missing phone');
    });

    await check('POST', '/bookings/checkout', 'owner', 'owner gets 403', async () => {
      const response = await checkout(
        owner1,
        eqAvailable.id,
        '2030-04-12',
        '2030-04-13',
        1
      );
      expectStatus(response, 403, 'owner checkout');
    });

    await check('POST', '/bookings/checkout', 'customer', 'Stripe error returns real message', async () => {
      stripe.error = Object.assign(
        new Error('The payment_method_types parameter is invalid'),
        { statusCode: 400, type: 'StripeInvalidRequestError' }
      );

      try {
        const response = await checkout(
          customer1,
          eqAvailable.id,
          '2030-04-15',
          '2030-04-16',
          1
        );
        expectStatus(response, 400, 'Stripe error');
        expectMessage(response, 'payment_method_types', 'Stripe error');
        const leftover = await bookingCollection.countDocuments({
          customerId: customer1.id,
          rentalStartDate: new Date('2030-04-15'),
        });
        expect(leftover === 0, 'failed checkout left a pending booking behind');
      } finally {
        stripe.error = null;
      }
    });

    let confirmedSessionId = null;
    let confirmedBookingId = null;

    await check('POST', '/bookings/checkout', 'customer', 'create Stripe checkout session', async () => {
      const response = await checkout(
        customer1,
        eqAvailable.id,
        '2030-02-01',
        '2030-02-03',
        1
      );
      expectStatus(response, 201, 'checkout');
      expect(
        typeof response.body.url === 'string' &&
          response.body.url.startsWith('https://checkout.stripe.test/'),
        'checkout url missing'
      );
      expect(
        stripe.lastCreate.success_url.startsWith(
          'https://rental-client-pearl.vercel.app/payment/success?session_id='
        ),
        'success_url does not use CLIENT_URL'
      );
      expect(
        stripe.lastCreate.cancel_url.startsWith(
          'https://rental-client-pearl.vercel.app/payment/cancel?booking_id='
        ),
        'cancel_url does not use CLIENT_URL'
      );
      expect(
        stripe.lastCreate.line_items[0].price_data.currency === 'usd',
        'checkout currency is not usd'
      );
      expect(
        Number.isInteger(stripe.lastCreate.line_items[0].price_data.unit_amount),
        'unit_amount is not an integer'
      );
      expect(
        stripe.lastCreate.line_items[0].price_data.unit_amount > 0,
        'unit_amount is not positive'
      );
      confirmedSessionId = response.body.sessionId;
      confirmedBookingId = response.body.booking.id;
    });

    await check('GET', '/bookings/confirm', 'customer', 'confirm paid Stripe session', async () => {
      const response = await confirm(customer1, confirmedSessionId);
      expectStatus(response, 200, 'confirm');
      expect(response.body.paymentStatus === 'paid', 'booking was not marked paid');
      expect(
        response.body.bookingStatus === 'confirmed',
        'booking was not marked confirmed'
      );
    });

    await check('GET', '/bookings/confirm', 'customer', 'confirm is idempotent', async () => {
      const response = await confirm(customer1, confirmedSessionId);
      expectStatus(response, 200, 'repeat confirm');
      const paymentCount = await paymentCollection.countDocuments({
        stripeSessionId: confirmedSessionId,
      });
      expect(paymentCount === 1, 'repeat confirm created a duplicate payment');
    });

    await check('GET', '/bookings/confirm', 'customer', 'other customer gets 403', async () => {
      const response = await confirm(customer2, confirmedSessionId);
      expectStatus(response, 403, 'other customer confirm');
    });

    await check('GET', '/bookings/confirm', 'customer', 'missing session id returns 400', async () => {
      const response = await request('GET', '/bookings/confirm', {
        token: customer1.token,
      });
      expectStatus(response, 400, 'missing session');
      expectMessage(response, 'session_id is required', 'missing session');
    });

    await check('GET', '/equipment/:id/availability', 'public', 'show confirmed booked range', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAvailable.id}/availability`
      );
      expectStatus(response, 200, 'availability after confirm');
      expect(response.body.totalQuantity === 2, 'wrong totalQuantity');
      expect(
        response.body.bookedRanges.some(
          (range) =>
            range.quantity === 1 &&
            new Date(range.rentalStartDate).toISOString() ===
              new Date('2030-02-01').toISOString() &&
            new Date(range.rentalEndDate).toISOString() ===
              new Date('2030-02-03').toISOString()
        ),
        'confirmed booking missing from availability ranges'
      );
    });

    await check('POST', '/bookings/checkout', 'customer', 'separate date ranges do not add together', async () => {
      const first = await checkout(
        customer1,
        eqAvailable.id,
        '2030-03-01',
        '2030-03-02',
        1
      );
      expectStatus(first, 201, 'first overlap booking');
      const firstConfirm = await confirm(customer1, first.body.sessionId);
      expectStatus(firstConfirm, 200, 'first overlap confirm');

      const second = await checkout(
        customer1,
        eqAvailable.id,
        '2030-03-10',
        '2030-03-11',
        1
      );
      expectStatus(second, 201, 'second overlap booking');
      const secondConfirm = await confirm(customer1, second.body.sessionId);
      expectStatus(secondConfirm, 200, 'second overlap confirm');

      const spanning = await checkout(
        customer1,
        eqAvailable.id,
        '2030-03-01',
        '2030-03-11',
        1
      );
      expectStatus(spanning, 201, 'spanning booking');
      const spanningConfirm = await confirm(customer1, spanning.body.sessionId);
      expectStatus(spanningConfirm, 200, 'spanning confirm');
    });

    await check('POST', '/bookings/checkout', 'customer', 'unavailable dates return 409', async () => {
      const response = await checkout(
        customer1,
        eqAvailable.id,
        '2030-03-01',
        '2030-03-02',
        1
      );
      expectStatus(response, 409, 'unavailable dates');
      expectMessage(response, 'not available for the selected dates', 'unavailable dates');
    });

    await check('GET', '/equipment/:id/availability', 'public', 'list multiple booked ranges', async () => {
      const response = await request(
        'GET',
        `/equipment/${eqAvailable.id}/availability`
      );
      expectStatus(response, 200, 'multi-range availability');
      expect(
        response.body.bookedRanges.length >= 3,
        'expected at least three booked ranges'
      );
      expect(
        response.body.bookedRanges.every(
          (range) => Number.isInteger(range.quantity) && range.quantity > 0
        ),
        'booked range quantity is missing'
      );
    });

    await check('GET', '/equipment/:id/availability', 'public', 'same dates sum booked quantity', async () => {
      for (let index = 0; index < 2; index += 1) {
        const created = await checkout(
          customer1,
          eqAvailable.id,
          '2030-06-01',
          '2030-06-02',
          1
        );
        expectStatus(created, 201, `same-range checkout ${index + 1}`);
        const confirmed = await confirm(customer1, created.body.sessionId);
        expectStatus(confirmed, 200, `same-range confirm ${index + 1}`);
      }

      const response = await request(
        'GET',
        `/equipment/${eqAvailable.id}/availability`
      );
      expectStatus(response, 200, 'same-range availability');
      const matching = response.body.bookedRanges.filter(
        (range) =>
          new Date(range.rentalStartDate).toISOString() ===
            new Date('2030-06-01').toISOString() &&
          new Date(range.rentalEndDate).toISOString() ===
            new Date('2030-06-02').toISOString()
      );
      expect(matching.length === 1, 'same dates were not grouped into one range');
      expect(matching[0].quantity === 2, 'same-range quantities were not summed');
    });

    await check('GET', '/analytics/admin', 'admin', 'admin analytics shape', async () => {
      const response = await request('GET', '/analytics/admin', {
        token: admin.token,
      });
      expectStatus(response, 200, 'admin analytics');
      expect(response.body.totalUsers >= testUsers.length, 'totalUsers too low');
      expect(typeof response.body.totalEquipment === 'number', 'totalEquipment missing');
      expect(typeof response.body.totalBookings === 'number', 'totalBookings missing');
      expect(typeof response.body.pendingApprovals === 'number', 'pendingApprovals missing');
      expect(typeof response.body.completedRentals === 'number', 'completedRentals missing');
      expect(typeof response.body.totalRevenue === 'number', 'totalRevenue missing');
      expect(
        Array.isArray(response.body.monthlyBookingStats),
        'monthlyBookingStats missing'
      );
    });

    await check('GET', '/analytics/admin', 'owner', 'owner gets 403', async () => {
      const response = await request('GET', '/analytics/admin', {
        token: owner1.token,
      });
      expectStatus(response, 403, 'owner admin analytics');
    });

    await check('GET', '/analytics/admin', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/analytics/admin', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer admin analytics');
    });

    await check('GET', '/analytics/owner', 'owner', 'owner analytics scoped to owner', async () => {
      const response = await request('GET', '/analytics/owner', {
        token: owner1.token,
      });
      expectStatus(response, 200, 'owner analytics');
      const equipmentCount = await equipmentCollection.countDocuments({
        ownerId: owner1.id,
      });
      expect(
        response.body.totalListedEquipment === equipmentCount,
        `owner equipment count ${response.body.totalListedEquipment} != ${equipmentCount}`
      );
      expect(typeof response.body.completedRentals === 'number', 'completedRentals missing');
      expect(typeof response.body.totalEarnings === 'number', 'totalEarnings missing');
      expect(Array.isArray(response.body.monthlyEarnings), 'monthlyEarnings missing');
    });

    await check('GET', '/analytics/owner', 'customer', 'customer gets 403', async () => {
      const response = await request('GET', '/analytics/owner', {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer owner analytics');
    });

    await check('GET', '/analytics/owner', 'admin', 'admin gets 403', async () => {
      const response = await request('GET', '/analytics/owner', {
        token: admin.token,
      });
      expectStatus(response, 403, 'admin owner analytics');
    });

    const protectedRoutes = [
      { method: 'GET', path: '/users/me' },
      { method: 'PATCH', path: '/users/me', body: { name: 'No Auth' } },
      { method: 'GET', path: '/users' },
      {
        method: 'PATCH',
        path: `/users/${roleTarget.id}/role`,
        body: { role: 'customer' },
      },
      { method: 'GET', path: '/equipment/my' },
      { method: 'GET', path: '/equipment/all' },
      { method: 'POST', path: '/equipment', body: equipmentPayload('No Auth') },
      {
        method: 'PATCH',
        path: `/equipment/${eqAvailable.id}/status`,
        body: { status: 'approved' },
      },
      {
        method: 'PATCH',
        path: `/equipment/${eqAvailable.id}`,
        body: { name: 'No Auth Update' },
      },
      { method: 'DELETE', path: `/equipment/${eqAvailable.id}` },
      { method: 'GET', path: '/favorites' },
      { method: 'POST', path: '/favorites', body: { equipmentId: eqAvailable.id } },
      { method: 'DELETE', path: `/favorites/${eqAvailable.id}` },
      { method: 'GET', path: '/bookings/my' },
      { method: 'GET', path: '/bookings/owner' },
      { method: 'GET', path: '/bookings' },
      {
        method: 'POST',
        path: '/bookings',
        body: bookingBody(eqAvailable.id, '2030-05-01', '2030-05-02', 1),
      },
      {
        method: 'POST',
        path: '/bookings/checkout',
        body: bookingBody(eqAvailable.id, '2030-05-01', '2030-05-02', 1),
      },
      { method: 'GET', path: '/bookings/confirm?session_id=test' },
      { method: 'GET', path: '/analytics/admin' },
      { method: 'GET', path: '/analytics/owner' },
    ];

    for (const route of protectedRoutes) {
      await check(route.method, route.path, 'anonymous', 'missing token returns 401', async () => {
        const response = await request(route.method, route.path, {
          body: route.body,
        });
        expectStatus(response, 401, 'missing token');
      });

      await check(route.method, route.path, 'invalid token', 'wrong token returns 401', async () => {
        const response = await request(route.method, route.path, {
          token: malformedToken,
          body: route.body,
        });
        expectStatus(response, 401, 'malformed token');
      });
    }

    await check('PATCH', '/equipment/:id', 'customer', 'customer cannot manage equipment', async () => {
      const response = await request('PATCH', `/equipment/${eqAvailable.id}`, {
        token: customer1.token,
        body: { name: 'Customer Update' },
      });
      expectStatus(response, 403, 'customer equipment update');
    });

    await check('DELETE', '/equipment/:id', 'customer', 'customer cannot delete equipment', async () => {
      const response = await request('DELETE', `/equipment/${eqAvailable.id}`, {
        token: customer1.token,
      });
      expectStatus(response, 403, 'customer equipment delete');
    });
  } finally {
    try {
      if (authMode === 'real') {
        const ids = [...testUserIdStrings, ...testUserIds];
        await db.collection('session').deleteMany({ userId: { $in: ids } });
        await db.collection('account').deleteMany({ userId: { $in: ids } });
      }

      await favoriteCollection.deleteMany({ userId: { $in: testUserIdStrings } });
      await bookingCollection.deleteMany({
        $or: [
          { customerId: { $in: testUserIdStrings } },
          { ownerId: { $in: testUserIdStrings } },
          { equipmentId: { $in: testEquipmentIds } },
        ],
      });
      await paymentCollection.deleteMany({
        $or: [
          { customerId: { $in: testUserIdStrings } },
          { ownerId: { $in: testUserIdStrings } },
        ],
      });
      await equipmentCollection.deleteMany({
        ownerId: { $in: testUserIdStrings },
      });
      await userCollection.deleteMany({ _id: { $in: testUserIds } });
    } catch (cleanupError) {
      console.error('Cleanup failed:', cleanupError.message);
    }

    await closeDB();
    await Promise.all(servers.map(closeServer));
  }

  const failures = results.filter((result) => !result.pass);

  console.log('\n\n## Route test results\n');
  console.log('| Method | Route | Role | Result |');
  console.log('| --- | --- | --- | --- |');

  for (const result of results) {
    console.log(
      `| ${result.method} | ${result.route} | ${result.role} | ${
        result.pass ? 'PASS' : 'FAIL'
      } |`
    );
  }

  console.log(
    `\n${results.length - failures.length}/${results.length} checks passed`
  );

  if (failures.length > 0) {
    console.log('\nFailures:');
    for (const failure of failures) {
      console.log(`- ${failure.method} ${failure.route} [${failure.role}]: ${failure.error}`);
    }
    process.exitCode = 1;
  }
};

main().catch((error) => {
  console.error('API test suite crashed:', error);
  process.exitCode = 1;
});
