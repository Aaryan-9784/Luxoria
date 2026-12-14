import Joi from 'joi';

export const createBookingSchema = {
  body: Joi.object({
    vehicleId: Joi.string().required(),
    startDate: Joi.date().iso().required(),
    endDate: Joi.date().iso().min(Joi.ref('startDate')).required(),
    pickupDateTime: Joi.date().iso().optional(),
    dropoffDateTime: Joi.date().iso().min(Joi.ref('pickupDateTime')).optional(),
    tripType: Joi.string().valid('self_drive', 'chauffeur', 'airport_transfer', 'outstation', 'one_way').default('self_drive'),
    deliveryMode: Joi.string().valid('hub_pickup', 'doorstep', 'airport').default('hub_pickup'),
    kmPackage: Joi.string().valid('limited', 'unlimited').default('limited'),
    pickupLocation: Joi.string().trim().allow('', null).optional(),
    dropoffLocation: Joi.string().trim().allow('', null).optional(),
    notes: Joi.string().max(500).allow('', null).optional(),
  }),
};

export const cancelBookingSchema = {
  body: Joi.object({
    cancellationReason: Joi.string().max(500).optional(),
  }),
};

export const assignDriverSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100).required(),
    phone: Joi.string().pattern(/^[+]?[\d\s-]{10,15}$/).required(),
    licenseNumber: Joi.string().trim().min(5).max(30).required(),
  }),
};

export const inspectionSchema = {
  body: Joi.object({
    startOdometer: Joi.number().min(0).optional(),
    endOdometer: Joi.number().min(0).optional(),
    lateFee: Joi.number().min(0).optional(),
    damageDeduction: Joi.number().min(0).optional(),
    handoverPhotos: Joi.array().items(Joi.string().uri()).optional(),
    returnPhotos: Joi.array().items(Joi.string().uri()).optional(),
  }),
};
