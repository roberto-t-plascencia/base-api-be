import express from 'express';
import {
  // Existing authenticated routes
  getAllocatorProfile,
  updateAllocatorProfile,
  updateOnboardingProgress,
  /*expressInterestInDeal,
  addToDealFlow,
  getMatchingDeals,
  getAllocatorDashboard,*/
  // New public/admin routes
  //getAllAllocators,
  getAllocatorById,
 /* getAllocatorByAllocatorId,
  searchAllocators,
  getAllocatorCount,
  getDistinctValues*/
} from '../controllers/allocatorController.js';
import protect from '../middleware/auth.js';

const router = express.Router();

// ==========================================
// PUBLIC ROUTES - SPECIFIC PATHS ONLY (No auth required)
// ==========================================
// These must come BEFORE any /:id routes and BEFORE protect middleware
/*router.get('/search', searchAllocators);                          // GET /api/allocator/search?q=fund
router.get('/count', getAllocatorCount);                          // GET /api/allocator/count
router.get('/distinct/:field', getDistinctValues);                // GET /api/allocator/distinct/userCategory
router.get('/company/:allocatorId', getAllocatorByAllocatorId);   // GET /api/allocator/company/ut-horizon-fund

// List all allocators (with query params for filtering)
router.get('/', getAllAllocators);                                // GET /api/allocator
*/
// ==========================================
// AUTHENTICATED ROUTES (Require auth)
// ==========================================
// Apply protect middleware to all routes below this line
router.use(protect);

// Profile management
router.get('/profile', getAllocatorProfile);                      // GET /api/allocator/profile
router.put('/profile', updateAllocatorProfile);                   // PUT /api/allocator/profile
router.put('/onboarding', updateOnboardingProgress);              // PUT /api/allocator/onboarding
/*
// Deal interactions
router.post('/deals/:dealId/interest', expressInterestInDeal);    // POST /api/allocator/deals/:dealId/interest
router.post('/deals/:dealId/deal-flow', addToDealFlow);           // POST /api/allocator/deals/:dealId/deal-flow
router.get('/deals/matching', getMatchingDeals);                  // GET /api/allocator/deals/matching

// Dashboard
router.get('/dashboard', getAllocatorDashboard);                  // GET /api/allocator/dashboard
*/
// ==========================================
// GENERIC ROUTE - MUST BE LAST!
// ==========================================
// This catches any /:id that didn't match the specific routes above
// Note: This is AFTER protect middleware, so requires authentication
router.get('/:id', getAllocatorById);                             // GET /api/allocator/507f1f77bcf86cd799439011

export default router;
