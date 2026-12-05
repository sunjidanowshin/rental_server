# Equipment Rental Platform — Server

REST API for the **Equipment Rental Platform**, a marketplace where equipment owners list their
equipment and customers browse, book, and pay for rentals. This repository contains the Express
and MongoDB backend that powers authentication, equipment management, bookings, payments, and the
admin/owner dashboards.

## Live URL

- **API:** https://your-server.vercel.app _(update after deployment)_

## Tech Stack

- Node.js (>= 18)
- Express.js
- MongoDB (official `mongodb` driver)
- JSON Web Tokens (JWT)
- Vercel (deployment)

## Key Features

- JWT-based authentication with role-based access control (Customer, Owner, Admin)
- Equipment listing with search, filtering, sorting, and availability checks
- Booking and rental management with Stripe payments
- Customer favorites and profile management
- Owner equipment and rental dashboards
- Admin approval, user management, and rental monitoring
- Dashboard analytics for admins and equipment owners
- Shared error handling and configurable CORS for the client application

## Getting Started

### Prerequisites

- Node.js 18 or newer
- A MongoDB database (local or MongoDB Atlas)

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

| Variable      | Description                                                       |
| ------------- | ----------------------------------------------------------------- |
| `PORT`        | Port the server listens on locally (default: `5000`)              |
| `MONGODB_URI` | MongoDB connection string, including the database name            |
| `CLIENT_URL`  | Allowed client origin for CORS (comma-separate multiple origins)  |

`http://localhost:3000` is always allowed so the local client can talk to the API.

### Run Locally

```bash
npm run dev
```

The API is available at `http://localhost:5000`.

```bash
npm start
```

Runs the server without file watching (used in production).

## API

| Method | Endpoint | Description                  |
| ------ | -------- | ---------------------------- |
| GET    | `/`      | Health check — `Server running` |

## Project Structure

```text
rental_server/
├── index.js              # Application entry point
├── src/
│   ├── app.js            # Express app, CORS, middleware, routes
│   └── config/
│       └── db.js         # MongoDB connection and helpers
├── .env.example          # Required environment variables (safe to commit)
├── vercel.json           # Vercel deployment configuration
└── package.json
```

## Deployment (Vercel)

1. Push this repository to GitHub.
2. Import the repository into Vercel.
3. Add `MONGODB_URI` and `CLIENT_URL` in **Project Settings → Environment Variables**.
4. Deploy. `vercel.json` routes all requests to the Express entry point.

> Never commit `.env` or real credentials. Only `.env.example` belongs in version control.

## npm Packages

| Package        | Purpose                                              |
| -------------- | ---------------------------------------------------- |
| `express`      | HTTP server and routing                              |
| `cors`         | Cross-origin resource sharing for the client app     |
| `dotenv`       | Loads environment variables from `.env`              |
| `mongodb`      | Official MongoDB driver                              |
| `jsonwebtoken` | Creates and verifies JWT access tokens               |

## Related Repository

- **Client:** https://github.com/your-username/rental_client _(update after deployment)_
