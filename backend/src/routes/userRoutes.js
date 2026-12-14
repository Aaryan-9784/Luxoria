import { Router } from 'express';
import { getProfile, updateProfile, updateAvatar, updateAvatarUrl, deleteAvatar, changePassword, submitKyc } from '../controllers/userController.js';
import { protect } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import validate from '../middleware/validate.js';
import { updateProfileSchema, submitKycSchema } from '../validations/userValidation.js';
import { changePasswordSchema } from '../validations/authValidation.js';

const router = Router();

router.use(protect);

router.get('/me', getProfile);
router.put('/me', validate(updateProfileSchema), updateProfile);
router.put('/me/kyc', validate(submitKycSchema), submitKyc);
router.put('/me/avatar', uploadSingle, updateAvatar);
router.put('/me/avatar-url', updateAvatarUrl);
router.delete('/me/avatar', deleteAvatar);
router.put('/me/password', validate(changePasswordSchema), changePassword);

export default router;
