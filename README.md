<div align="center">

# LUXORIA™
### Luxury Mobility, Fleet Orchestration & Reservation Platform

[![Live App](https://img.shields.io/badge/Live_App-luxoria--iota.vercel.app-0F0F0F?style=for-the-badge&logo=vercel&logoColor=white)](https://luxoria-iota.vercel.app)
[![Live Backend](https://img.shields.io/badge/Live_API-luxoria--cfc8.onrender.com-C9A75D?style=for-the-badge&logo=render&logoColor=black)](https://luxoria-cfc8.onrender.com)
[![API Health](https://img.shields.io/badge/Readiness_Probe-%2Fhealth-16A34A?style=for-the-badge)](https://luxoria-cfc8.onrender.com/health)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F0F0F?style=for-the-badge)](LICENSE)

**A production-oriented MERN platform engineered for luxury self-drive rentals, chauffeur-driven mobility, and multi-vendor fleet management—built with real-world System Design (HLD + LLD) patterns.**

</div>

---

## Table of Contents
- [Live Deployments](#-live-deployments)
- [High-Level Design (HLD) & System Architecture](#-high-level-design-hld--system-architecture)
- [Low-Level Design (LLD) & Design Patterns](#-low-level-design-lld--design-patterns)
- [Core Rental & Mobility Capabilities](#-core-rental--mobility-capabilities)
- [Domain Data Model (MongoDB)](#-domain-data-model-mongodb)
- [REST API Reference](#-rest-api-reference)
- [Project Structure](#-project-structure)
- [Local Setup & Testing](#-local-setup--testing)
- [Environment Variables](#-environment-variables)

---

## 🌐 Live Deployments

| Component | Platform | URL |
| :--- | :--- | :--- |
| **Frontend SPA** | Vercel | [luxoria-iota.vercel.app](https://luxoria-iota.vercel.app) |
| **Backend REST API** | Render | [luxoria-cfc8.onrender.com](https://luxoria-cfc8.onrender.com) |
| **DB-Aware Health Probe** | Render | [luxoria-cfc8.onrender.com/health](https://luxoria-cfc8.onrender.com/health) |

---

## 🏛️ High-Level Design (HLD) & System Architecture

```mermaid
flowchart TB
    Client["React 19 SPA (Vite 6 · Redux Toolkit · Axios)<br/>Idempotency-Key · EventSource SSE"]
    Edge["Vercel Edge CDN<br/>SPA Rewrites · TLS 1.3"]
    API["Express 4 API (Node.js ESM)<br/>Helmet · CORS · HPP · MongoSanitize · RateLimiter"]
    
    subgraph Core["Backend Subsystems"]
        Auth["Dual-JWT + 6-Digit Email OTP + Google OAuth 2.0"]
        Booking["Transactional Booking Engine + State Machine"]
        Cache["Cache-Aside Store (TTL + Prefix Invalidation)"]
        CB["Circuit Breaker (CLOSED → OPEN → HALF_OPEN)"]
        Worker["Background Reconciliation Worker (5m Cron)"]
        SSE["EventBus → SSE Notification Stream"]
    end

    DB[("MongoDB Atlas Replica Set<br/>9 Models · TTL & 2dsphere Indexes")]
    Pay["Razorpay Gateway<br/>HMAC-SHA256 Webhooks & Refunds"]
    Media["Cloudinary v2 CDN<br/>Streamed WebP Uploads"]
    Mail["4-Tier Email Cascade<br/>Brevo → Resend → DevRelay → SMTP"]

    Client -->|HTTPS + SSE| Edge --> API
    API --> Core
    Booking -->|ACID Transactions| DB
    Booking -->|RefundOutbox & IdempotencyKey| DB
    Worker -->|Exponential Backoff Retries| Pay
    Worker -->|Expire 15m Pending Bookings| DB
    CB --> Pay
    API --> Media
    API --> Mail
```

### HLD Concepts Implemented

| Concept | Implementation in Luxoria | Why It Matters |
| :--- | :--- | :--- |
| **1. Cache-Aside + Prefix Invalidation** | `backend/src/utils/cache.js` used in `vehicleController.js` (`/featured`, `/stats`) and `analyticsService.js` (`/analytics`) | Avoids running 6–11 heavy MongoDB aggregations on every homepage/dashboard load; automatically invalidates on booking, vehicle, or vendor writes. |
| **2. Idempotency Keys** | `backend/src/middleware/idempotency.js` + `IdempotencyKey` model (24h MongoDB TTL) on `POST /api/bookings` & `POST /api/payments/create-order` | Prevents duplicate bookings or duplicate Razorpay orders when clients retry over flaky networks. |
| **3. Outbox Pattern + Background Worker** | `RefundOutbox` model + `refundService.js` + `workers/reconciliationWorker.js` | If Razorpay fails during cancellation, the refund is persisted in `RefundOutbox` and retried with exponential backoff (`5m * 2^(attempts-1)` up to 5 attempts). Also auto-cancels unpaid `pending` bookings after 15 minutes. |
| **4. Circuit Breaker** | `backend/src/utils/circuitBreaker.js` wrapping Razorpay calls in `paymentService.js` | Transitions `CLOSED → OPEN` after 5 consecutive failures and fails fast for 30s (`HALF_OPEN` probe), preventing cascading request pile-ups. |
| **5. Cursor-Based Pagination (`O(1)`)** | `backend/src/utils/apiFeatures.js` (`?cursor=<objectId>`) on `/api/vehicles` and `/api/bookings` | Uses `_id < cursor` with `limit + 1` lookahead (`hasNextPage`, `nextCursor`), avoiding `O(N)` `skip()` scans while remaining backward-compatible with offset pagination. |
| **6. Real-Time SSE + Pub/Sub** | `backend/src/utils/eventBus.js` + `notificationController.js` (`GET /api/notifications/stream`) + `NotificationBell.jsx` | Pushes live booking, KYC, driver, and approval notifications over persistent Server-Sent Events with 30s heartbeats. |
| **7. Multi-Provider Fallback** | `backend/src/services/emailService.js` | Cascades across **Brevo HTTPS API → Resend HTTPS API → Dev Relay → Nodemailer SMTP** to bypass PaaS SMTP port blocks. |
| **8. Fail-Closed Security & Readiness** | `app.js`, `rateLimiter.js`, `paymentController.js` | Strict production CORS, `helmet`, `hpp`, `mongoSanitize`, rate-limiting (`1000/15m` general, `100/15m` auth/upload), mandatory HMAC-SHA256 webhook verification, admin-gated `/api/health/test-email`, and DB-aware `/health` (`200` / `503`). |
| **9. CDN & Streamed Media** | `middleware/upload.js` + `services/uploadService.js` | Buffers images in RAM (`multer.memoryStorage`) and streams via `streamifier` to Cloudinary (`1200×800` WebP), keeping binary files off the app server. |

---

## 🧩 Low-Level Design (LLD) & Design Patterns

1. **ACID Transactions & Concurrency Control (`backend/src/utils/transaction.js`)**
   - `runInTransaction()` wraps the overlap check + `Booking.create` (`bookingController.js`) and payment capture + booking confirmation (`paymentController.js`) inside a Mongoose session—eliminating double-booking TOCTOU race conditions, with automatic fallback for standalone local MongoDB instances.
2. **Finite State Machine (`BOOKING_TRANSITIONS` in `bookingController.js`)**
   - Enforces valid lifecycle transitions (`pending → confirmed → active → completed | cancelled`) and rejects invalid jumps (e.g., `cancelled → confirmed`) with `400 Bad Request`.
3. **Strategy Pattern (`emailService.js` & `refundService.js`)**
   - **Email Delivery**: Pluggable provider strategies (`BrevoEmailStrategy`, `ResendEmailStrategy`, `DevRelayEmailStrategy`, `SmtpEmailStrategy`) implementing `isAvailable()` and `send()` (Open/Closed Principle).
   - **Tiered Cancellation & Refund Policy**:
     - **Operator (`vendor` / `admin`) cancellation**: **100%** full refund regardless of time window.
     - **Customer cancellation** *(security deposit is always 100% refunded)*:
       - `> 48h` before pickup: **100%** rental + 100% deposit
       - `24–48h` before pickup: **50%** rental + 100% deposit
       - `2–24h` before pickup: **25%** rental + 100% deposit
       - `< 2h` before pickup or `active` trip: **0%** rental + 100% deposit
4. **Observer Pattern (`utils/eventBus.js`)**
   - Decouples domain mutations (bookings, approvals, KYC, driver assignment) from live SSE delivery.
5. **Dual-Token Auth & Atomic Refresh Rotation (`authController.js`, `authService.js`)**
   - 15-minute JWT Access Token + 7-day `httpOnly` Refresh Token rotated atomically via `User.findOneAndUpdate`. Token reuse triggers immediate revocation of all user sessions (`refreshTokens: []`).
   - Mandatory 6-digit SHA-256 Email OTP MFA (5-attempt lockout, 10-minute TTL) + Google OAuth 2.0.

---

## 🚗 Core Rental & Mobility Capabilities

- **Multi-Mode Rentals**: `self_drive`, `chauffeur`, `airport_transfer`, `outstation`, `one_way`, with `hub_pickup`, `doorstep`, or `airport` delivery and `limited` vs `unlimited` km packages.
- **Hourly & Daily Bookings + Turnaround Buffer**: Supports exact `pickupDateTime` / `dropoffDateTime` slots and enforces a configurable `turnaroundBufferHours` (default `2h`) between bookings.
- **Server-Side Pricing Engine (`services/pricingService.js`)**: Computes hourly/daily base fare, unlimited-km premium (+15%), multi-day loyalty discounts (5% for 3–6 days, 10% for 7+ days), chauffeur fee, optional GST (5% chauffeur / 18% self-drive), and self-drive security deposit.
- **Customer KYC & Corporate GSTIN**: `PUT /api/users/me/kyc` and `PUT /api/admin/users/:id/kyc` with Driving License verification status.
- **Driver Dispatch & Trip Inspection**: `PUT /api/bookings/:id/driver` and `PUT /api/bookings/:id/inspection` (odometer logging + automatic `extraKmCharge` and `lateFee` calculation).
- **Geo-Location Search**: `GET /api/vehicles?lat=...&lng=...&radiusKm=...` using MongoDB `2dsphere` index.

---

## 🗄️ Domain Data Model (MongoDB)

| Model | Key Fields & Indexes |
| :--- | :--- |
| **`User`** | `email` (unique), `googleId` (sparse unique), `role` (`user`/`vendor`/`admin`), `kyc`, `gstin`, `refreshTokens[]`, `loginOtp*` |
| **`Vehicle`** | `slug` (unique), `vendor`, `brand`, `category`, `pricePerDay`, `pricePerHour`, `includedKmPerDay`, `extraKmRate`, `securityDeposit`, `turnaroundBufferHours`, `compliance`, `location.coordinates` (`2dsphere`), weighted `text` index |
| **`Booking`** | `bookingId` (`LUX-...`), `tripType`, `deliveryMode`, `kmPackage`, `fareBreakdown`, `assignedDriver`, `inspection`, `refund`, `{ startDate, endDate }` index |
| **`Payment`** | `razorpayOrderId` (unique), `razorpayPaymentId` (sparse unique), `amount` (INR), `status`, `refundId`, `refundAmount` |
| **`Review`** | Partial unique index `{ user, booking }` (`isActive: true`), `post('save')` hook recalculating `Vehicle.rating` |
| **`Notification`** | `{ recipient, isRead }`, **90-day TTL index** on `createdAt` |
| **`Wishlist`** | Unique `{ user, vehicle }` |
| **`IdempotencyKey`** | Unique `{ user, route, key }`, **24-hour TTL index** on `createdAt` |
| **`RefundOutbox`** | `booking`, `payment`, `razorpayPaymentId`, `amount`, `status`, `attempts`, `nextRetryAt` |
| **`ConciergeRequest`** & **`Newsletter`** | Concierge request tracking (`CR-...`) and newsletter subscriptions |

---

## 📡 REST API Reference

| Group | Base Path | Key Endpoints |
| :--- | :--- | :--- |
| **Health** | `/health`, `/api/health` | `GET /health` (DB readiness), `GET /api/health/test-email` (Admin) |
| **Auth** | `/api/auth` | `POST /register`, `/login`, `/vendor/login`, `/admin/login`, `/verify-otp`, `/resend-otp`, `/refresh`, `/logout`, `/forgot-password`, `PUT /reset-password/:token`, `GET /google`, `GET /me` |
| **Users** | `/api/users` | `GET /me`, `PUT /me`, `PUT /me/kyc`, `PUT /me/avatar`, `PUT /me/avatar-url`, `DELETE /me/avatar`, `PUT /me/password` |
| **Vehicles** | `/api/vehicles` | `GET /` (filters, search, geo, cursor), `GET /featured`, `GET /stats`, `GET /vendor`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `POST /:id/images`, `DELETE /:id/images/:imageId` |
| **Bookings** | `/api/bookings` | `POST /` (Idempotent + Transactional), `GET /`, `/my`, `/vendor`, `/:id`, `PUT /:id/status` (FSM), `PUT /:id/driver`, `PUT /:id/inspection`, `PUT /:id/cancel` |
| **Payments** | `/api/payments` | `POST /create-order` (Idempotent), `POST /verify`, `POST /webhook` (HMAC-SHA256), `GET /:bookingId` |
| **Notifications** | `/api/notifications` | `GET /stream` (SSE), `GET /`, `PUT /read-all`, `PUT /:id/read`, `DELETE /`, `DELETE /:id` |
| **Reviews & Wishlist** | `/api/reviews`, `/api/wishlist` | `GET /:vehicleId`, `GET /my`, `POST /:vehicleId`, `PUT /:id`, `DELETE /:id` |
| **Admin** | `/api/admin` | `GET /users`, `PUT /users/:id/status`, `PUT /users/:id/kyc`, `GET /vendors`, `PUT /vendors/:id/approve`, `GET /vehicles`, `PUT /vehicles/:id/approve`, `DELETE /vehicles/:id`, `GET /bookings`, `GET /analytics`, `GET /concierge`, `PUT /concierge/:id/status` |
| **Contact & Newsletter** | `/api/contact`, `/api/newsletter` | `POST /`, `POST /vendor`, `POST /support-ticket`, `POST /subscribe` |

---

## 📂 Project Structure

```text
Luxoria/
├── backend/
│   ├── src/
│   │   ├── config/         # db.js, passport.js, razorpay.js, cloudinary.js
│   │   ├── constants/      # Roles, enums, pagination, rate limits
│   │   ├── controllers/    # Route handlers (auth, booking, payment, vehicle, admin, etc.)
│   │   ├── middleware/     # auth, idempotency, rateLimiter, validate, upload, errorHandler
│   │   ├── models/         # Mongoose schemas & indexes
│   │   ├── routes/         # Express routers
│   │   ├── services/       # pricingService, refundService, analyticsService, emailService, paymentService, uploadService
│   │   ├── utils/          # transaction, cache, circuitBreaker, eventBus, apiFeatures, currency
│   │   ├── validations/    # Joi request schemas
│   │   ├── workers/        # reconciliationWorker.js
│   │   ├── app.js          # Express middleware & routes
│   │   └── server.js       # Bootstrapping, worker start & graceful shutdown
│   └── tests/
│       └── backend.test.js # Built-in node:test suite
├── frontend/
│   ├── public/             # luxoria-logo-512.png, luxoria-favicon-64.png, luxoria-film.mp4
│   └── src/                # React 19, Redux Toolkit, Pages, Sections, Components
├── render.yaml             # Render backend deployment blueprint
├── vercel.json             # Vercel frontend SPA deployment config
└── package.json            # Monorepo scripts
```

---

## 🚀 Local Setup & Testing

```bash
# 1. Install all dependencies
npm run install:all

# 2. Configure environment variables
cp backend/.env.example backend/.env

# 3. Run backend & frontend in development
npm run dev:backend
npm run dev:frontend

# 4. Run backend test suite (Node built-in test runner)
npm test --prefix backend

# 5. Build frontend for production
npm run build:frontend
```

---

## 🔑 Environment Variables

See [backend/.env.example](file:///d:/Projects/Luxoria/backend/.env.example) for the complete reference:
- **Core**: `PORT`, `NODE_ENV`, `CLIENT_URL`, `MONGODB_URI`
- **Auth**: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`
- **Payments & Tax**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `USD_TO_INR_RATE`, `ENABLE_GST`, `DELIVERY_FEE_FLAT`
- **Media & Email**: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `BREVO_API_KEY`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ADMIN_EMAIL`, `SUPPORT_EMAIL`
