import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';

import app from '../src/app.js';
import cache from '../src/utils/cache.js';
import ApiFeatures from '../src/utils/apiFeatures.js';
import CircuitBreaker from '../src/utils/circuitBreaker.js';
import { emitNotification } from '../src/utils/eventBus.js';
import { runInTransaction } from '../src/utils/transaction.js';
import { calculateBookingFare } from '../src/services/pricingService.js';
import { calculateTieredRefund, processOrQueueRefund } from '../src/services/refundService.js';
import emailService from '../src/services/emailService.js';
import { idempotency } from '../src/middleware/idempotency.js';
import { processRefundOutbox, expireStaleBookings } from '../src/workers/reconciliationWorker.js';
import { createBooking, updateBookingStatus, assignDriver, recordInspection } from '../src/controllers/bookingController.js';
import { addBlockedDates, removeBlockedDates } from '../src/controllers/vehicleController.js';
import Vehicle from '../src/models/Vehicle.js';
import { createOrder } from '../src/controllers/paymentController.js';
import { streamNotifications } from '../src/controllers/notificationController.js';
import { submitKyc } from '../src/controllers/userController.js';
import { verifyUserKyc } from '../src/controllers/adminController.js';
import IdempotencyKey from '../src/models/IdempotencyKey.js';
import RefundOutbox from '../src/models/RefundOutbox.js';
import Booking from '../src/models/Booking.js';
import Payment from '../src/models/Payment.js';
import User from '../src/models/User.js';
import Notification from '../src/models/Notification.js';
import razorpayInstance from '../src/config/razorpay.js';

process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret';

const reqHttp = (port, method, path, body = null, headers = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method, headers: { 'Content-Type': 'application/json', ...headers } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data || '{}') });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });

