import * as paymentService from './paymentService.js';
import RefundOutbox from '../models/RefundOutbox.js';

/**
 * Compute tiered refund amount based on hours remaining before booking startDate:
 * - > 48 hours: 100%
 * - 24–48 hours: 50%
 * - < 24 hours: 0%
 */
export const calculateTieredRefund = (startDate, paidAmount) => {
  const hoursUntilStart = (new Date(startDate).getTime() - Date.now()) / (1000 * 60 * 60);
  if (hoursUntilStart > 48) {
    return { percentage: 100, amount: paidAmount };
  }
  if (hoursUntilStart >= 24) {
    return { percentage: 50, amount: Math.round(paidAmount * 0.5) };
  }
  return { percentage: 0, amount: 0 };
};

/**
 * Execute Razorpay refund immediately, or persist to RefundOutbox for retry on transient failure.
 */
export const processOrQueueRefund = async (booking, payment) => {
  if (!payment || !payment.razorpayPaymentId) {
    return { refunded: false, reason: 'no_captured_payment' };
  }

  const { percentage, amount } = calculateTieredRefund(booking.startDate, payment.amount);
  if (amount <= 0) {
    return { refunded: false, percentage, amount: 0, reason: 'non_refundable_window' };
  }

  try {
    const refund = await paymentService.initiateRefund(payment.razorpayPaymentId, amount);
    payment.status = 'refunded';
    payment.refundId = refund.id;
    payment.refundAmount = amount;
    await payment.save();

    return { refunded: true, percentage, amount, refundId: refund.id };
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

    return { refunded: false, queued: true, percentage, amount };
  }
};
