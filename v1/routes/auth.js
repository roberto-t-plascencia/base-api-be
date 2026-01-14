// v1/routes/auth.js
import express from "express";
import {
  register,
  updateUserDetails,
  login,
  logout,
  getRegistrationStatus,
  sendCode,
  verifyCode,
  resetPassword,
  changePassword,
  verifyEmail,
  resendVerifyEmail,
} from "../controllers/auth.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/logout", logout);

router.get("/registration-status", getRegistrationStatus);

router.post("/send-code", sendCode);
router.post("/verify-code", verifyCode);
router.post("/update-user-details", updateUserDetails);

router.post("/reset-password", resetPassword);
router.post("/change-password", changePassword);

router.get("/verify-email", verifyEmail); // legacy link verify
router.post("/resend-verify-email", resendVerifyEmail); // legacy resend

// Test token endpoint
router.get('/test-token', async (req, res) => {
  try {
    console.log('🔐 Test token endpoint called');
    
    // Get any user from database or create a test one
    let user = await User.findOne();
    
    if (!user) {
      console.log('No user found, creating test user...');
      // Create a test user if none exists
      user = new User({
        firstName: 'Test',
        lastName: 'User', 
        email: 'test@example.com',
        password: 'test123'
      });
      await user.save();
      console.log('Test user created:', user._id);
    }
    
    const token = jwt.sign(
      { id: user._id }, 
      process.env.SECRET_ACCESS_TOKEN, 
      { expiresIn: '24h' }
    );
    
    console.log('✅ Token generated for user:', user.email);
    
    res.json({ 
      message: 'Test token generated successfully',
      token: token,
      user: { 
        id: user._id, 
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName
      }
    });
  } catch (error) {
    console.error('❌ Test token error:', error);
    res.status(500).json({ message: 'Server error: ' + error.message });
  }
});

export default router;// Add this to v1/routes/auth.js before the export
router.get('/test-simple-token', (req, res) => {
    // Create a simple test token without DB lookup
    const jwt = require('jsonwebtoken');
    const testPayload = {
        id: 'test-user-id',
        email: 'test@example.com',
        role: 'issuer'
    };
    
    const token = jwt.sign(
        testPayload, 
        process.env.SECRET_ACCESS_TOKEN || 'fallback-secret',
        { expiresIn: '1h' }
    );
    
    res.json({ 
        message: 'Simple test token generated',
        token: token,
        user: testPayload
    });
});
// Add this to v1/routes/auth.js before the export
router.get('/test-simple-token', (req, res) => {
    // Create a simple test token without DB lookup
    const jwt = require('jsonwebtoken');
    const testPayload = {
        id: 'test-user-id',
        email: 'test@example.com',
        role: 'issuer'
    };
    
    const token = jwt.sign(
        testPayload, 
        process.env.SECRET_ACCESS_TOKEN || 'fallback-secret',
        { expiresIn: '1h' }
    );
    
    res.json({ 
        message: 'Simple test token generated',
        token: token,
        user: testPayload
    });
});
