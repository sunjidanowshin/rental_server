# Equipment Rental Platform — Server

REST API for the **Equipment Rental Platform**, a marketplace where equipment owners list their
equipment and customers browse, book, and pay for rentals. This repository contains the Express
and MongoDB backend that powers authentication, equipment management, bookings, payments, and the
admin/owner dashboards.

## Live URL

- **API:** https://rental-server-tan.vercel.app
- **Client:** https://rental-client-pearl.vercel.app

## Tech Stack

- Node.js (>= 18)
- Express.js
- MongoDB (official `mongodb` driver)
- BetterAuth (client-side auth provider) + JWT plugin
- JOSE (`jose`) for JWKS verification
- Stripe Checkout for payments
- Vercel (deployment)

## Key Features

- JWT-based authentication with role-based access control (Customer/Renter, Owner, Admin)
- Equipment listing with search, filtering, sorting, and availability checks
- Booking and rental management with Stripe payments
- Customer favorites and profile management
- Owner equipment and rental dashboards
- Admin approval, user management, and rental monitoring
- Dashboard analytics for admins and equipment owners
- Shared error handling and configurable CORS for the client application

## Authentication Architecture

BetterAuth runs in the Next.js client and owns registration, login, Google sign-in, and the JWT
plugin. This Express server never handles passwords; it only verifies the JWTs BetterAuth issues.

1. BetterAuth signs a short-lived JWT with its asymmetric private key (EdDSA by default).
2. Express verifies the `Authorization: Bearer <token>` value against BetterAuth's public JWKS
   endpoint, so the signing secret never leaves the auth service.
3. Express then loads the user from the shared MongoDB `user` collection and uses the stored
   `role` for authorization, so role changes apply immediately.

### Client Requirements

The client's BetterAuth config must enable the JWT plugin and define the `role` field:

```js
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";

export const auth = betterAuth({
  // ...database, baseURL, secret, emailAndPassword...
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "customer",
        input: false,
      },
    },
  },
  plugins: [jwt()],
});
```

After sign-in, the client sends the BetterAuth JWT to this API:

```js
const { data } = await authClient.token();

await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
  headers: { Authorization: `Bearer ${data.token}` },
});
```

`BETTER_AUTH_URL` in this server must match the client's `BETTER_AUTH_URL`, because BetterAuth uses
it as the JWT issuer and audience. If the client uses a custom BetterAuth base path, set
`BETTER_AUTH_JWKS_URL` explicitly.

## Getting Started

### Prerequisites

- Node.js 18 or newer
- A MongoDB database (local or MongoDB Atlas)
- The client's BetterAuth instance configured with the JWT plugin

### Installation

```bash
git clone <server-repository-url>
cd rental_server
npm install
```

Create your environment file from the template:

```bash
cp .env.example .env
```

Then fill in the values in `.env`:

| Variable               | Description                                                            |
| ---------------------- | ---------------------------------------------------------------------- |
| `PORT`                 | Port the server listens on locally (default: `5000`)                   |
| `MONGODB_URI`          | MongoDB connection string, including the database name (`rental_db`)   |
| `CLIENT_URL`           | Allowed client origin for CORS (comma-separate multiple origins)       |
| `BETTER_AUTH_URL`      | BetterAuth client URL; also used as the JWT issuer and audience        |
| `BETTER_AUTH_JWKS_URL` | Optional JWKS override (default: `<BETTER_AUTH_URL>/api/auth/jwks`)    |
| `ADMIN_NAME`           | Display name used by the admin seed script                             |
| `ADMIN_EMAIL`          | Email used by the admin seed script                                    |
| `ADMIN_PASSWORD`       | Optional admin password; when empty a random one is generated          |
| `OWNER_NAME`           | Display name used by the equipment seed script                         |
| `OWNER_EMAIL`          | Email used by the equipment seed script                                |
| `OWNER_PASSWORD`       | Optional owner password; when empty a random one is generated          |
| `STRIPE_SECRET_KEY`    | Stripe secret key used to create and verify Checkout sessions           |
| `STRIPE_CURRENCY`      | Optional three-letter currency code for Checkout (default: `usd`)       |

`http://localhost:3000` is always allowed so the local client can talk to the API.

