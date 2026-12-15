import razorpayInstance from '../config/razorpay.js';
import crypto from 'crypto';
import ApiError from '../utils/ApiError.js';
import CircuitBreaker from '../utils/circuitBreaker.js';

export const razorpayBreaker = new CircuitBreaker('razorpay', {
  failureThreshold: 5,
  resetTimeoutMs: 30000,
});

/**
 * Create a Razorpay order
 */
export const createRazorpayOrder = async (amount, currency = 'INR', receipt) => {
  try {
    const normalizedAmount = Math.max(1, Math.round(Number(amount || 0)));
    const options = {
      amount: normalizedAmount * 100, // Convert to paise
      currency,
      receipt,
      payment_capture: 1, // Auto-capture
    };

    const order = await razorpayBreaker.execute(() => razorpayInstance.orders.create(options));
    return order;
  } catch (error) {
    console.error('Razorpay order creation error:', error);
    if (String(error?.message || '').includes('Razorpay keys missing')) {
      throw new ApiError(503, 'Payment gateway is not configured on server (missing Razorpay keys)');
    }
    if (error?.statusCode === 401) {
      throw new ApiError(502, 'Payment gateway authentication failed — check Razorpay API keys on server');
    }
    const gatewayMsg = error?.error?.description || error?.description;
    if (error?.statusCode === 400 && gatewayMsg) {
      throw ApiError.badRequest(`Payment gateway error: ${gatewayMsg}`);
    }
    throw ApiError.internal(error?.message || 'Failed to create payment order');
  }
};

/**
 * Verify Razorpay payment signature
 */
export const verifyRazorpaySignature = (orderId, paymentId, signature) => {
  const body = `${orderId}|${paymentId}`;
  const expectedSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest('hex');

  return expectedSignature === signature;
};

/**
 * Fetch payment details from Razorpay
 */
export const fetchPaymentDetails = async (paymentId) => {
  try {
    const payment = await razorpayBreaker.execute(() => razorpayInstance.payments.fetch(paymentId));
    return payment;
  } catch (error) {
    console.error('Razorpay fetch payment error:', error);
    throw ApiError.internal('Failed to fetch payment details');
  }
};

/**
 * Initiate refund
 */
export const initiateRefund = async (paymentId, amount) => {
  try {
    const refund = await razorpayBreaker.execute(() =>
      razorpayInstance.payments.refund(paymentId, {
        amount: Math.round(amount * 100),
      })
    );
    return refund;
  } catch (error) {
    console.error('Razorpay refund error:', error);
    throw ApiError.internal('Failed to initiate refund');
  }
};
