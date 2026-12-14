<div align="center">

# LUXORIA™
### Luxury Mobility, Fleet Orchestration & Chauffeur Platform

[![Live App](https://img.shields.io/badge/Live_App-luxoria--iota.vercel.app-0F0F0F?style=for-the-badge&logo=vercel&logoColor=white)](https://luxoria-iota.vercel.app)
[![Live API](https://img.shields.io/badge/Live_API-luxoria--cfc8.onrender.com-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://luxoria-cfc8.onrender.com)
[![Health Check](https://img.shields.io/badge/Health_Check-Readiness_Probe-16A34A?style=for-the-badge)](https://luxoria-cfc8.onrender.com/health)
[![License: MIT](https://img.shields.io/badge/License-MIT-C9A75D?style=for-the-badge)](LICENSE)

**A production-grade MERN luxury vehicle rental & chauffeur platform engineered with real-world High-Level Design (HLD) and Low-Level Design (LLD) patterns—running on a 100% free cloud stack.**

[Overview](#-1-project-overview) · [Tech Stack & Tools](#-2-complete-tech-stack--tools-used) · [High-Level Design (HLD)](#-3-high-level-design-hld) · [Low-Level Design (LLD)](#-4-low-level-design-lld) · [Database ER Model](#-5-database-schema--er-diagram) · [API Reference](#-6-rest-api-reference) · [Setup & Testing](#-7-local-setup--testing)

</div>

---

## 1. Project Overview

**Luxoria** connects **Clients**, **Fleet Partners (Vendors)**, and **Platform Admins** in one unified mobility platform:

| Portal | Who Uses It | Key Capabilities |
| :--- | :--- | :--- |
| **Client Storefront** | Renters / Corporate Travelers | Browse curated luxury fleet, search by city/brand/category/radius (`$geoNear`), choose Self-Drive or Chauffeur trips, pay via Razorpay, submit Driving License KYC, download invoices, track refunds & live notifications, leave verified reviews. |
| **Partner (Vendor) Workspace** | Fleet Owners / Dealerships | List vehicles with multi-image Cloudinary uploads, manage booking approvals, assign chauffeurs (`PUT /bookings/:id/driver`), log pickup/return odometer inspections & extra-km charges, manage blackout dates & revenue analytics. |
| **Admin Command Center** | Platform Operations | Approve/suspend vendors & customer KYC, moderate fleet listings before they go live, manage VIP concierge requests, monitor 11 real-time aggregation KPIs. |

### Live Deployments
- **Frontend (Vercel)**: [https://luxoria-iota.vercel.app](https://luxoria-iota.vercel.app)
- **Backend API (Render)**: [https://luxoria-cfc8.onrender.com](https://luxoria-cfc8.onrender.com)
- **Readiness Probe**: [https://luxoria-cfc8.onrender.com/health](https://luxoria-cfc8.onrender.com/health) *(returns `200` when MongoDB is connected, `503` if disconnected)*

---

## 2. Complete Tech Stack & Tools Used

> **100% Free Infrastructure**: Luxoria intentionally implements caching, idempotency, job outbox retries, circuit breaking, and SSE pub/sub using **Node.js built-ins + MongoDB Atlas** so it runs at **₹0/month** without requiring paid Redis, Kafka, or RabbitMQ servers.

### Frontend (`frontend/`)
- **Core**: React 19, Vite 6, React Router DOM
- **State & Networking**: Redux Toolkit 2 (`authSlice`, `bookingSlice`, `vehicleSlice`, `dashboardSlice`, `vendorSlice`, `adminSlice`, `notificationSlice`, `reviewSlice`, `uiSlice`), Axios with automatic JWT refresh-token queueing & `Idempotency-Key` headers
- **Styling & Motion**: Tailwind CSS v4 (`#0F0F0F` Obsidian, `#C9A75D` Champagne Gold, `#FFFFFF` Crisp White), Framer Motion, Lucide Icons
- **Data & Docs**: Recharts (analytics charts), `jsPDF` (PDF receipts/invoices), native `EventSource` (live SSE notifications)

### Backend (`backend/`)
- **Runtime & Framework**: Node.js (`>=18`, ESM), Express 4
- **Database**: MongoDB Atlas + Mongoose 8 (`maxPoolSize: 10`, Replica Set ACID transactions, `2dsphere` geospatial index, weighted text index, TTL auto-expiry indexes)
- **Auth & Security**: `jsonwebtoken` (15m Access + 7d HTTP-Only Refresh JWTs), `bcryptjs` (cost 12), SHA-256 6-digit Email OTP MFA, `passport` + `passport-google-oauth20`, `helmet`, `cors`, `hpp`, `express-mongo-sanitize`, `express-rate-limit`, `joi`
- **Payments**: `razorpay` SDK (Server-side INR order creation, HMAC-SHA256 signature & webhook verification, automated tiered refunds)
- **Media CDN**: `multer` (5 MB memory buffer) + `streamifier` + `cloudinary` v2 (WebP transcoding)
- **Email Cascade**: Brevo HTTPS API → Resend HTTPS API → Dev Internal Relay → Nodemailer SMTP
- **Testing**: Built-in Node.js test runner (`node --test`) — zero extra dev dependencies

---

## 3. High-Level Design (HLD)

### 3.1 System Architecture & Request Flow

```mermaid
flowchart TB
    Client["Client Browser (React 19 SPA + Redux + EventSource)"]
    Edge["Vercel Edge Network (SPA Rewrites + TLS 1.3)"]

    subgraph API["Express 4 Backend Cluster (Render / Node.js ESM)"]
        Sec["Security Perimeter<br/>Helmet · CORS · HPP · MongoSanitize · RateLimiter"]
        Auth["Auth & RBAC<br/>protect · authorize(user/vendor/admin) · Joi validate"]
        Idem["Idempotency Middleware<br/>(Idempotency-Key + 24h TTL)"]
        Core["Domain Services<br/>Booking · Pricing · Refund · Analytics · Email Strategies"]
        CB["Circuit Breaker<br/>(CLOSED -> OPEN -> HALF_OPEN)"]
        Cache["In-Memory TTL Cache-Aside<br/>(/stats · /featured · /analytics)"]
        Bus["EventBus (Observer / Pub-Sub)<br/>Live SSE Push (/notifications/stream)"]
        Worker["Background Reconciliation Worker<br/>(Every 5 min: RefundOutbox + 15m Booking Expiry)"]
    end

    DB[("MongoDB Atlas Replica Set<br/>11 Collections · Transactions · TTL · 2dsphere")]
    RZP["Razorpay Gateway<br/>Orders · Webhooks · Refunds"]
    CLD["Cloudinary v2 CDN<br/>WebP Image Buffers"]
    MAIL["Email Providers<br/>Brevo -> Resend -> SMTP"]

    Client -->|HTTPS REST + SSE| Edge --> Sec --> Auth --> Idem --> Core
    Core <-->|Cache Hit / Invalidate| Cache
    Core -->|Emit Event| Bus -->|SSE Push| Client
    Core <-->|ACID Transactions| DB
    Core -->|Stream Upload| CLD
    Core -->|Strategy Fallback| MAIL
    Core --> CB -->|HMAC-SHA256| RZP
    RZP -->|Async Webhook| Sec
    Worker <-->|Poll & Retry| DB
    Worker --> CB
```

### 3.2 End-to-End Booking, Payment & Refund Sequence

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API as Express API + Idempotency
    participant DB as MongoDB (ACID Tx)
    participant RZP as Razorpay API + CircuitBreaker
    participant Worker as Reconciliation Worker

    User->>API: POST /api/bookings (Idempotency-Key)
    API->>DB: Start Transaction -> Check Overlap (+2h Buffer) -> Create Booking (pending)
    DB-->>API: Booking Created (LUX-...)
    API-->>User: 201 Created + fareBreakdown

    User->>API: POST /api/payments/create-order (Idempotency-Key)
    API->>RZP: Create INR Order (USD->INR * 100 paise)
    RZP-->>API: razorpayOrderId
    API-->>User: Order Details

    User->>API: POST /api/payments/verify (HMAC Signature)
    API->>DB: Transaction -> Payment=captured + Booking=confirmed
    API-->>User: 200 OK (Confirmed)

    Note over User,Worker: If User or Operator Cancels Later
    User->>API: PUT /api/bookings/:id/cancel
    API->>API: Calculate Tiered Refund (100% / 50% / 25% / 0% + 100% Deposit)
    API->>RZP: Initiate Refund (via CircuitBreaker)
    alt Razorpay Fails
        API->>DB: Save job in RefundOutbox (status: pending)
        Worker->>DB: Poll every 5m
        Worker->>RZP: Retry Refund with Exponential Backoff
    end
```

### 3.3 HLD Concepts Implemented (Where & Why)

| HLD Concept | Implementation | Why It Exists |
| :--- | :--- | :--- |
| **ACID Transactions & Concurrency** | `backend/src/utils/transaction.js`, `bookingController.js`, `paymentController.js` | Prevents two users from booking the same vehicle on overlapping dates at the same millisecond, and keeps `Payment` + `Booking` updates atomic. |
| **Idempotency Keys** | `backend/src/middleware/idempotency.js`, `models/IdempotencyKey.js` (24h TTL) | Prevents duplicate bookings or duplicate Razorpay orders if a user's network lags and retries `POST /bookings` or `POST /payments/create-order`. |
| **Outbox Pattern & Background Worker** | `models/RefundOutbox.js`, `services/refundService.js`, `workers/reconciliationWorker.js` | If Razorpay is down during cancellation, the refund is saved in `RefundOutbox` and retried every 5m with exponential backoff (`5m → 10m → 20m → 40m`, max 5 attempts). Also auto-cancels unpaid `pending` bookings after 15 mins. |
| **Circuit Breaker** | `backend/src/utils/circuitBreaker.js`, `services/paymentService.js` | Opens after 5 consecutive Razorpay failures (`CLOSED → OPEN` for 30s) so the server fails fast instead of piling up hanging requests, then probes in `HALF_OPEN`. |
| **Cache-Aside + Invalidation** | `backend/src/utils/cache.js`, `vehicleController.js`, `analyticsService.js` | Caches `/vehicles/featured` (5m), `/vehicles/stats` (5m), and `/admin/analytics` (3m) so 6–11 heavy MongoDB aggregations don't run on every page load; invalidates on writes. |
| **Cursor-Based Pagination** | `backend/src/utils/apiFeatures.js` (`?cursor=<id>`) | Supports `O(1)` `_id < cursor` pagination with `limit + 1` lookahead alongside backward-compatible offset pagination (`page`/`limit`). |
| **Real-Time SSE + Pub/Sub** | `backend/src/utils/eventBus.js`, `notificationController.js`, `NotificationBell.jsx` | Streams live booking, KYC, and driver notifications over persistent HTTP Server-Sent Events (`GET /api/notifications/stream`). |
| **Fail-Closed Webhooks & Deep Health** | `paymentController.js` (`handleWebhook`), `app.js` (`/health`) | Rejects unsigned webhooks (`401`) and verifies `req.rawBody` HMAC-SHA256; `/health` checks `mongoose.connection.readyState === 1` (`200` vs `503`). |

---

## 4. Low-Level Design (LLD)

### 4.1 Booking Finite State Machine (FSM)

Enforced in `bookingController.js` (`BOOKING_TRANSITIONS`) so invalid status jumps (e.g., `cancelled → confirmed`) are rejected with `400 Bad Request`:

```mermaid
stateDiagram-v2
    [*] --> pending : POST /api/bookings
    pending --> confirmed : Payment Verified / Webhook
    pending --> cancelled : User Cancel or 15m Timeout Worker
    confirmed --> active : Vehicle Handover (Inspection)
    confirmed --> cancelled : Cancel (+ Tiered Refund)
    active --> completed : Vehicle Return (Extra-Km / Late Fee)
    active --> cancelled : Emergency Cancel (+ Deposit Refund)
    completed --> [*]
    cancelled --> [*]
```

### 4.2 Design Patterns & Clean Code Architecture

- **Strategy Pattern (SOLID Open/Closed Principle)**:
  - **Email Delivery** (`backend/src/services/emailService.js`): Pluggable strategies (`BrevoEmailStrategy`, `ResendEmailStrategy`, `DevRelayEmailStrategy`, `SmtpEmailStrategy`) implementing `isAvailable()` & `send()`.
  - **Tiered Refund Policy** (`backend/src/services/refundService.js`):
    - Operator (`vendor` / `admin`) cancellation: **100% full refund** regardless of timing.
    - Customer cancellation (**security deposit is always 100% refunded**):
      - `> 48 hours` before pickup → **100% rental** + 100% deposit
      - `24–48 hours` before pickup → **50% rental** + 100% deposit
      - `2–24 hours` before pickup → **25% rental** + 100% deposit
      - `< 2 hours` or `active` trip → **0% rental** + 100% deposit
- **Pricing Engine** (`backend/src/services/pricingService.js`): Server-side calculation of hourly vs. daily base fare, `+15%` unlimited-km package, multi-day loyalty discounts (`5%` for 3–6 days, `10%` for 7+ days), chauffeur fee, GST (`5%` chauffeur / `18%` self-drive when `ENABLE_GST=true`), and self-drive security deposit.
- **Observer Pattern** (`backend/src/utils/eventBus.js`): Decouples notification persistence from live SSE stream delivery.
- **Dual-Token Rotation & Reuse Detection** (`authController.js`, `authService.js`): Atomic `findOneAndUpdate` rotates 7-day refresh tokens; if an already-rotated token is reused, all active sessions for that user are wiped.

---

## 5. Database Schema & ER Diagram

Luxoria uses **11 Mongoose models** in `backend/src/models/`:

```mermaid
erDiagram
    User ||--o{ Vehicle : "lists (vendor)"
    User ||--o{ Booking : "books / fulfills"
    User ||--o{ Review : "writes"
    User ||--o{ Wishlist : "saves"
    User ||--o{ Notification : "receives"
    User ||--o{ ConciergeRequest : "submits"
    User ||--o{ IdempotencyKey : "owns"

    Vehicle ||--o{ Booking : "reserved in"
    Vehicle ||--o{ Review : "rated by"
    Vehicle ||--o{ Wishlist : "bookmarked in"

    Booking ||--o| Payment : "paid via"
    Booking ||--o{ RefundOutbox : "retries refund"
    Payment ||--o{ RefundOutbox : "tracks refund"
```

| Model | Key Indexes & Special Features |
| :--- | :--- |
| `User` | Unique `email`, sparse `googleId`, `bcrypt` (12 rounds), SHA-256 OTP + lockout, `kyc` (DL, expiry, status), `gstin`. |
| `Vehicle` | `2dsphere` coordinates, weighted text index, compound indexes, `pricePerHour`, `turnaroundBufferHours`, `securityDeposit`, `compliance`. |
| `Booking` | Unique `LUX-...` ID, UTC-normalized dates, `tripType`, `deliveryMode`, `kmPackage`, `fareBreakdown`, `assignedDriver`, `inspection`, `refund`. |
| `Payment` | Unique `razorpayOrderId`, sparse `razorpayPaymentId`, HMAC signature & refund audit fields. |
| `Review` | Partial unique index `{ user, booking }` (`isActive: true`); `post('save')` recalculates `Vehicle.rating`. |
| `Notification` | `{ recipient, isRead }` index + **90-day TTL** auto-deletion. |
| `IdempotencyKey` | Unique `{ user, route, key }` + **24-hour TTL** auto-deletion. |
| `RefundOutbox` | `{ status, nextRetryAt }` index for exponential backoff refund retries. |
| `Wishlist` | Unique `{ user, vehicle }` compound index. |
| `ConciergeRequest` | Unique `CR-...` ID, priority & status tracking. |
| `Newsletter` | Unique lowercase `email` subscription list. |

---

## 6. REST API Reference

| Domain | Endpoints |
| :--- | :--- |
| **Auth** (`/api/auth`) | `POST /register`, `POST /login`, `POST /vendor/login`, `POST /admin/login`, `POST /verify-otp`, `POST /resend-otp`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `PUT /reset-password/:token`, `GET /google`, `GET /google/callback`, `GET /me` |
| **Users & KYC** (`/api/users`) | `GET /me`, `PUT /me`, `PUT /me/kyc`, `PUT /me/avatar`, `PUT /me/avatar-url`, `DELETE /me/avatar`, `PUT /me/password` |
| **Vehicles** (`/api/vehicles`) | `GET /` *(supports `?cursor=`, `?lat=&lng=&radiusKm=`, filters)*, `GET /featured`, `GET /stats`, `GET /vendor`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `POST /:id/images`, `DELETE /:id/images/:imageId` |
| **Bookings** (`/api/bookings`) | `POST /` *(Idempotency + Tx)*, `GET /`, `GET /my`, `GET /vendor`, `GET /:id`, `PUT /:id/status` *(FSM)*, `PUT /:id/driver`, `PUT /:id/inspection`, `PUT /:id/cancel` *(Tiered Refund)* |
| **Payments** (`/api/payments`) | `POST /create-order` *(Idempotency)*, `POST /verify` *(Tx)*, `POST /webhook` *(Strict HMAC)*, `GET /:bookingId` |
| **Notifications** (`/api/notifications`) | `GET /stream` *(SSE)*, `GET /`, `PUT /read-all`, `PUT /:id/read`, `DELETE /`, `DELETE /:id` |
| **Reviews & Wishlist** | `GET /api/reviews/:vehicleId`, `POST /api/reviews/:vehicleId`, `PUT/DELETE /api/reviews/:id`, `GET/POST/DELETE /api/wishlist` |
| **Admin** (`/api/admin`) | `GET /users`, `PUT /users/:id/status`, `PUT /users/:id/kyc`, `GET /vendors`, `PUT /vendors/:id/approve`, `GET /vehicles`, `PUT /vehicles/:id/approve`, `DELETE /vehicles/:id`, `GET /bookings`, `GET /analytics`, `GET /concierge`, `PUT /concierge/:id/status` |
| **Health & Contact** | `GET /health`, `GET /api/health`, `GET /api/health/test-email` *(Admin)*, `POST /api/contact`, `POST /api/contact/vendor`, `POST /api/contact/support-ticket`, `POST /api/newsletter/subscribe` |

---

## 7. Local Setup & Testing

### Prerequisites
- Node.js `>= 18`
- MongoDB Atlas URI (or local MongoDB)
- Copy `backend/.env.example` to `backend/.env` and configure your keys.

### Install & Run
```bash
# 1. Install all dependencies
npm run install:all

# 2. Seed sample luxury fleet (optional)
npm run seed

# 3. Start backend (http://localhost:5000) & frontend (http://localhost:5173)
npm run dev:backend
npm run dev:frontend
```

### Run Tests & Production Build
```bash
# Backend unit & integration suite (Node built-in test runner, 9 suites)
npm test --prefix backend

# Frontend production build
npm run build:frontend
```

---

<div align="center">

**Built with Node.js, Express, MongoDB, React 19 & Tailwind CSS v4** · MIT License

</div>
