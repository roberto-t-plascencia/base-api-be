// routes/matchingRoutes.js
import express from 'express';
import { 
  matchIssuersToAllocator,
  matchAllocatorsToIssuer,
  searchIssuersWithCriteria,
  searchAllocatorsWithCriteria,
  checkElasticsearchHealth,
  getMatchingStats,
  searchIssuersWithOffering,
  // Bulk sync endpoints
  bulkSyncIssuersToES,
  bulkSyncAllocatorsToES
} from '../controllers/matchingController.js';

import protect from '../middleware/auth.js';
const router = express.Router();

// ========================================
// PUBLIC ROUTES (no auth required)
// ========================================

/**
 * @route   GET /api/matching/health
 * @desc    Check Elasticsearch health and indices status
 * @access  Public
 */
router.get('/health', checkElasticsearchHealth);

// ========================================
// MATCHING ROUTES
// ========================================

/**
 * @route   POST /api/matching/match-issuers-to-allocator
 * @desc    Match issuers from Elasticsearch to a specific allocator
 * @access  Private
 */
router.post('/match-issuers-to-allocator', matchIssuersToAllocator);

/**
 * @route   POST /api/matching/match-allocators-to-issuer
 * @desc    Match allocators from Elasticsearch to a specific issuer
 * @access  Private
 */
router.post('/match-allocators-to-issuer', matchAllocatorsToIssuer);

/**
 * @route   POST /api/matching/search-issuers
 * @desc    Ad-hoc issuer search with custom criteria
 * @access  Private
 */
router.post('/search-issuers', searchIssuersWithCriteria);

/**
 * @route   POST /api/matching/search-allocators
 * @desc    Ad-hoc allocator search with custom criteria
 * @access  Private
 */
router.post('/search-allocators', searchAllocatorsWithCriteria);

/**
 * @route   GET /api/matching/stats
 * @desc    Get matching statistics
 * @access  Private
 */
router.get('/stats', getMatchingStats);

// ========================================
// PROTECTED ROUTES (auth required)
// ========================================
router.use(protect);

/**
 * @route   GET /api/matching/search-issuers-with-offering
 * @desc    Get issuers that have offerings
 * @access  Private (requires authentication)
 */
router.get('/search-issuers-with-offering', searchIssuersWithOffering);

// ========================================
// BULK SYNC ROUTES (admin operations)
// ========================================

/**
 * @route   POST /api/matching/bulk-sync-issuers
 * @desc    Bulk sync all issuers from MongoDB to Elasticsearch
 * @access  Private (requires authentication)
 * @note    Use for initial sync or after ES index reset
 */
router.post('/bulk-sync-issuers', bulkSyncIssuersToES);

/**
 * @route   POST /api/matching/bulk-sync-allocators
 * @desc    Bulk sync all allocators from MongoDB to Elasticsearch
 * @access  Private (requires authentication)
 * @note    Use for initial sync or after ES index reset
 */
router.post('/bulk-sync-allocators', bulkSyncAllocatorsToES);

export default router;
