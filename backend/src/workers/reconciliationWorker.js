import Booking from '../models/Booking.js';
import Payment from '../models/Payment.js';
import RefundOutbox from '../models/RefundOutbox.js';
import * as paymentService from '../services/paymentService.js';
import cache from '../utils/cache.js';

const MAX_REFUND_ATTEMPTS = 5;
const PENDING_BOOKING_TTL_MS = 15 * 60 * 1000;
const WORKER_INTERVAL_MS = 5 * 60 * 1000;

let intervalHandle = null;
let isRunning = false;

/**
 * Retry pending refunds stored in RefundOutbox using exponential backoff.
 */
export const processRefundOutbox = async () => {
  const now = new Date();
  const pendingJobs = await RefundOutbox.find({
    status: 'pending',
    nextRetryAt: { $lte: now },
  }).limit(20);

  let processed = 0;
  let failed = 0;

  for (const job of pendingJobs) {
    try {
      const refund = await paymentService.initiateRefund(job.razorpayPaymentId, job.amount);
      job.status = 'processed';
      await job.save();

      await Payment.findByIdAndUpdate(job.payment, {
        status: 'refunded',
        refundId: refund.id,
        refundAmount: job.amount,
      });
      processed++;
    } catch (err) {
      job.attempts += 1;
      job.lastError = err.message;

      if (job.attempts >= MAX_REFUND_ATTEMPTS) {
        job.status = 'failed';
      } else {
        const backoffMs = 5 * 60 * 1000 * Math.pow(2, job.attempts - 1);
        job.nextRetryAt = new Date(Date.now() + backoffMs);
      }
      await job.save();
      failed++;
    }
  }

  return { processed, failed };
};

/**
 * Cancel unpaid pending bookings older than 15 minutes so dates are cleanly released.
 */
export const expireStaleBookings = async () => {
  const cutoff = new Date(Date.now() - PENDING_BOOKING_TTL_MS);
  const result = await Booking.updateMany(
    {
      status: 'pending',
      isActive: true,
      createdAt: { $lt: cutoff },
    },
    {
      $set: {
        status: 'cancelled',
        cancellationReason: 'Payment timeout (15-minute checkout window expired)',
      },
    }
  );

  if (result.modifiedCount > 0) {
    cache.invalidatePrefix('vehicles:stats');
    cache.invalidatePrefix('admin:analytics:');
  }

  return { expiredCount: result.modifiedCount || 0 };
};

export const runReconciliationCycle = async () => {
  if (isRunning) return null;
  isRunning = true;
  try {
    const [refunds, bookings] = await Promise.all([
      processRefundOutbox(),
      expireStaleBookings(),
    ]);
    return { refunds, bookings };
  } catch (err) {
    console.error('[ReconciliationWorker] Cycle error:', err.message);
    return null;
  } finally {
    isRunning = false;
  }
};

export const startReconciliationWorker = (intervalMs = WORKER_INTERVAL_MS) => {
  if (intervalHandle) return intervalHandle;
  intervalHandle = setInterval(runReconciliationCycle, intervalMs);
  if (typeof intervalHandle.unref === 'function') {
    intervalHandle.unref();
  }
  return intervalHandle;
};

export const stopReconciliationWorker = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};
