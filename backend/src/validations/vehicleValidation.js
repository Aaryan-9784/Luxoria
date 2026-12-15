import Joi from 'joi';

export const createVehicleSchema = {
  body: Joi.object({
    name: Joi.string().trim().max(150).required(),
    brand: Joi.string().trim().required(),
    model: Joi.string().trim().optional(),
    year: Joi.number().integer().min(1990).max(new Date().getFullYear() + 1).optional(),
    category: Joi.string().valid('sedan', 'suv', 'sports', 'luxury', 'convertible', 'limousine', 'electric').required(),
    transmission: Joi.string().valid('automatic', 'manual').default('automatic'),
    fuelType: Joi.string().valid('petrol', 'diesel', 'electric', 'hybrid').default('petrol'),
    seats: Joi.number().integer().min(1).max(20).default(4),
    pricePerDay: Joi.number().positive().required(),
    pricePerHour: Joi.number().min(0).optional(),
    includedKmPerDay: Joi.number().min(0).optional(),
    extraKmRate: Joi.number().min(0).optional(),
    securityDeposit: Joi.number().min(0).optional(),
    turnaroundBufferHours: Joi.number().min(0).max(24).optional(),
    supportsSelfDrive: Joi.boolean().optional(),
    supportsChauffeur: Joi.boolean().optional(),
    chauffeurFeePerDay: Joi.number().min(0).optional(),
    compliance: Joi.object({
      registrationNumber: Joi.string().trim().optional(),
      insuranceExpiry: Joi.date().iso().optional(),
      pucExpiry: Joi.date().iso().optional(),
      permitType: Joi.string().valid('commercial', 'private', 'all_india').optional(),
    }).optional(),
    features: Joi.array().items(Joi.string().trim()).optional(),
    description: Joi.string().max(2000).optional(),
    horsepower: Joi.string().trim().optional(),
    topSpeed: Joi.string().trim().optional(),
    engine: Joi.string().trim().optional(),
    location: Joi.object({
      city: Joi.string().trim().optional(),
      state: Joi.string().trim().optional(),
      address: Joi.string().trim().optional(),
      coordinates: Joi.array().items(Joi.number()).length(2).optional(),
    }).optional(),
  }),
};

export const updateVehicleSchema = {
  body: Joi.object({
    name: Joi.string().trim().max(150).optional(),
    brand: Joi.string().trim().optional(),
    model: Joi.string().trim().optional(),
    year: Joi.number().integer().min(1990).max(new Date().getFullYear() + 1).optional(),
    category: Joi.string().valid('sedan', 'suv', 'sports', 'luxury', 'convertible', 'limousine', 'electric').optional(),
    transmission: Joi.string().valid('automatic', 'manual').optional(),
    fuelType: Joi.string().valid('petrol', 'diesel', 'electric', 'hybrid').optional(),
    seats: Joi.number().integer().min(1).max(20).optional(),
    pricePerDay: Joi.number().positive().optional(),
    features: Joi.array().items(Joi.string().trim()).optional(),
    description: Joi.string().max(2000).optional(),
    horsepower: Joi.string().trim().optional(),
    topSpeed: Joi.string().trim().optional(),
    engine: Joi.string().trim().optional(),
    location: Joi.object({
      city: Joi.string().trim().optional(),
      state: Joi.string().trim().optional(),
      address: Joi.string().trim().optional(),
      coordinates: Joi.array().items(Joi.number()).length(2).optional(),
    }).optional(),
    availability: Joi.string().valid('available', 'booked', 'maintenance').optional(),
    // Allow image URL objects submitted from the wizard step 3
    images: Joi.array().items(
      Joi.object({
        url: Joi.string().uri().required(),
        publicId: Joi.string().required(),
      })
    ).optional(),
  }),
};

export const addBlockedDatesSchema = {
  body: Joi.object({
    startDate: Joi.date().iso().required(),
    endDate: Joi.date().iso().min(Joi.ref('startDate')).required(),
    note: Joi.string().trim().max(200).allow('').optional(),
  }),
};
