import Vehicle from '../models/Vehicle.js';
import Booking from '../models/Booking.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiFeatures from '../utils/apiFeatures.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { uploadMultipleToCloudinary, deleteFromCloudinary } from '../services/uploadService.js';
import { UPLOAD } from '../constants/index.js';
import cache from '../utils/cache.js';

const escapeRegex = (str) => String(str).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

/**
 * @desc    Get all vehicles (public, with filters)
 * @route   GET /api/vehicles
 * @access  Public
 */
export const getVehicles = asyncHandler(async (req, res) => {
  const baseFilter = { isActive: true, status: 'approved' };

  // Build filter from query params
  const filter = { ...baseFilter };
  if (req.query.brand) filter.brand = new RegExp(escapeRegex(req.query.brand), 'i');
  if (req.query.category) filter.category = req.query.category;
  if (req.query.transmission) filter.transmission = req.query.transmission;
  if (req.query.fuelType) filter.fuelType = req.query.fuelType;
  if (req.query.city) filter['location.city'] = new RegExp(escapeRegex(req.query.city), 'i');
  if (req.query.minPrice || req.query.maxPrice) {
    filter.pricePerDay = {};
    if (req.query.minPrice) filter.pricePerDay.$gte = Number(req.query.minPrice);
    if (req.query.maxPrice) filter.pricePerDay.$lte = Number(req.query.maxPrice);
  }
  if (req.query.seats) filter.seats = { $gte: Number(req.query.seats) };

  // Geo-location radius search using the 2dsphere index on location.coordinates
  if (req.query.lat !== undefined && req.query.lng !== undefined) {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radiusKm = Math.max(1, Math.min(500, Number(req.query.radiusKm || 25)));
    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      filter['location.coordinates'] = {
        $geoWithin: {
          $centerSphere: [[lng, lat], radiusKm / 6378.1],
        },
      };
    }
  }

  const totalCount = await Vehicle.countDocuments(filter);

  const features = new ApiFeatures(Vehicle.find(filter), req.query)
    .search(['name', 'brand', 'model', 'description'])
    .sort()
    .selectFields()
    .paginate();

  features.totalCount = totalCount;

  const rawVehicles = await features.query.populate('vendor', 'name avatar');
  const { items: vehicles, pagination } = features.extractCursorResults(rawVehicles);

  ApiResponse.paginated(res, vehicles, pagination);
});

/**
 * @desc    Get single vehicle
 * @route   GET /api/vehicles/:id
 * @access  Public
 */
export const getVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findOne({
    _id: req.params.id,
    isActive: true,
  })
    .populate('vendor', 'name avatar phone')
    .populate({
      path: 'reviews',
      match: { isActive: true },
      populate: { path: 'user', select: 'name avatar' },
      options: { sort: { createdAt: -1 }, limit: 10 },
    });

  if (!vehicle) {
    throw ApiError.notFound('Vehicle not found');
  }

  ApiResponse.success(res, { vehicle });
});

/**
 * @desc    Get featured vehicles
 * @route   GET /api/vehicles/featured
 * @access  Public
 */
export const getFeaturedVehicles = asyncHandler(async (req, res) => {
  const vehicles = await cache.getOrSet('vehicles:featured', 300, () =>
    Vehicle.find({
      isActive: true,
      status: 'approved',
    })
      .sort('-rating.average -createdAt')
      .limit(8)
      .populate('vendor', 'name avatar')
      .lean()
  );

  ApiResponse.success(res, { vehicles });
});

/**
 * @desc    Get public platform statistics and metrics directly from database
 * @route   GET /api/vehicles/stats
 * @access  Public
 */
