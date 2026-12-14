import mongoose from 'mongoose';
import { generateBookingId } from '../utils/generateId.js';

const bookingSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User is required'],
      index: true,
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: [true, 'Vehicle is required'],
      index: true,
    },
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Vendor is required'],
      index: true,
    },
    bookingId: {
      type: String,
      unique: true,
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
    pickupDateTime: {
      type: Date,
    },
    dropoffDateTime: {
      type: Date,
    },
    totalDays: {
      type: Number,
      min: [1, 'Minimum booking is 1 day'],
    },
    totalHours: {
      type: Number,
      min: [1, 'Minimum hourly booking is 1 hour'],
    },
    tripType: {
      type: String,
      enum: ['self_drive', 'chauffeur', 'airport_transfer', 'outstation', 'one_way'],
      default: 'self_drive',
    },
    deliveryMode: {
      type: String,
      enum: ['hub_pickup', 'doorstep', 'airport'],
      default: 'hub_pickup',
    },
    kmPackage: {
      type: String,
      enum: ['limited', 'unlimited'],
      default: 'limited',
    },
    totalAmount: {
      type: Number,
      min: [0, 'Amount cannot be negative'],
    },
    fareBreakdown: {
      baseFare: { type: Number, default: 0 },
      chauffeurFee: { type: Number, default: 0 },
      deliveryFee: { type: Number, default: 0 },
      discount: { type: Number, default: 0 },
      gstRate: { type: Number, default: 0 },
      gstAmount: { type: Number, default: 0 },
      securityDeposit: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 },
    },
    assignedDriver: {
      name: { type: String, trim: true },
      phone: { type: String, trim: true },
      licenseNumber: { type: String, trim: true },
      assignedAt: Date,
    },
    inspection: {
      startOdometer: Number,
      endOdometer: Number,
      extraKmCharge: { type: Number, default: 0 },
      lateFee: { type: Number, default: 0 },
      damageDeduction: { type: Number, default: 0 },
      handoverPhotos: [String],
      returnPhotos: [String],
    },
    refund: {
      status: {
        type: String,
        enum: ['none', 'pending', 'processed', 'partial', 'non_refundable'],
        default: 'none',
      },
      percentage: { type: Number, default: 0 },
      amount: { type: Number, default: 0 },
      policyApplied: String,
      processedAt: Date,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'active', 'completed', 'cancelled'],
      default: 'pending',
    },
    pickupLocation: {
      type: String,
      trim: true,
    },
    dropoffLocation: {
      type: String,
      trim: true,
    },
    notes: {
      type: String,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
    },
    cancellationReason: {
      type: String,
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
bookingSchema.index({ user: 1, status: 1 });
bookingSchema.index({ vendor: 1, status: 1 });
bookingSchema.index({ startDate: 1, endDate: 1 });
// Note: bookingId index is already created by unique:true on the field definition

// Generate booking ID before save
bookingSchema.pre('save', function (next) {
  if (!this.bookingId) {
    this.bookingId = generateBookingId();
  }

  // Calculate total days based on calendar dates (normalized to UTC midnight)
  if (this.startDate && this.endDate) {
    const s = new Date(this.startDate);
    s.setUTCHours(0, 0, 0, 0);
    const e = new Date(this.endDate);
    e.setUTCHours(0, 0, 0, 0);
    const diffTime = Math.abs(e.getTime() - s.getTime());
    // Inclusive calendar days: same-day = 1 day, 1 calendar day apart = 2 days
    this.totalDays = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1);
  }

  next();
});

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;