### Seed an Admin User

```bash
npm run seed:admin
```

The script:

- creates (or promotes) `admin@rentgear.com` by default, or `ADMIN_EMAIL` when set, with the `admin` role,
- creates a BetterAuth-compatible `credential` account so email/password login works,
- gives every existing user without a role the default `customer` role,
- prints the admin email and password (or generates one if `ADMIN_PASSWORD` is empty).

Treat the printed password like a secret and store it in the submission form, not in the repository.

### Seed Equipment

```bash
npm run seed:equipment
```

The script:

- creates (or promotes) the `OWNER_EMAIL` user with the `owner` role,
- inserts 12 approved equipment items across all six categories, using real Unsplash image URLs,
- assigns every seeded item to the demo owner,
- replaces previously seeded items on each run, so it is safe to re-run,
- prints the owner email and password (or generates one if `OWNER_PASSWORD` is empty).

### Run Locally

```bash
npm run dev
```

The API is available at `http://localhost:5000`.

```bash
npm start
```

Runs the server without file watching (used in production).

### API Tests

With the client auth server running on `BETTER_AUTH_URL` (for example `npm run dev` in the client
repository) and `MONGODB_URI` configured:

```bash
npm run test:api
```

The suite creates temporary BetterAuth accounts for the `customer`, `owner`, and `admin` roles,
requests genuine BetterAuth JWTs from `/api/auth/token`, exercises every route (including `401` and
`403` cases), and removes all temporary users and records when it finishes.

Set `TEST_AUTH_MODE=fake` to start a local JWKS endpoint and sign test tokens locally when the
BetterAuth client is not running; `TEST_AUTH_MODE=real` requires the real auth server.

## API

All protected routes expect a BetterAuth JWT:

```http
Authorization: Bearer <better-auth-jwt>
```

| Method  | Endpoint            | Access                | Description                                  |
| ------- | ------------------- | --------------------- | -------------------------------------------- |
| `GET`   | `/`                 | Public                | Health check — `Server running`              |
| `GET`   | `/users/me`         | Authenticated user    | Current user's profile                       |
| `PATCH` | `/users/me`         | Authenticated user    | Update name, photo, phone, or address        |
| `GET`   | `/users`            | Admin                 | List all users                               |
| `PATCH` | `/users/:id/role`   | Admin                 | Change a user's role (`customer`, `owner`, `admin`) |
| `GET`   | `/equipment`        | Public                | Approved equipment with search, filters, and sorting |
| `GET`   | `/equipment/featured` | Public              | Six most recently approved items             |
| `GET`   | `/equipment/my`     | Owner                 | All of the owner's equipment, including pending/rejected |
| `GET`   | `/equipment/all`    | Admin                 | Every equipment item; optional `?status=pending` |
| `GET`   | `/equipment/:id`    | Public / owner / admin | Equipment details; pending items are visible only to their owner and admins |
| `GET`   | `/equipment/:id/availability` | Public / owner / admin | Quantity and booked date ranges for an item |
| `POST`  | `/equipment`        | Owner                 | Create equipment (starts as `pending`)       |
| `PATCH` | `/equipment/:id`    | Owner of item / Admin | Update equipment details                     |
| `PATCH` | `/equipment/:id/status` | Admin             | Approve or reject equipment                  |
| `DELETE`| `/equipment/:id`    | Owner of item / Admin | Delete equipment                             |
| `POST`  | `/favorites`        | Customer              | Add approved equipment to favorites          |
| `GET`   | `/favorites`        | Customer              | List own favorites with equipment details    |
| `DELETE`| `/favorites/:equipmentId` | Customer        | Remove an equipment item from favorites      |
| `POST`  | `/bookings`         | Customer              | Create a booking with `paymentStatus: pending` |
| `POST`  | `/bookings/checkout` | Customer             | Create a booking and a Stripe Checkout session |
| `GET`   | `/bookings/confirm` | Customer              | Confirm a paid Stripe session; marks the booking paid |
| `GET`   | `/bookings/my`      | Customer              | Current customer's bookings                  |
| `GET`   | `/bookings/owner`   | Owner                 | Bookings for the current owner's equipment   |
| `GET`   | `/bookings`         | Admin                 | All bookings                                 |
| `GET`   | `/analytics/admin`  | Admin                 | Platform totals and monthly booking statistics |
| `GET`   | `/analytics/owner`  | Owner                 | Owner equipment totals and monthly earnings  |