export const getPublicStats = asyncHandler(async (req, res) => {
  const stats = await cache.getOrSet('vehicles:stats', 300, async () => {
    const [totalVehicles, totalClients, totalPartners, totalBookings, brands, categoryAgg] = await Promise.all([
      Vehicle.countDocuments({ isActive: true, status: 'approved' }),
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'vendor' }),
      Booking.countDocuments(),
      Vehicle.distinct('brand', { isActive: true, status: 'approved' }),
      Vehicle.aggregate([
        { $match: { isActive: true, status: 'approved' } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]),
    ]);

    const categoryCounts = {};
    categoryAgg.forEach((c) => {
      if (c._id) categoryCounts[c._id] = c.count;
    });

    return {
      totalVehicles,
      totalBrands: brands.length,
      brands,
      totalClients,
      totalPartners,
      totalBookings,
      categoryCounts,
    };
  });

  ApiResponse.success(res, stats);
});

/**
 * @desc    Get vendor's vehicles
 * @route   GET /api/vehicles/vendor
 * @access  Vendor
 */
export const getVendorVehicles = asyncHandler(async (req, res) => {
  const filter = { isActive: true };
  if (req.user.role !== 'admin' || req.query.vendor) {
    filter.vendor = req.query.vendor || req.user._id;
  }
  if (req.query.status) filter.status = req.query.status;

  const totalCount = await Vehicle.countDocuments(filter);

  const features = new ApiFeatures(Vehicle.find(filter), req.query)
    .sort('-createdAt')
    .paginate();
  
  features.totalCount = totalCount;

  const vehicles = await features.query;

  ApiResponse.paginated(res, vehicles, features.getPagination());
});

/**
 * @desc    Create vehicle (vendor / admin)
 * @route   POST /api/vehicles
 * @access  Vendor / Admin
 */
export const createVehicle = asyncHandler(async (req, res) => {
  if (req.user.role === 'vendor' && !req.user.isVerified) {
    throw ApiError.forbidden('Your vendor account is pending verification by an administrator. You can only list vehicles once verified.');
  }

  req.body.vendor = req.body.vendor || req.user._id;

  const vehicle = await Vehicle.create(req.body);

  ApiResponse.created(res, { vehicle }, 'Vehicle created and submitted for approval');
});

/**
 * @desc    Update vehicle (vendor — owner or admin)
 * @route   PUT /api/vehicles/:id
 * @access  Vendor / Admin
 */
export const updateVehicle = asyncHandler(async (req, res) => {
  let vehicle = await Vehicle.findById(req.params.id);

  if (!vehicle) {
    throw ApiError.notFound('Vehicle not found');
  }

  const isAuthorized = req.user.role === 'admin' || vehicle.vendor.toString() === req.user._id.toString();
  if (!isAuthorized) {
    throw ApiError.forbidden('You can only update your own vehicles');
  }

  vehicle = await Vehicle.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  ApiResponse.success(res, { vehicle }, 'Vehicle updated successfully');
});

/**
 * @desc    Delete vehicle (soft delete)
 * @route   DELETE /api/vehicles/:id
 * @access  Vendor / Admin
 */
export const deleteVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);

  if (!vehicle) {
    throw ApiError.notFound('Vehicle not found');
  }

  const isAuthorized = req.user.role === 'admin' || vehicle.vendor.toString() === req.user._id.toString();
  if (!isAuthorized) {
    throw ApiError.forbidden('You can only delete your own vehicles');
  }

  const activeBookings = await Booking.countDocuments({
    vehicle: req.params.id,
    status: { $in: ['confirmed', 'active'] },
  });

  if (activeBookings > 0) {
    throw ApiError.badRequest('Cannot delete vehicle with active or confirmed bookings. Please complete or cancel them first.');
  }

  vehicle.isActive = false;
  vehicle.availability = 'maintenance';
  await vehicle.save();

  ApiResponse.success(res, null, 'Vehicle deleted successfully');
});

/**
 * @desc    Upload vehicle images
 * @route   POST /api/vehicles/:id/images
 * @access  Vendor / Admin
 */