describe('Luxoria Backend Suite', () => {
  let server;
  let port;

  after(() => {
    if (server) server.close();
  });

  it('HTTP: /health returns 503 when DB disconnected & /api/health/test-email requires auth', async () => {
    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    port = server.address().port;

    const health = await reqHttp(port, 'GET', '/health');
    assert.equal(health.status, 503);
    assert.equal(health.body.database, 'disconnected');

    const testEmail = await reqHttp(port, 'GET', '/api/health/test-email?to=a@b.com');
    assert.equal(testEmail.status, 401);
  });

  it('Security: Razorpay webhook rejects missing (401) and invalid (400) signatures', async () => {
    const r1 = await reqHttp(port, 'POST', '/api/payments/webhook', { event: 'payment.captured' });
    const r2 = await reqHttp(
      port,
      'POST',
      '/api/payments/webhook',
      { event: 'payment.captured' },
      { 'x-razorpay-signature': 'invalid_sig' }
    );
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 400);
  });

  it('Pricing Engine: Daily discount + self-drive deposit & hourly chauffeur unlimited-km', () => {
    const v1 = { pricePerDay: 1000, securityDeposit: 500, chauffeurFeePerDay: 200 };
    const f1 = calculateBookingFare({ vehicle: v1, totalDays: 7, tripType: 'self_drive', kmPackage: 'limited' });
    assert.equal(f1.baseFare, 7000);
    assert.equal(f1.discount, 700);
    assert.equal(f1.securityDeposit, 500);
    assert.equal(f1.grandTotal, 6800);

    const v2 = { pricePerDay: 1000, pricePerHour: 150, securityDeposit: 500, chauffeurFeePerDay: 200 };
    const f2 = calculateBookingFare({
      vehicle: v2,
      totalDays: 1,
      totalHours: 4,
      isHourly: true,
      tripType: 'chauffeur',
      kmPackage: 'unlimited',
    });
    assert.equal(f2.baseFare, 690);
    assert.equal(f2.chauffeurFee, 200);
    assert.equal(f2.securityDeposit, 0);
    assert.equal(f2.grandTotal, 890);
  });

  it('Refund Policy: 4 customer slabs + 100% deposit + 100% operator cancellation', () => {
    const r1 = calculateTieredRefund({ startDate: new Date(Date.now() + 72 * 3600 * 1000), paidAmount: 12000, securityDeposit: 2000 });
    const r2 = calculateTieredRefund({ startDate: new Date(Date.now() + 30 * 3600 * 1000), paidAmount: 12000, securityDeposit: 2000 });
    const r3 = calculateTieredRefund({ startDate: new Date(Date.now() + 10 * 3600 * 1000), paidAmount: 12000, securityDeposit: 2000 });
    const r4 = calculateTieredRefund({ startDate: new Date(Date.now() + 1 * 3600 * 1000), paidAmount: 12000, securityDeposit: 2000 });
    const rOp = calculateTieredRefund({
      startDate: new Date(Date.now() + 1 * 3600 * 1000),
      paidAmount: 12000,
      securityDeposit: 2000,
      cancelledByRole: 'vendor',
    });

    assert.equal(r1.amount, 12000);
    assert.equal(r2.amount, 7000);
    assert.equal(r3.amount, 4500);
    assert.equal(r4.amount, 2000);
    assert.equal(rOp.amount, 12000);
  });

  it('Booking State Machine: Blocks invalid status transitions', async () => {
    const orig = Booking.findById;
    Booking.findById = async () => ({ _id: 'b1', vendor: 'v1', status: 'cancelled', save: async () => {} });
    const err = await new Promise((resolve) =>
      updateBookingStatus(
        { params: { id: 'b1' }, body: { status: 'confirmed' }, user: { _id: 'v1', role: 'vendor' } },
        {},
        resolve
      )
    );
    Booking.findById = orig;
    assert.equal(err.statusCode, 400);
    assert.match(err.message, /Invalid booking status transition/);
  });

  it('Idempotency Middleware: Replays cached response on duplicate key', async () => {
    const store = new Map();
    const oF = IdempotencyKey.findOne;
    const oC = IdempotencyKey.create;
    IdempotencyKey.findOne = (q) => ({ lean: async () => store.get(q.key) || null });
    IdempotencyKey.create = async (d) => {
      store.set(d.key, d);
      return d;
    };

    let calls = 0;
    const mkRes = () => ({
      statusCode: 200,
      body: null,
      status(c) {
        this.statusCode = c;
        return this;
      },
      json(b) {
        this.body = b;
        return this;
      },
    });
    const req = { headers: { 'idempotency-key': 'idem-test-1' }, user: { _id: 'u1' }, baseUrl: '/api/bookings', path: '/' };
    const r1 = mkRes();
    await idempotency(req, r1, () => {
      calls++;
      r1.status(201).json({ ok: true, c: calls });
    });
    await new Promise((r) => setTimeout(r, 10));
    const r2 = mkRes();
    await idempotency(req, r2, () => {
      calls++;
      r2.status(201).json({ ok: true, c: calls });
    });

    IdempotencyKey.findOne = oF;
    IdempotencyKey.create = oC;
    assert.equal(calls, 1);
    assert.deepEqual(r2.body, { ok: true, c: 1 });
  });

  it('Outbox & Reconciliation Worker: Retries refunds & expires stale pending bookings', async () => {
    const oCreate = RefundOutbox.create;
    RefundOutbox.create = async (d) => d;
    const booking = { _id: 'b1', startDate: new Date(Date.now() + 72 * 3600 * 1000), refund: {}, save: async () => {} };
    const queued = await processOrQueueRefund(booking, { _id: 'p1', razorpayPaymentId: 'pay_1', amount: 5000 });
    RefundOutbox.create = oCreate;
    assert.equal(queued.queued, true);
    assert.equal(booking.refund.status, 'pending');

    const oFind = RefundOutbox.find;
    const oPay = Payment.findByIdAndUpdate;
    const oRef = razorpayInstance.payments.refund;
    const oUpd = Booking.updateMany;
    const job = { _id: 'j1', payment: 'p1', razorpayPaymentId: 'pay_1', amount: 5000, status: 'pending', attempts: 1, save: async () => {} };
    RefundOutbox.find = () => ({ limit: async () => [job] });
    Payment.findByIdAndUpdate = async () => ({});
    razorpayInstance.payments.refund = async () => ({ id: 'rfnd_ok' });
    Booking.updateMany = async () => ({ modifiedCount: 2 });

    const rRes = await processRefundOutbox();
    const bRes = await expireStaleBookings();
    RefundOutbox.find = oFind;
    Payment.findByIdAndUpdate = oPay;
    razorpayInstance.payments.refund = oRef;
    Booking.updateMany = oUpd;
    assert.equal(rRes.processed, 1);
    assert.equal(job.status, 'processed');
    assert.equal(bRes.expiredCount, 2);
  });

  it('Circuit Breaker, Cursor Pagination, Cache, SSE, Email Strategy & Transaction Fallback', async () => {
    const cb = new CircuitBreaker('test', { failureThreshold: 2, resetTimeoutMs: 20 });
    await assert.rejects(() => cb.execute(async () => { throw new Error('e1'); }));
    await assert.rejects(() => cb.execute(async () => { throw new Error('e2'); }));
    assert.equal(cb.state, 'OPEN');
    await assert.rejects(() => cb.execute(async () => 'ok'), (e) => e.code === 'CIRCUIT_OPEN');
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(await cb.execute(async () => 'ok'), 'ok');
    assert.equal(cb.state, 'CLOSED');

    const cursorId = new mongoose.Types.ObjectId().toString();
    const chain = { find() { return this; }, sort() { return this; }, limit() { return this; }, skip() { return this; } };
    const f = new ApiFeatures(chain, { cursor: cursorId, limit: '2' }).paginate();
    const out = f.extractCursorResults([{ _id: '1' }, { _id: '2' }, { _id: '3' }]);
    assert.equal(out.items.length, 2);
    assert.equal(out.pagination.hasNextPage, true);
    assert.equal(out.pagination.nextCursor, '2');

    let cCalls = 0;
    assert.equal(await cache.getOrSet('t:k', 60, async () => ++cCalls), 1);
    assert.equal(await cache.getOrSet('t:k', 60, async () => ++cCalls), 1);
    cache.invalidatePrefix('t:');
    assert.equal(await cache.getOrSet('t:k', 60, async () => ++cCalls), 2);

    const chunks = [];
    let closeCb;
    await streamNotifications(
      { user: { _id: 'u9' }, on(e, c) { if (e === 'close') closeCb = c; } },
      { setHeader() {}, flushHeaders() {}, write(c) { chunks.push(c); } },
      () => {}
    );
    emitNotification('u9', { title: 'Ping' });
    closeCb();
    assert.ok(chunks.some((c) => c.includes('Ping')));

    const origStrategies = [...emailService.strategies];
    emailService.strategies = [
      { isAvailable: () => true, send: async () => { throw new Error('down'); } },
      { isAvailable: () => true, send: async () => ({ success: true, provider: 'mock' }) },
    ];
    const mailRes = await emailService.sendEmail({ email: 'a@b.com', subject: 's', html: '<p>x</p>' });
    emailService.strategies = origStrategies;
    assert.equal(mailRes.provider, 'mock');

    const oStart = mongoose.startSession;
    mongoose.startSession = async () => ({
      withTransaction: async () => {
        const e = new Error('replica set');
        e.code = 20;
        throw e;
      },
      endSession: async () => {},
    });
    assert.equal(await runInTransaction(async (s) => (s === null ? 'fallback' : 'session')), 'fallback');
    mongoose.startSession = oStart;
  });

  it('Driver Dispatch, Trip Inspection & KYC Workflow', async () => {
    const oFind = Booking.findById;
    const oNotif = Notification.create;
    const oUserUpd = User.findByIdAndUpdate;
    Notification.create = async (d) => d;

    const b1 = { _id: 'b1', bookingId: 'LUX-1', vendor: 'v1', user: 'u1', status: 'confirmed', save: async () => {} };
    Booking.findById = async () => b1;
    let driverResp;
    await new Promise((resolve, reject) =>
      assignDriver(
        { params: { id: 'b1' }, body: { name: 'Ramesh', phone: '+919876543210', licenseNumber: 'MH01-12345' }, user: { _id: 'v1', role: 'vendor' } },
        { status() { return this; }, json(b) { driverResp = b; resolve(); } },
        reject
      )
    );
    assert.equal(driverResp.data.booking.assignedDriver.name, 'Ramesh');

    const b2 = {
      _id: 'b2',
      vendor: 'v1',
      totalDays: 2,
      kmPackage: 'limited',
      vehicle: { includedKmPerDay: 250, extraKmRate: 20 },
      inspection: {},
      save: async () => {},
    };
    Booking.findById = () => ({ populate: async () => b2 });
    let inspResp;
    await new Promise((resolve, reject) =>
      recordInspection(
        { params: { id: 'b2' }, body: { startOdometer: 1000, endOdometer: 1600, lateFee: 500 }, user: { _id: 'v1', role: 'vendor' } },
        { status() { return this; }, json(b) { inspResp = b; resolve(); } },
        reject
      )
    );
    assert.equal(inspResp.data.booking.inspection.extraKmCharge, 2000);

    User.findByIdAndUpdate = async (id, u) => ({ _id: id, kyc: u.$set });
    let kycRes;
    await new Promise((resolve, reject) =>
      submitKyc(
        { user: { _id: 'u1' }, body: { drivingLicenseNumber: 'GJ01-998877', dlExpiry: '2030-01-01' } },
        { status() { return this; }, json(b) { kycRes = b; resolve(); } },
        reject
      )
    );
    assert.equal(kycRes.data.user.kyc['kyc.status'], 'pending');

    let adminKycRes;
    await new Promise((resolve, reject) =>
      verifyUserKyc(
        { params: { id: 'u1' }, body: { status: 'verified' } },
        { status() { return this; }, json(b) { adminKycRes = b; resolve(); } },
        reject
      )
    );
    assert.equal(adminKycRes.data.user.kyc['kyc.status'], 'verified');

    Booking.findById = oFind;
    Notification.create = oNotif;
    User.findByIdAndUpdate = oUserUpd;
  });

  it('Payment Order Cap: Caps $15,000/day high-ticket orders at 500000 INR to avoid Razorpay 400', async () => {
    const oBookFind = Booking.findById;
    const oPayFind = Payment.findOne;
    const oPayCreate = Payment.create;
    const oOrdCreate = razorpayInstance.orders.create;

    Booking.findById = () => ({
      populate: async () => ({
        _id: 'b_high',
        bookingId: 'LUX-HIGH',
        user: 'u1',
        status: 'pending',
        totalAmount: 15000, // 15000 * 95.22 = 1428300 INR > 500000 INR
        vehicle: { name: 'Bugatti Mistral' },
      }),
    });
    Payment.findOne = async () => null;
    Payment.create = async (d) => d;
    let capturedPaise = 0;
    razorpayInstance.orders.create = async (opts) => {
      capturedPaise = opts.amount;
      return { id: 'order_cap_1', amount: opts.amount, currency: 'INR' };
    };

    let orderResp;
    await new Promise((resolve, reject) =>
      createOrder(
        { body: { bookingId: 'b_high' }, user: { _id: 'u1' } },
        { status() { return this; }, json(b) { orderResp = b; resolve(); } },
        reject
      )
    );

    Booking.findById = oBookFind;
    Payment.findOne = oPayFind;
    Payment.create = oPayCreate;
    razorpayInstance.orders.create = oOrdCreate;

    assert.equal(capturedPaise, 500000 * 100);
    assert.equal(orderResp.data.isPartialAdvance, true);
    assert.ok(orderResp.data.fullAmountInr > 500000);
  });

  it('Blocked Dates: Host can block/unblock dates and createBooking rejects overlapping dates', async () => {
    const oVehFindById = Vehicle.findById;
    const oVehFindOne = Vehicle.findOne;
    const oBookFindOne = Booking.findOne;

    const mockVehicle = {
      _id: 'v_block',
      vendor: 'vendor_1',
      isActive: true,
      status: 'approved',
      availability: 'available',
      supportsSelfDrive: true,
      pricePerDay: 500,
      blockedDates: [],
      save: async () => {},
    };
    mockVehicle.blockedDates.id = (id) => mockVehicle.blockedDates.find((b) => b._id === id);

    Vehicle.findById = async () => mockVehicle;
    Vehicle.findOne = async () => mockVehicle;
    Booking.findOne = async () => null;

    let addResp;
    await new Promise((resolve, reject) =>
      addBlockedDates(
        {
          params: { id: 'v_block' },
          body: { startDate: '2027-03-10', endDate: '2027-03-12', note: 'Service' },
          user: { _id: 'vendor_1', role: 'vendor' },
        },
        { status() { return this; }, json(b) { addResp = b; resolve(); } },
        reject
      )
    );
    assert.equal(addResp.data.blockedDates.length, 1);
    mockVehicle.blockedDates[0]._id = 'blk_1';
    mockVehicle.blockedDates[0].deleteOne = () => {
      mockVehicle.blockedDates.splice(0, 1);
    };

    // Booking overlapping blocked dates must fail with 409 Conflict
    let bookingErr;
    await new Promise((resolve) =>
      createBooking(
        {
          body: { vehicleId: 'v_block', startDate: '2027-03-11', endDate: '2027-03-13' },
          user: { _id: 'user_1' },
        },
        { status() { return this; }, json() { resolve(); } },
        (err) => { bookingErr = err; resolve(); }
      )
    );
    assert.equal(bookingErr.statusCode, 409);
    assert.ok(bookingErr.message.includes('Service'));

    // Removing the block clears blockedDates
    let delResp;
    await new Promise((resolve, reject) =>
      removeBlockedDates(
        { params: { id: 'v_block', blockId: 'blk_1' }, user: { _id: 'vendor_1', role: 'vendor' } },
        { status() { return this; }, json(b) { delResp = b; resolve(); } },
        reject
      )
    );
    assert.equal(delResp.data.blockedDates.length, 0);

    Vehicle.findById = oVehFindById;
    Vehicle.findOne = oVehFindOne;
    Booking.findOne = oBookFindOne;
  });
});
