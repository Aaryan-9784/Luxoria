import { Router } from 'express';
import {
  createBooking, getBookings, getMyBookings, getVendorBookings,
  getBooking, updateBookingStatus, cancelBooking, assignDriver, recordInspection,
} from '../controllers/bookingController.js';
import { protect, authorize } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { idempotency } from '../middleware/idempotency.js';
import {
  createBookingSchema,
  cancelBookingSchema,
  assignDriverSchema,
  inspectionSchema,
} from '../validations/bookingValidation.js';

const router = Router();

router.use(protect);

router.get('/', getBookings);
router.post('/', authorize('user', 'vendor', 'admin'), idempotency, validate(createBookingSchema), createBooking);
router.get('/my', authorize('user', 'vendor', 'admin'), getMyBookings);
router.get('/vendor', authorize('vendor', 'admin'), getVendorBookings);
router.get('/:id', getBooking);
router.put('/:id/status', authorize('vendor', 'admin'), updateBookingStatus);
router.put('/:id/driver', authorize('vendor', 'admin'), validate(assignDriverSchema), assignDriver);
router.put('/:id/inspection', authorize('vendor', 'admin'), validate(inspectionSchema), recordInspection);
router.put('/:id/cancel', authorize('user', 'vendor', 'admin'), validate(cancelBookingSchema), cancelBooking);

export default router;