`GET /equipment` query parameters:

| Parameter    | Values                                              | Description                                   |
| ------------ | --------------------------------------------------- | --------------------------------------------- |
| `search`     | text (alias: `q`)                                   | Case-insensitive match on name, location, or category |
| `category`   | one of the six categories                           | Filter by category                            |
| `rentalType` | `daily`, `weekly`, `monthly`                        | Filter by rental period                       |
| `minPrice`   | number                                              | Minimum rental price                          |
| `maxPrice`   | number                                              | Maximum rental price                          |
| `available`  | `true` / `false` (alias: `availability`)            | Only available or unavailable items           |
| `sort`       | `recent`, `price_asc`, `price_desc`                 | Recently added, price low to high, or price high to low |

All filtering and sorting run in MongoDB; the client only sends query parameters.

### Equipment Availability

`GET /equipment/:id/availability` is public for approved equipment. Owners can read their own
pending/rejected items and admins can read any item; everyone else receives `404`.

```json
{
  "equipmentId": "665f…",
  "totalQuantity": 2,
  "bookedRanges": [
    {
      "rentalStartDate": "2027-01-10T00:00:00.000Z",
      "rentalEndDate": "2027-01-12T00:00:00.000Z",
      "quantity": 1
    }
  ]
}
```

- `totalQuantity` is the equipment's `availableQuantity`.
- `bookedRanges` contains bookings whose payment is `paid` or whose booking status is `confirmed`
  or `active`; ranges with the same start and end date are grouped and their quantities summed.
- The endpoint reports reservations, not a single "available now" flag. Checkout also considers
  `pending` bookings so two customers cannot pay for the same units at the same time.

### Booking Pricing and Availability

`POST /bookings` accepts:

```json
{
  "equipmentId": "…",
  "rentalStartDate": "2027-01-10",
  "rentalEndDate": "2027-01-12",
  "requiredQuantity": 1,
  "contactNumber": "+1 512 555 0100",
  "deliveryAddress": "100 Congress Ave, Austin, TX",
  "additionalNotes": "Please deliver before 9am."
}
```

The server:

- rejects invalid dates, non-positive quantities, and end dates before the start date,
- only allows approved equipment,
- checks the requested quantity against `availableQuantity`,
- checks overlapping bookings (`pending`, `confirmed`, or `active`) so the same stock is not double-booked,
- charges per started rental unit: one day for `daily`, seven days for `weekly`, or 30 days for `monthly`, with a minimum of one day,
- calculates `totalAmount = rentalPrice × rentalUnits × requiredQuantity`,
- stores customer, owner, and equipment snapshots and starts with `paymentStatus: "pending"` and `bookingStatus: "pending"`.

Favorites are unique per customer and equipment item. Only approved equipment can be favorited.

### Stripe Checkout

Set `STRIPE_SECRET_KEY` in the server environment and optionally `STRIPE_CURRENCY` (default `usd`).

1. `POST /bookings/checkout` accepts the same body as `POST /bookings`. It validates availability,
   calculates the total, creates a pending booking, and opens a Stripe Checkout session.
2. The response contains the booking plus `sessionId`, `url`, and `checkoutUrl`.
3. Stripe redirects to `<CLIENT_URL>/payment/success?session_id={CHECKOUT_SESSION_ID}` after payment,
   or `<CLIENT_URL>/payment/cancel?booking_id=<id>` when the customer cancels.
4. The success page calls `GET /bookings/confirm?session_id=<id>` with the customer's JWT. The server
   verifies the session with Stripe, marks the booking `paymentStatus: "paid"` and
   `bookingStatus: "confirmed"`, and upserts the transaction into the `payments` collection.
5. Confirming the same session twice is safe; the payment is stored once per Stripe session.

If Stripe session creation fails, the temporary pending booking is removed so it does not hold stock.

### Checkout Error Responses

`POST /bookings/checkout` (and `POST /bookings`) never returns a generic `500` for user input or
availability problems:

