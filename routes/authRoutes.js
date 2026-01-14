const express = require('express');
const router = express.Router();

const {
  register,
  login,
  logout,
  getRegistrationStatus,
  sendCode,
  verifyCode
} = require('../controllers/authController');   

const {
  registerRules,
  loginRules,
  sendCodeRules,
  verifyCodeRules
} = require('../validators/authValidators');

const handleValidation = require('../middleware/handleValidation');

// Health check
router.get('/ping', (req, res) => res.send('auth ok'));
 
// Registration / login / logout
router.post('/register', registerRules, handleValidation, register);
router.post('/login',    loginRules,    handleValidation, login);
router.post('/logout',   logout);

// Registration status
router.get('/registration/status', getRegistrationStatus);

// ✅ NEW: email verification code endpoints
router.post('/send-code',  sendCodeRules,  handleValidation, sendCode);
router.post('/verify-code', verifyCodeRules, handleValidation, verifyCode);

module.exports = router;
