import express from 'express';
import {
  // Existing authenticated routes
  getIssuerProfile,
  updateIssuerProfile,
  updateOnboardingProgress,
  //createDeal,
  //getIssuerDeals,
  //updateDeal,
  //getDealInterests,
  //getIssuerDashboard,
  uploadDocuments,
  updateDocumentVisibility,
  // New public/admin routes
  //getAllIssuers,
  getIssuerById,
  //getIssuerByCompanyId,
  //searchIssuers,
  //getIssuerCount,
  //getDistinctValues
} from '../controllers/issuerController.js';
import protect from '../middleware/auth.js';

const router = express.Router();

// ==========================================
// PUBLIC ROUTES - SPECIFIC PATHS ONLY (No auth required)
// ==========================================
// These must come BEFORE any /:id routes and BEFORE protect middleware
/*router.get('/search', searchIssuers);                             // GET /api/issuer/search?q=capital
router.get('/count', getIssuerCount);                             // GET /api/issuer/count
router.get('/distinct/:field', getDistinctValues);                // GET /api/issuer/distinct/sector
router.get('/company/:companyId', getIssuerByCompanyId);          // GET /api/issuer/company/hf-capital

// List all issuers (with query params for filtering)
router.get('/', getAllIssuers);                                   // GET /api/issuer
*/
// ==========================================
// AUTHENTICATED ROUTES (Require auth)
// ==========================================
// Apply protect middleware to all routes below this line
router.use(protect);

// Profile management
router.get('/profile', getIssuerProfile);                         // GET /api/issuer/profile
router.put('/profile', updateIssuerProfile);                      // PUT /api/issuer/profile
router.put('/onboarding', updateOnboardingProgress);              // PUT /api/issuer/onboarding

// Document management
router.post('/documents', uploadDocuments);                       // POST /api/issuer/documents
router.put('/documents/visibility', updateDocumentVisibility);    // PUT /api/issuer/documents/visibility
/*
// Deal management
router.post('/deals', createDeal);                                // POST /api/issuer/deals
router.get('/deals', getIssuerDeals);                             // GET /api/issuer/deals
router.put('/deals/:dealId', updateDeal);                         // PUT /api/issuer/deals/:dealId
router.get('/deals/:dealId/interests', getDealInterests);         // GET /api/issuer/deals/:dealId/interests

// Dashboard
router.get('/dashboard', getIssuerDashboard);                     // GET /api/issuer/dashboard
*/
// ==========================================
// GENERIC ROUTE - MUST BE LAST!
// ==========================================
// This catches any /:id that didn't match the specific routes above
// Note: This is AFTER protect middleware, so requires authentication
router.get('/:id', getIssuerById);                                // GET /api/issuer/507f1f77bcf86cd799439011

export default router;