export const uploadImages = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);

  if (!vehicle) {
    throw ApiError.notFound('Vehicle not found');
  }

  const isAuthorized = req.user.role === 'admin' || vehicle.vendor.toString() === req.user._id.toString();
  if (!isAuthorized) {
    throw ApiError.forbidden('You can only upload images to your own vehicles');
  }

  if (!req.files || req.files.length === 0) {
    throw ApiError.badRequest('Please upload at least one image');
  }

  if (vehicle.images.length + req.files.length > UPLOAD.MAX_FILES) {
    throw ApiError.badRequest(`Maximum ${UPLOAD.MAX_FILES} images allowed per vehicle`);
  }

  const uploadedImages = await uploadMultipleToCloudinary(
    req.files,
    UPLOAD.FOLDERS.VEHICLES
  );

  vehicle.images.push(...uploadedImages);
  await vehicle.save();

  ApiResponse.success(res, { images: vehicle.images }, 'Images uploaded successfully');
});

/**
 * @desc    Delete vehicle image
 * @route   DELETE /api/vehicles/:id/images/:imageId
 * @access  Vendor / Admin
 */
export const deleteImage = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);

  if (!vehicle) {
    throw ApiError.notFound('Vehicle not found');
  }

  const isAuthorized = req.user.role === 'admin' || vehicle.vendor.toString() === req.user._id.toString();
  if (!isAuthorized) {
    throw ApiError.forbidden('You can only delete images from your own vehicles');
  }

  const image = vehicle.images.id(req.params.imageId);

  if (!image) {
    throw ApiError.notFound('Image not found');
  }

  await deleteFromCloudinary(image.publicId);
  image.deleteOne();
  await vehicle.save();

  ApiResponse.success(res, { images: vehicle.images }, 'Image deleted successfully');
});

/**
 * @desc    Add blocked date range to a vehicle (vendor owner or admin)
 * @route   POST /api/vehicles/:id/blocked-dates
 * @access  Vendor / Admin
 */
export const addBlockedDates = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);

  if (!vehicle || !vehicle.isActive) {
    throw ApiError.notFound('Vehicle not found');
  }

  const isAuthorized = req.user.role === 'admin' || vehicle.vendor.toString() === req.user._id.toString();
  if (!isAuthorized) {
    throw ApiError.forbidden('You can only block dates for your own vehicles');
  }

  const startOfDay = new Date(req.body.startDate);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const endOfDay = new Date(req.body.endDate);
  endOfDay.setUTCHours(23, 59, 59, 999);

  if (isNaN(startOfDay.getTime()) || isNaN(endOfDay.getTime()) || endOfDay < startOfDay) {
    throw ApiError.badRequest('Invalid blocked date range');
  }

  const overlappingBooking = await Booking.findOne({
    vehicle: vehicle._id,
    isActive: true,
    status: { $in: ['confirmed', 'active'] },
    startDate: { $lte: endOfDay },
    endDate: { $gte: startOfDay },
  });

  if (overlappingBooking) {
    throw ApiError.conflict('Cannot block dates that already have confirmed or active bookings');
  }

  vehicle.blockedDates.push({
    startDate: startOfDay,
    endDate: endOfDay,
    note: req.body.note?.trim() || 'Maintenance',
  });
  await vehicle.save();

  ApiResponse.created(res, { blockedDates: vehicle.blockedDates, vehicleId: vehicle._id }, 'Blocked dates saved');
});

/**
 * @desc    Remove a blocked date range from a vehicle (vendor owner or admin)
 * @route   DELETE /api/vehicles/:id/blocked-dates/:blockId
 * @access  Vendor / Admin
 */
export const removeBlockedDates = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);

  if (!vehicle || !vehicle.isActive) {
    throw ApiError.notFound('Vehicle not found');
  }

  const isAuthorized = req.user.role === 'admin' || vehicle.vendor.toString() === req.user._id.toString();
  if (!isAuthorized) {
    throw ApiError.forbidden('You can only unblock dates for your own vehicles');
  }

  const block = vehicle.blockedDates.id(req.params.blockId);
  if (!block) {
    throw ApiError.notFound('Blocked date entry not found');
  }

  block.deleteOne();
  await vehicle.save();

  ApiResponse.success(res, { blockedDates: vehicle.blockedDates, vehicleId: vehicle._id }, 'Blocked dates removed');
});
