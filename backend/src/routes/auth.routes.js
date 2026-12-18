import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { authRateLimiter } from '../middleware/rateLimit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  bootstrapSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  updateMeSchema,
} from '../validators/auth.validator.js';

const router = Router();

router.get('/setup-status', authController.getSetupStatus);

router.post(
  '/bootstrap',
  authRateLimiter,
  validate({ body: bootstrapSchema }),
  authController.bootstrapAdmin
);

router.post(
  '/login',
  authRateLimiter,
  validate({ body: loginSchema }),
  authController.login
);

router.post(
  '/forgot-password',
  authRateLimiter,
  validate({ body: forgotPasswordSchema }),
  authController.forgotPassword
);

router.post(
  '/reset-password',
  authRateLimiter,
  validate({ body: resetPasswordSchema }),
  authController.resetPassword
);

router.post('/logout', authController.logout);

router.get('/me', requireAuth, authController.getMe);

router.patch(
  '/me',
  requireAuth,
  validate({ body: updateMeSchema }),
  authController.updateMe
);

router.post(
  '/change-password',
  authRateLimiter,
  requireAuth,
  validate({ body: changePasswordSchema }),
  authController.changePassword
);

export default router;
