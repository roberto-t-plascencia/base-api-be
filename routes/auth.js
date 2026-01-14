import express from 'express';
import {
  register,
  login,
  logout,
  getRegistrationStatus,
  sendCode,
  verifyCode
} from '../controllers/authController.js';
import {
  registerRules,
  loginRules,
  sendCodeRules,
  verifyCodeRules
} from '../validators/authValidators.js';
import handleValidation from '../middleware/handleValidation.js';

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Operations related to Authentication
 */

/**
 * @swagger
 * /auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Register a new user
 *     description: Create a new user account with email and password
 */
router.post('/register', registerRules, handleValidation, register);

/**
 * @swagger
 * /auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Login a user
 *     description: Authenticate user with email and password
 */
router.post('/login', loginRules, handleValidation, login);

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: Logout a user
 *     description: End the user session
 */
router.post('/logout', logout);

/**
 * @swagger
 * /auth/registration/status:
 *   get:
 *     tags: [Auth]
 *     summary: Check if an email is already registered
 */
router.get('/registration/status', getRegistrationStatus);

/**
 * @swagger
 * /auth/send-code:
 *   post:
 *     tags: [Auth]
 *     summary: Send a verification or reset code to the user's email
 */
router.post('/send-code', sendCodeRules, handleValidation, sendCode);

/**
 * @swagger
 * /auth/verify-code:
 *   post:
 *     tags: [Auth]
 *     summary: Verify a code sent to the user
 */
router.post('/verify-code', verifyCodeRules, handleValidation, verifyCode);

export default router;