| Status | When it is returned |
| ------ | ------------------- |
| `400`  | Missing/invalid dates, end date before the start date, non-positive quantity, missing/short phone or address, quantity above the item's `availableQuantity`, invalid equipment id |
| `401`  | Missing, malformed, expired, or incorrectly signed token |
| `403`  | Authenticated user without the `customer` role |
| `404`  | Equipment does not exist or is not approved |
| `409`  | Requested quantity is unavailable for at least one day of the requested range |
| `503`  | Stripe is not configured on the server |

Availability errors include the remaining quantity, for example:

```json
{
  "message": "Equipment is not available for the selected dates: only 1 of 2 unit(s) remain, but 2 were requested"
}
```

Role middleware is exported from `src/middleware/auth.js`:

- `verifyToken` — validates the BetterAuth JWT and loads the current user
- `verifyRenter` — requires the `customer` role
- `verifyOwner` — requires the `owner` role
- `verifyAdmin` — requires the `admin` role

Example:

```js
router.get("/my-rentals", verifyToken, verifyRenter, handler);
```

Admins cannot remove their own admin role, which prevents accidentally locking the last admin out.

## Project Structure

```text
rental_server/
├── index.js                    # Application entry point
├── scripts/
│   ├── seedAdmin.js            # Creates/promotes the admin user
│   ├── seedEquipment.js        # Seeds 12 approved demo equipment items
│   └── testApi.js              # End-to-end API suite with real role tokens
├── src/
│   ├── app.js                  # Express app, CORS, middleware, routes
│   ├── config/
│   │   ├── betterAuth.js       # BetterAuth JWKS + JWT verification
│   │   ├── db.js               # Cached MongoDB client and helpers
│   │   └── stripe.js           # Lazy Stripe client + currency config
│   ├── middleware/
│   │   └── auth.js             # verifyToken and role middleware
│   ├── routes/
│   │   ├── analytics.js        # /analytics routes
│   │   ├── bookings.js         # /bookings + Stripe checkout routes
│   │   ├── equipment.js        # /equipment routes
│   │   ├── favorites.js        # /favorites routes
│   │   └── users.js            # /users routes
│   ├── services/
│   │   └── bookings.js         # Shared booking validation and creation
│   └── utils/
│       ├── availability.js     # Reservation peak calculation and range grouping
│       ├── booking.js          # Booking validation, pricing, serializer
│       ├── equipment.js        # Validation, search/filter/sort, serializer
│       ├── httpError.js        # HTTP error helper
│       ├── password.js         # BetterAuth-compatible password hashing
│       ├── seedUsers.js        # Shared seed user creation
│       └── users.js            # Role helpers and safe user serializer
├── .env.example                # Required environment variables (safe to commit)
├── vercel.json                 # Vercel deployment configuration
└── package.json
```

## Deployment (Vercel)

1. Push this repository to GitHub.
2. Import the repository into Vercel.
3. Add `MONGODB_URI`, `CLIENT_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_JWKS_URL` (if needed),
   `STRIPE_SECRET_KEY`, and `STRIPE_CURRENCY` (if not `usd`) in **Project Settings →
   Environment Variables**.
4. Deploy. `vercel.json` routes all requests to the Express entry point.

`index.js` exports the Express app for Vercel and only calls `listen()` when run directly. One
MongoClient is cached on `globalThis` and reused across requests and warm serverless invocations.
CORS always allows `http://localhost:3000` plus every origin in `CLIENT_URL`. Environment variables
are read from the Vercel runtime just like `.env` locally.

> Never commit `.env` or real credentials. Only `.env.example` belongs in version control.

## npm Packages

| Package        | Purpose                                                          |
| -------------- | ---------------------------------------------------------------- |
| `express`      | HTTP server and routing                                          |
| `cors`         | Cross-origin resource sharing for the client app                 |
| `dotenv`       | Loads environment variables from `.env`                          |
| `mongodb`      | Official MongoDB driver                                          |
| `jsonwebtoken` | JWT utilities available for app-issued tokens                    |
| `jose`         | Verifies BetterAuth JWTs using its remote JWKS                   |
| `stripe`       | Creates and verifies Stripe Checkout sessions                    |

## Related Repository

- **Client:** https://github.com/your-username/rental_client _(update after deployment)_
