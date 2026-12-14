import { Router } from 'express';
import {
  getUsers, updateUserStatus, verifyUserKyc, getVendors, approveVendor,
  getAllVehicles, approveVehicle, deleteAdminVehicle, getAllBookings, getAnalytics,
  getConciergeRequests, updateConciergeStatus
} from '../controllers/adminController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('admin'));

router.get('/users', getUsers);
router.put('/users/:id/status', updateUserStatus);
router.put('/users/:id/kyc', verifyUserKyc);
router.get('/vendors', getVendors);
router.put('/vendors/:id/approve', approveVendor);
router.get('/vehicles', getAllVehicles);
router.put('/vehicles/:id/approve', approveVehicle);
router.delete('/vehicles/:id', deleteAdminVehicle);
router.get('/bookings', getAllBookings);
router.get('/analytics', getAnalytics);

// Concierge routes
router.get('/concierge', getConciergeRequests);
router.put('/concierge/:id/status', updateConciergeStatus);

export default router;
