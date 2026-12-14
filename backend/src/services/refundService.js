import * as paymentService from './paymentService.js';
import RefundOutbox from '../models/RefundOutbox.js';
import { convertUsdToInr } from '../utils/currency.js';

/**
 * Compute real-world tiered refund amount:
 * - Operator (vendor/admin) cancellation: 100% full refund
 * - Customer cancellation (security deposit is always 100% refunded):
 *   - > 48 hours before pickup: 100% rental + 100% deposit
 *   - 24–48 hours before pickup: 50% rental + 100% deposit
 *   - 2–24 hours before pickup: 25% rental + 100% deposit
 *   - < 2 hours before pickup or active trip: 0% rental + 100% deposit
 */
export const calculateTieredRefund = (
  startDateOrOptions,
  legacyPaidAmount,
  { securityDeposit = 0, cancelledByRole = 'user', bookingStatus = 'confirmed' } = {}
) => {
  let pickupTime;
  let paidAmount;
  let deposit = securityDeposit;
  let role = cancelledByRole;
  let status = bookingStatus;

  if (startDateOrOptions && typeof startDateOrOptions === 'object' && !(startDateOrOptions instanceof Date)) {
    pickupTime = startDateOrOptions.pickupDateTime || startDateOrOptions.startDate;
    paidAmount = Number(startDateOrOptions.paidAmount || 0);
    deposit = Number(startDateOrOptions.securityDeposit || 0);
    role = startDateOrOptions.cancelledByRole || 'user';
    status = startDateOrOptions.bookingStatus || 'confirmed';
  } else {
    pickupTime = startDateOrOptions;
    paidAmount = Number(legacyPaidAmount || 0);
  }

  const clampedDeposit = Math.min(paidAmount, Math.max(0, deposit));
  const rentalPaid = Math.max(0, paidAmount - clampedDeposit);

  if (role === 'vendor' || role === 'admin') {
    return {
      percentage: 100,
      amount: paidAmount,
      rentalRefund: rentalPaid,
      depositRefund: clampedDeposit,
      policyApplied: 'operator_cancellation_100',
    };
  }

  if (status === 'active') {
    return {
      percentage: 0,
      amount: clampedDeposit,
      rentalRefund: 0,
      depositRefund: clampedDeposit,
      policyApplied: 'active_trip_deposit_only',
    };
  }

  const hoursUntilStart = (new Date(pickupTime).getTime() - Date.now()) / (1000 * 60 * 60);

  let percentage = 0;
  let policyApplied = 'lt_2h_0';

  if (hoursUntilStart > 48) {
    percentage = 100;
    policyApplied = 'gt_48h_100';
  } else if (hoursUntilStart >= 24) {
    percentage = 50;
    policyApplied = '24_to_48h_50';
  } else if (hoursUntilStart >= 2) {
    percentage = 25;
    policyApplied = '2_to_24h_25';
  }

  const rentalRefund = Math.round((rentalPaid * percentage) / 100);
  const amount = rentalRefund + clampedDeposit;

  return {
    percentage,
    amount,
    rentalRefund,
    depositRefund: clampedDeposit,
    policyApplied,
  };
};

/**
 * Execute Razorpay refund immediately, or persist to RefundOutbox for retry on transient failure.
 * Also updates booking.refund metadata so clients see exact refund status.
 */
export const processOrQueueRefund = async (
  booking,
  payment,
  { cancelledByRole = 'user', previousStatus = 'confirmed' } = {}
) => {
  if (!payment || !payment.razorpayPaymentId) {
    return { refunded: false, reason: 'no_captured_payment' };
  }

  const depositInInr = booking.fareBreakdown?.securityDeposit
    ? convertUsdToInr(booking.fareBreakdown.securityDeposit)
    : 0;

  const { percentage, amount, policyApplied } = calculateTieredRefund({
    startDate: booking.startDate,
    pickupDateTime: booking.pickupDateTime,
    paidAmount: payment.amount,
    securityDeposit: depositInInr,
    cancelledByRole,
    bookingStatus: previousStatus,
  });

  if (amount <= 0) {
    if (typeof booking.save === 'function') {
      booking.refund = {
        status: 'non_refundable',
        percentage,
        amount: 0,
        policyApplied,
        processedAt: new Date(),
      };
      await booking.save();
    }
    return { refunded: false, percentage, amount: 0, policyApplied, reason: 'non_refundable_window' };
  }

  try {
    const refund = await paymentService.initiateRefund(payment.razorpayPaymentId, amount);
    payment.status = 'refunded';
    payment.refundId = refund.id;
    payment.refundAmount = amount;
    await payment.save();

    if (typeof booking.save === 'function') {
      booking.refund = {
        status: amount >= payment.amount ? 'processed' : 'partial',
        percentage,
        amount,
        policyApplied,
        processedAt: new Date(),
      };
      await booking.save();
    }

    return { refunded: true, percentage, amount, policyApplied, refundId: refund.id };
  } catch (err) {
    console.error('Auto-refund failed, queueing in RefundOutbox:', err.message);
    await RefundOutbox.create({
      booking: booking._id,
      payment: payment._id,
      razorpayPaymentId: payment.razorpayPaymentId,
      amount,
      status: 'pending',
      attempts: 1,
      lastError: err.message,
      nextRetryAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    if (typeof booking.save === 'function') {
      booking.refund = {
        status: 'pending',
        percentage,
        amount,
        policyApplied,
      };
      await booking.save();
    }

    return { refunded: false, queued: true, percentage, amount, policyApplied };
  }
};
