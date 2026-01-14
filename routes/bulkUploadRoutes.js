// routes/bulkUploader.js
// Routes for bulk data upload and test data generation

import express from 'express';
import {
  bulkUploadIssuers,
  bulkUploadAllocators,
  bulkUploadOfferings,
  bulkUploadDeals,
  bulkUploadTransactions,
  bulkUploadUsers,
  generateTestData,
  generateBlockchainTestData,
  getUploadStatus,
  getSampleData,
  //clearCollections,
  getIndexes,
  dropIndex,
  fixIndexes,
  resyncOfferingsToES,
  resyncIssuersToES,
  resyncAllocatorsToES
} from '../controllers/bulkUploadController.js';

const router = express.Router();

// ==========================================
// BULK UPLOAD ENDPOINTS
// ==========================================
router.post('/issuers', bulkUploadIssuers);
router.post('/allocators', bulkUploadAllocators);
router.post('/offerings', bulkUploadOfferings);
router.post('/deals', bulkUploadDeals);
router.post('/transactions', bulkUploadTransactions);
router.post('/users', bulkUploadUsers);

// ==========================================
// TEST DATA GENERATION
// ==========================================
router.post('/generateTestData', generateTestData);
router.post('/generateBlockchainTestData', generateBlockchainTestData);

// ==========================================
// STATUS & UTILITIES
// ==========================================
router.get('/status', getUploadStatus);
router.get('/sampleData', getSampleData);
//router.delete('/clear', clearCollections);

// ==========================================
// INDEX MANAGEMENT
// ==========================================
router.get('/indexes', getIndexes);
router.delete('/indexes/:collection/:indexName', dropIndex);
router.post('/indexes/fix', fixIndexes);

// ==========================================
// BULK SYNC TO ES
// ==========================================
router.post('/resync-offerings', resyncOfferingsToES);
router.post('/resync-issuers', resyncIssuersToES);
router.post('/resync-allocators', resyncAllocatorsToES);

export default router;
