// controllers/bulkUploadController.js
// COMPLETE PATCHED VERSION - All endpoints with schema fixes applied

import mongoose from 'mongoose';
import Issuer from '../models/Issuer.js';
import Allocator from '../models/Allocator.js';
import Deal from '../models/Deal.js';
import Offering from '../models/Offering.js';
import Transaction from '../models/blockchain/Transaction.js';
import User from '../models/User.js';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  syncOfferingToES,
  syncIssuerToES,
  syncAllocatorToES
} from '../services/elasticsearchSync.js';

// ==========================================
// HELPER: Ensure value is array
// Converts string to [string] for array schema fields
// ==========================================
const ensureArray = (value) => {
  if (value === null || value === undefined) return undefined;
  return Array.isArray(value) ? value : [value];
};

// Helper: delay between batches
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Bulk upload issuers
 * POST /api/bulkUploader/issuers
 * Body: { data: Array<IssuerDocument> }
 */
export const bulkUploadIssuers = async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ 
        success: false,
        error: 'Data must be an array' 
      });
    }

    console.log(`[BulkUpload] Starting upload of ${data.length} issuers...`);
    
    const batchSize = 100;
    let inserted = 0;
    let updated = 0;
    let errors = 0;
    const errorDetails = [];

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      const bulkOps = batch.map(doc => {
        // Migrate companyId → issuerId if needed
        if (doc.companyId && !doc.issuerId) {
          doc.issuerId = doc.companyId;
        }
        if (doc.companyId) {
          delete doc.companyId;
        }
        
        // Ensure userId is set
        if (!doc.userId) {
          doc.userId = new mongoose.Types.ObjectId('000000000000000000000000');
        } else if (typeof doc.userId === 'string') {
          doc.userId = new mongoose.Types.ObjectId(doc.userId);
        }
        
        // FIX: Ensure ALL array fields are arrays (schema expects [String])
        if (doc.sector) doc.sector = ensureArray(doc.sector);
        if (doc.industry) doc.industry = ensureArray(doc.industry);
        if (doc.industries) doc.industries = ensureArray(doc.industries);
        if (doc.investmentInstrument) doc.investmentInstrument = ensureArray(doc.investmentInstrument);
        if (doc.regions) doc.regions = ensureArray(doc.regions);
        if (doc.socialMediaUrls) doc.socialMediaUrls = ensureArray(doc.socialMediaUrls);
        if (doc.dataRoomUrls) doc.dataRoomUrls = ensureArray(doc.dataRoomUrls);
        if (doc.preferredAllocatorCategories) doc.preferredAllocatorCategories = ensureArray(doc.preferredAllocatorCategories);
        if (doc.strategicValueAdd) doc.strategicValueAdd = ensureArray(doc.strategicValueAdd);
        if (doc.esgPriorities) doc.esgPriorities = ensureArray(doc.esgPriorities);
        if (doc.growthStrategy) doc.growthStrategy = ensureArray(doc.growthStrategy);
        if (doc.exitStrategy) doc.exitStrategy = ensureArray(doc.exitStrategy);
        
        return {
          updateOne: {
            filter: { issuerId: doc.issuerId },
            update: { $set: doc },
            upsert: true
          }
        };
      });

      try {
        const result = await Issuer.bulkWrite(bulkOps, { ordered: false });
        inserted += result.upsertedCount || 0;
        updated += result.modifiedCount || 0;
        
        const progress = Math.min(i + batchSize, data.length);
        console.log(`[BulkUpload] Processed ${progress}/${data.length} issuers`);
        
      } catch (err) {
        console.error(`[BulkUpload] Batch error:`, err.message);
        errors += batch.length;
        errorDetails.push({
          batch: Math.floor(i / batchSize) + 1,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      inserted,
      updated,
      errors,
      total: data.length,
      errorDetails: errorDetails.length > 0 ? errorDetails : undefined
    });

  } catch (error) {
    console.error('[BulkUpload] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Bulk upload allocators
 * POST /api/bulkUploader/allocators
 * Body: { data: Array<AllocatorDocument> }
 */
export const bulkUploadAllocators = async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ 
        success: false,
        error: 'Data must be an array' 
      });
    }

    console.log(`[BulkUpload] Starting upload of ${data.length} allocators...`);
    
    const batchSize = 100;
    let inserted = 0;
    let updated = 0;
    let errors = 0;
    const errorDetails = [];

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      const bulkOps = batch.map(doc => {
        if (!doc.userId) {
          doc.userId = new mongoose.Types.ObjectId('000000000000000000000000');
        } else if (typeof doc.userId === 'string') {
          doc.userId = new mongoose.Types.ObjectId(doc.userId);
        }
        
        // FIX: Ensure ALL array fields are arrays (schema expects [String])
        if (doc.sectors) doc.sectors = ensureArray(doc.sectors);
        if (doc.industries) doc.industries = ensureArray(doc.industries);
        if (doc.dealStage) doc.dealStage = ensureArray(doc.dealStage);
        if (doc.investmentInstrument) doc.investmentInstrument = ensureArray(doc.investmentInstrument);
        if (doc.targetAssetClass) doc.targetAssetClass = ensureArray(doc.targetAssetClass);
        if (doc.targetAssetClassSubClass) doc.targetAssetClassSubClass = ensureArray(doc.targetAssetClassSubClass);
        if (doc.regions) doc.regions = ensureArray(doc.regions);
        if (doc.issuerGeographyPreference) doc.issuerGeographyPreference = ensureArray(doc.issuerGeographyPreference);
        if (doc.geographicFocusContinent) doc.geographicFocusContinent = ensureArray(doc.geographicFocusContinent);
        if (doc.geographicFocusCountry) doc.geographicFocusCountry = ensureArray(doc.geographicFocusCountry);
        if (doc.geographicExclusionContinent) doc.geographicExclusionContinent = ensureArray(doc.geographicExclusionContinent);
        if (doc.geographicExclusionCountry) doc.geographicExclusionCountry = ensureArray(doc.geographicExclusionCountry);
        if (doc.targetIndustry) doc.targetIndustry = ensureArray(doc.targetIndustry);
        if (doc.targetSubIndustry) doc.targetSubIndustry = ensureArray(doc.targetSubIndustry);
        if (doc.strategicValueAdd) doc.strategicValueAdd = ensureArray(doc.strategicValueAdd);
        if (doc.esgPriorities) doc.esgPriorities = ensureArray(doc.esgPriorities);
        if (doc.preferredAllocatorCategories) doc.preferredAllocatorCategories = ensureArray(doc.preferredAllocatorCategories);
        if (doc.preferredIssuerCategories) doc.preferredIssuerCategories = ensureArray(doc.preferredIssuerCategories);
        if (doc.minimumGovernanceRequirements) doc.minimumGovernanceRequirements = ensureArray(doc.minimumGovernanceRequirements);
        if (doc.strategicPriorities) doc.strategicPriorities = ensureArray(doc.strategicPriorities);
        if (doc.coinvestmentPreferences) doc.coinvestmentPreferences = ensureArray(doc.coinvestmentPreferences);
        if (doc.trackRecord) doc.trackRecord = ensureArray(doc.trackRecord);
        if (doc.recentExits) doc.recentExits = ensureArray(doc.recentExits);
        if (doc.dataRoomUrls) doc.dataRoomUrls = ensureArray(doc.dataRoomUrls);
        if (doc.reportingFrequency) doc.reportingFrequency = ensureArray(doc.reportingFrequency);
        
        return {
          updateOne: {
            filter: { allocatorId: doc.allocatorId },
            update: { $set: doc },
            upsert: true
          }
        };
      });

      try {
        const result = await Allocator.bulkWrite(bulkOps, { ordered: false });
        inserted += result.upsertedCount || 0;
        updated += result.modifiedCount || 0;
        
        const progress = Math.min(i + batchSize, data.length);
        console.log(`[BulkUpload] Processed ${progress}/${data.length} allocators`);
        
      } catch (err) {
        console.error(`[BulkUpload] Batch error:`, err.message);
        errors += batch.length;
        errorDetails.push({
          batch: Math.floor(i / batchSize) + 1,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      inserted,
      updated,
      errors,
      total: data.length,
      errorDetails: errorDetails.length > 0 ? errorDetails : undefined
    });

  } catch (error) {
    console.error('[BulkUpload] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Bulk upload offerings
 * POST /api/bulkUploader/offerings
 * Body: { data: Array<OfferingDocument> }
 */
export const bulkUploadOfferings = async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ 
        success: false,
        error: 'Data must be an array' 
      });
    }

    console.log(`[BulkUpload] Starting upload of ${data.length} offerings...`);
    
    const batchSize = 50;
    let inserted = 0;
    let updated = 0;
    let errors = 0;
    const errorDetails = [];

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      const bulkOps = batch.map(doc => {
        // Convert string IDs to ObjectId
        if (typeof doc.issuerId === 'string') {
          doc.issuerId = new mongoose.Types.ObjectId(doc.issuerId);
        }
        if (typeof doc._id === 'string') {
          doc._id = new mongoose.Types.ObjectId(doc._id);
        }
        
        // FIX: Ensure array fields are arrays (schema expects [String])
        if (doc.sector) doc.sector = ensureArray(doc.sector);
        if (doc.industry) doc.industry = ensureArray(doc.industry);
        if (doc.geo) doc.geo = ensureArray(doc.geo);
        
        return {
          updateOne: {
            filter: doc._id 
              ? { _id: doc._id }
              : doc.offerID 
                ? { offerID: doc.offerID }
                : { issuerId: doc.issuerId, issuerName: doc.issuerName },
            update: { $set: doc },
            upsert: true
          }
        };
      });

      try {
        const result = await Offering.bulkWrite(bulkOps, { ordered: false });
        inserted += result.upsertedCount || 0;
        updated += result.modifiedCount || 0;
        
        const progress = Math.min(i + batchSize, data.length);
        console.log(`[BulkUpload] Processed ${progress}/${data.length} offerings`);
        
      } catch (err) {
        console.error(`[BulkUpload] Batch error:`, err.message);
        errors += batch.length;
        errorDetails.push({
          batch: Math.floor(i / batchSize) + 1,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      inserted,
      updated,
      errors,
      total: data.length,
      errorDetails: errorDetails.length > 0 ? errorDetails : undefined
    });

  } catch (error) {
    console.error('[BulkUpload] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Bulk upload deals
 * POST /api/bulkUploader/deals
 * Body: { data: Array<DealDocument> }
 */
export const bulkUploadDeals = async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ 
        success: false,
        error: 'Data must be an array' 
      });
    }

    console.log(`[BulkUpload] Starting upload of ${data.length} deals...`);
    
    const batchSize = 50;
    let inserted = 0;
    let updated = 0;
    let errors = 0;
    const errorDetails = [];

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      const bulkOps = batch.map(doc => {
        // Convert string IDs to ObjectId
        if (typeof doc.allocatorId === 'string') {
          doc.allocatorId = new mongoose.Types.ObjectId(doc.allocatorId);
        }
        if (typeof doc.issuerId === 'string') {
          doc.issuerId = new mongoose.Types.ObjectId(doc.issuerId);
        }
        if (typeof doc.offeringId === 'string') {
          doc.offeringId = new mongoose.Types.ObjectId(doc.offeringId);
        }
        if (typeof doc._id === 'string') {
          doc._id = new mongoose.Types.ObjectId(doc._id);
        }
        
        // FIX: Ensure array fields are arrays
        // Note: Deal.sector and Deal.industry are STRINGS, not arrays!
        // Only highlights is an array in Deal schema
        if (doc.highlights) doc.highlights = ensureArray(doc.highlights);
        
        return {
          updateOne: {
            filter: doc._id 
              ? { _id: doc._id }
              : doc.offerID 
                ? { offerID: doc.offerID }
                : { 
                    allocatorId: doc.allocatorId,
                    issuerId: doc.issuerId,
                    companyName: doc.companyName
                  },
            update: { $set: doc },
            upsert: true
          }
        };
      });

      try {
        const result = await Deal.bulkWrite(bulkOps, { ordered: false });
        inserted += result.upsertedCount || 0;
        updated += result.modifiedCount || 0;
        
        const progress = Math.min(i + batchSize, data.length);
        console.log(`[BulkUpload] Processed ${progress}/${data.length} deals`);
        
      } catch (err) {
        console.error(`[BulkUpload] Batch error:`, err.message);
        errors += batch.length;
        errorDetails.push({
          batch: Math.floor(i / batchSize) + 1,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      inserted,
      updated,
      errors,
      total: data.length,
      errorDetails: errorDetails.length > 0 ? errorDetails : undefined
    });

  } catch (error) {
    console.error('[BulkUpload] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Bulk upload transactions
 * POST /api/bulkUploader/transactions
 * Body: { data: Array<TransactionDocument> }
 */
export const bulkUploadTransactions = async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ 
        success: false,
        error: 'Data must be an array' 
      });
    }

    console.log(`[BulkUpload] Starting upload of ${data.length} transactions...`);
    
    const batchSize = 100;
    let inserted = 0;
    let updated = 0;
    let errors = 0;
    const errorDetails = [];

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      const bulkOps = batch.map(doc => {
        // Convert string IDs to ObjectId
        if (typeof doc.dealId === 'string') {
          doc.dealId = new mongoose.Types.ObjectId(doc.dealId);
        }
        if (typeof doc.from === 'string') {
          doc.from = new mongoose.Types.ObjectId(doc.from);
        }
        if (typeof doc.to === 'string') {
          doc.to = new mongoose.Types.ObjectId(doc.to);
        }
        
        return {
          updateOne: {
            filter: { txID: doc.txID },
            update: { $set: doc },
            upsert: true
          }
        };
      });

      try {
        const result = await Transaction.bulkWrite(bulkOps, { ordered: false });
        inserted += result.upsertedCount || 0;
        updated += result.modifiedCount || 0;
        
        const progress = Math.min(i + batchSize, data.length);
        console.log(`[BulkUpload] Processed ${progress}/${data.length} transactions`);
        
      } catch (err) {
        console.error(`[BulkUpload] Batch error:`, err.message);
        errors += batch.length;
        errorDetails.push({
          batch: Math.floor(i / batchSize) + 1,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      inserted,
      updated,
      errors,
      total: data.length,
      errorDetails: errorDetails.length > 0 ? errorDetails : undefined
    });

  } catch (error) {
    console.error('[BulkUpload] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Bulk upload users
 * POST /api/bulkUploader/users
 */
export const bulkUploadUsers = async (req, res) => {
  try {
    const { data } = req.body;
    
    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ 
        success: false,
        error: 'Data must be an array' 
      });
    }

    console.log(`[BulkUpload] Starting upload of ${data.length} users...`);
    
    const defaultPassword = await bcrypt.hash('ChangeMe123!', 10);
    
    const batchSize = 100;
    let inserted = 0;
    let updated = 0;
    let errors = 0;
    const errorDetails = [];

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      const bulkOps = batch.map(doc => {
        const userType = doc.userType || (doc.allocatorId ? 'allocator' : 'issuer');
        
        let email = doc.email || doc.contactEmail;
        if (!email) {
          const identifier = doc.allocatorId || doc.issuerId || 'user';
          email = `${identifier.toLowerCase().replace(/\s+/g, '_')}@alphahub.placeholder`;
        }
        
        const userData = {
          email: email.toLowerCase().trim(),
          password: doc.password || defaultPassword,
          companyName: doc.companyName || '',
          phone: doc.phoneNumber || doc.phone || '',
          userType: userType,
          offline: doc.offlineStatus !== undefined ? doc.offlineStatus : false,
          role: 'user',
          registrationCompleted: doc.registrationCompleted !== undefined ? doc.registrationCompleted : false,
          name: doc.companyName || '',
        };
        
        // Basic profile fields
        if (doc.firstName) userData.firstName = doc.firstName;
        if (doc.lastName) userData.lastName = doc.lastName;
        if (doc.isVerified !== undefined) userData.isVerified = doc.isVerified;
        if (doc.isActive !== undefined) userData.isActive = doc.isActive;
        
        // FIX: Support profile linking (User <-> Issuer/Allocator)
        if (doc.issuerId) {
          userData.issuerId = typeof doc.issuerId === 'string' 
            ? new mongoose.Types.ObjectId(doc.issuerId) 
            : doc.issuerId;
        }
        if (doc.allocatorId) {
          userData.allocatorId = typeof doc.allocatorId === 'string'
            ? new mongoose.Types.ObjectId(doc.allocatorId)
            : doc.allocatorId;
        }
        
        // FIX: Support blockchain enrollment fields
        if (doc.blockchainEnrolled !== undefined) userData.blockchainEnrolled = doc.blockchainEnrolled;
        if (doc.blockchainEnrollmentId) userData.blockchainEnrollmentId = doc.blockchainEnrollmentId;
        if (doc.blockchainRole) userData.blockchainRole = doc.blockchainRole;
        if (doc.enrollmentId) userData.enrollmentId = doc.enrollmentId;
        
        // Support explicit _id
        if (doc._id) userData._id = new mongoose.Types.ObjectId(doc._id);
        
        return {
          updateOne: {
            filter: { email: userData.email },
            update: { $set: userData },
            upsert: true
          }
        };
      });

      try {
        const result = await User.bulkWrite(bulkOps, { ordered: false });
        inserted += result.upsertedCount || 0;
        updated += result.modifiedCount || 0;
        
        const progress = Math.min(i + batchSize, data.length);
        console.log(`[BulkUpload] Processed ${progress}/${data.length} users`);
        
      } catch (err) {
        console.error(`[BulkUpload] Batch error:`, err.message);
        
        if (err.code === 11000) {
          const writeErrors = err.writeErrors || [];
          errors += writeErrors.length;
          updated += batch.length - writeErrors.length;
        } else {
          errors += batch.length;
        }
        
        errorDetails.push({
          batch: Math.floor(i / batchSize) + 1,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      inserted,
      updated,
      errors,
      total: data.length,
      errorDetails: errorDetails.length > 0 ? errorDetails : undefined,
      note: 'Default password: ChangeMe123!'
    });

  } catch (error) {
    console.error('[BulkUpload] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Generate blockchain test data for all 4 endpoints:
 * 
 * 1. ENROLL IDENTITY - Users without enrollmentId
 * 2. TOKENIZE OFFERING - Offerings with isTokenized=true but no blockchainTxID
 * 3. RESERVE TOKENS - Deals with status='funding_closing', isTokenized=true, tokensReserved=0
 * 4. DISTRIBUTE TOKENS - Deals with status='completed', isTokenized=true, tokensReserved>0
 * 
 * POST /api/bulkUploader/generateBlockchainTestData
 */
export const generateBlockchainTestData = async (req, res) => {
  try {
    console.log('[BulkUpload] Generating blockchain test data...');

    const results = {
      users: { created: 0, ids: [] },
      issuers: { created: 0 },
      allocators: { created: 0 },
      offerings: { created: 0, ids: [] },
      deals: { created: 0, ids: {} }
    };

    // Unique timestamp for this run
    const TS = Date.now();
    
    // Default password for all test users - plain text, User model will hash it
    const defaultPassword = 'Password123!';

    // ==========================================
    // 1. CREATE ISSUER USER + PROFILE (properly linked)
    // ==========================================
    console.log('[BulkUpload] Creating issuer user + profile...');
    
    const issuerEmail = `issuer-${TS}@alphahub.test`;
    const issuerUser = await User.create({
      email: issuerEmail,
      password: defaultPassword,
      companyName: 'NeuralFlow AI',
      userType: 'issuer',
      role: 'user',
      isVerified: true,
      isActive: true,
      registrationCompleted: true,
      blockchainEnrolled: false,
    });
    
    // Create issuer profile linked to user
    const issuerProfile = await Issuer.create({
      userId: issuerUser._id,
      issuerId: `ISS-${issuerUser._id.toString().slice(-8)}`,
      companyName: 'NeuralFlow AI',
      contactEmail: issuerEmail,
      aboutUs: 'NeuralFlow AI builds next-generation ML infrastructure for enterprise applications. Our platform reduces ML deployment time by 80%.',
      sector: ['Information Technology'],  // FIX: Array not string!
      industryGroup: 'Software & Services',
      industry: ['Software'],  // FIX: Array not string!
      subIndustry: 'Application Software',
      headquarters: { 
        city: 'San Francisco', 
        state: 'CA', 
        country: 'United States',
        continent: 'North America'
      },
      yearOfIncorporation: 2021,
      companyType: 'C Corporation',
      teamSize: '11-50',
      numberOfEmployees: 45,
      operatingStatus: 'active',
      isActive: true,
      isVerified: true,
      activeOffer: true,
      dealStage: 'Series A',
      dealStatus: 'active',
      targetRaiseAmount: 10000000,
      minimumInvestment: 25000,
      revenueFilterBucket: '1m_5m',
      revenueStage: 'post_revenue',
    });
    
    // CRITICAL: Link user back to issuer profile
    await User.findByIdAndUpdate(issuerUser._id, {
      issuerId: issuerProfile._id
    });
    
    results.users.created++;
    results.issuers.created++;
    results.users.ids.push({
      id: issuerUser._id.toString(),
      email: issuerEmail,
      userType: 'issuer',
      profileId: issuerProfile._id.toString(),
      testPurpose: 'ISSUER_FOR_TOKENIZATION'
    });
    console.log(`[BulkUpload] Created issuer: ${issuerEmail}`);

    // ==========================================
    // 2. CREATE ALLOCATOR USER + PROFILE (matching preferences)
    // ==========================================
    console.log('[BulkUpload] Creating allocator user + profile...');
    
    const allocatorEmail = `allocator-${TS}@alphahub.test`;
    const allocatorUser = await User.create({
      email: allocatorEmail,
      password: defaultPassword,
      companyName: 'Pacific Ventures Capital',
      userType: 'allocator',
      role: 'user',
      isVerified: true,
      isActive: true,
      registrationCompleted: true,
      blockchainEnrolled: false,
    });
    
    // Create allocator profile with MATCHING preferences
    const allocatorProfile = await Allocator.create({
      userId: allocatorUser._id,
      allocatorId: `ALC-${allocatorUser._id.toString().slice(-8)}`,
      companyName: 'Pacific Ventures Capital',
      contactEmail: allocatorEmail,
      aboutUs: 'Pacific Ventures is a leading VC firm focused on early-stage technology companies with strong product-market fit.',
      userCategory: 'Venture Capital Firms',
      sectors: ['Information Technology', 'Healthcare', 'Financials'],  // FIX: Array
      industries: ['Software', 'HealthTech', 'FinTech'],  // FIX: Array
      dealStage: ['Seed Funding', 'Series A', 'Series B/C'],  // FIX: Array
      investmentInstrument: ['Equity', 'SAFE', 'Convertible'],  // FIX: Array
      headquarters: {
        city: 'San Francisco',
        country: 'United States'
      },
      aum: 250000000,
      dryPowder: 75000000,
      investmentTicketSize: {
        min: 100000,
        max: 5000000
      },
      investmentHorizon: 'Medium (3-7 yrs)',
      geographicFocusCountry: ['United States', 'Canada'],  // FIX: Array
      activelyInvesting: true,
      isActive: true,
      isVerified: true,
    });
    
    // CRITICAL: Link user back to allocator profile
    await User.findByIdAndUpdate(allocatorUser._id, {
      allocatorId: allocatorProfile._id
    });
    
    results.users.created++;
    results.allocators.created++;
    results.users.ids.push({
      id: allocatorUser._id.toString(),
      email: allocatorEmail,
      userType: 'allocator',
      profileId: allocatorProfile._id.toString(),
      testPurpose: 'ALLOCATOR_FOR_DEAL'
    });
    console.log(`[BulkUpload] Created allocator: ${allocatorEmail}`);

    // ==========================================
    // 3. CREATE OFFERING (ready for tokenization)
    // ==========================================
    console.log('[BulkUpload] Creating offering...');
    
    const offering = await Offering.create({
      issuerId: issuerUser._id,
      status: 'active',
      instrumentType: 'common_shares',
      issuerName: 'NeuralFlow AI',
      companyName: 'NeuralFlow AI',
      description: 'Series A funding round for ML infrastructure platform serving Fortune 500 companies.',
      sector: ['Information Technology'],  // FIX: Array
      industry: ['Software'],  // FIX: Array
      totalRaiseAmount: '10000000',
      minimumInvestment: '25000',
      valuation: 50000000,
      round_size: 10000000,
      min_investment: 25000,
      isTokenized: false,
      tokenSymbol: 'NFLOW',
      totalTokens: 100000,
      pricePerToken: 100,
      tokensAvailable: 100000,
      tokensSold: 0,
      isActive: true,
    });
    
    results.offerings.created++;
    results.offerings.ids.push({
      id: offering._id.toString(),
      purpose: 'TOKENIZE_OFFERING',
      note: 'Ready for tokenization - call POST /api/blockchain/offerings/:id/tokenize'
    });
    console.log(`[BulkUpload] Created offering: ${offering._id}`);

    // ==========================================
    // 4. CREATE DEAL (funding_closing - ready to complete & tokenize)
    // ==========================================
    console.log('[BulkUpload] Creating deal in funding_closing status...');
    
    const deal = await Deal.create({
      allocatorId: allocatorUser._id,
      issuerId: issuerUser._id,
      offeringId: offering._id,
      status: 'funding_closing',
      companyName: 'NeuralFlow AI',
      description: 'Series A funding round for ML infrastructure platform',
      sector: 'Information Technology',  // Deal.sector is String, not array
      industry: 'Software',  // Deal.industry is String, not array
      hqLocation: 'San Francisco, CA, USA',
      committedAmount: 500000,
      currentCommitment: 500000,
      totalRaiseAmount: 10000000,
      targetRaiseAmount: 10000000,
      minimumInvestment: 25000,
      valuationPreMoney: 50000000,
      grossMargin: 78,
      investmentType: 'Equity',
      roundStage: 'Series A',
      matchPercent: 87,
      alphaIqScore: 85,
      isTokenized: true,
      tokenSymbol: 'NFLOW',
      totalTokens: 5000,
      pricePerToken: 100,
      tokensReserved: 0,
      isActive: true,
      fundraisingDeadline: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    });
    
    results.deals.created++;
    results.deals.ids.tokenizeDeal = {
      id: deal._id.toString(),
      purpose: 'COMPLETE_AND_TOKENIZE',
      status: 'funding_closing',
      note: 'Login as issuer, go to Deals, find this deal, complete it to trigger tokenization'
    };
    console.log(`[BulkUpload] Created deal: ${deal._id}`);

    // ==========================================
    // SUMMARY
    // ==========================================
    console.log('[BulkUpload] Blockchain test data generation complete!');

    res.json({
      success: true,
      message: 'Blockchain test data generated successfully',
      
      credentials: {
        issuer: {
          email: issuerEmail,
          password: 'Password123!',
          userId: issuerUser._id.toString(),
        },
        allocator: {
          email: allocatorEmail,
          password: 'Password123!',
          userId: allocatorUser._id.toString(),
        }
      },
      
      data: {
        issuerUserId: issuerUser._id.toString(),
        issuerProfileId: issuerProfile._id.toString(),
        allocatorUserId: allocatorUser._id.toString(),
        allocatorProfileId: allocatorProfile._id.toString(),
        offeringId: offering._id.toString(),
        dealId: deal._id.toString(),
      },
      
      testFlow: {
        step1: 'Login as issuer: ' + issuerEmail,
        step2: 'Go to Deals → find "NeuralFlow AI"',
        step3: 'Deal is in "funding_closing" status',
        step4: 'Complete deal → Select "Digitize Equity" → Enter units → Click "Initiate Digitization"',
        note: 'Blockchain enrollment will happen automatically on first blockchain action'
      },
      
      apiEndpoints: {
        tokenizeOffering: `POST /api/blockchain/offerings/${offering._id}/tokenize`,
        tokenizeDeal: `POST /api/blockchain/deals/${deal._id}/tokenize`,
        enrollUser: 'POST /api/blockchain/identity/enroll (auto on login)',
      },
      
      results,
    });

  } catch (error) {
    console.error('[BulkUpload] Generate blockchain test data error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
};

/**
 * Generate and load synthetic test data (legacy - general purpose)
 * POST /api/bulkUploader/generateTestData
 */
export const generateTestData = async (req, res) => {
  try {
    const {
      numAllocators = 5,
      numIssuers = 3,
      numDeals = 6
    } = req.body;

    console.log(`[BulkUpload] Generating synthetic test data...`);
    console.log(`[BulkUpload] Config: ${numAllocators} allocators, ${numIssuers} issuers, ${numDeals} deals`);

    const results = {
      allocators: { created: 0, userIds: [] },
      issuers: { created: 0, userIds: [] },
      deals: { created: 0, tokenized: 0 },
      transactions: { created: 0 }
    };

    // Helper functions
    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const randomChoice = (arr) => arr[Math.floor(Math.random() * arr.length)];

    const sectors = ['Information Technology', 'Healthcare', 'Financials', 'Industrials'];
    const dealStages = ['Pre-Seed', 'Seed Funding', 'Series A', 'Series B/C', 'Growth / Late Stage'];
    const investmentTypes = ['Equity', 'Convertible', 'SAFE', 'Debt'];
    const allocatorCompanies = ['Summit Ventures', 'Apex Capital', 'Horizon Group', 'Meridian Fund', 'Zenith Management'];
    const issuerCompanies = ['TechFlow Solutions', 'HealthBridge Medical', 'GreenEnergy Innovations', 'FinanceHub Tech', 'DataStream Analytics'];
    const issuerIndustryGroups = ['Software & Services', 'Pharmaceuticals, Biotechnology & Life Sciences', 'Healthcare Equipment & Services'];

    // Step 1: Create Allocators
    console.log('[BulkUpload] Creating allocators...');
    const allocators = [];
    for (let i = 0; i < numAllocators; i++) {
      const userId = new mongoose.Types.ObjectId();
      const allocator = await Allocator.create({
        userId,
        allocatorId: `ALC-${Date.now()}-${i}`,
        companyName: allocatorCompanies[i % allocatorCompanies.length],
        companyType: 'Limited Liability Company',
        yearOfIncorporation: randomInt(2010, 2022),
        countryOfIncorporation: 'United States',
        headquarters: {
          city: randomChoice(['San Francisco', 'New York', 'Boston', 'Austin']),
          country: 'United States'
        },
        aum: randomInt(50000000, 500000000),
        userCategory: randomChoice(['Venture Capital Firms', 'Private Equity Firms', 'Family Offices']),
        dealStage: [randomChoice(dealStages)],  // Array
        sectors: [randomChoice(sectors)],  // Array
        isActive: true,
        isVerified: true
      });
      
      allocators.push(allocator);
      results.allocators.created++;
      results.allocators.userIds.push(userId.toString());
    }

    // Step 2: Create Issuers
    console.log('[BulkUpload] Creating issuers...');
    const issuers = [];
    for (let i = 0; i < numIssuers; i++) {
      const userId = new mongoose.Types.ObjectId();
      
      const issuer = await Issuer.create({
        userId,
        issuerId: `ISS-${Date.now()}-${randomInt(100000, 999999)}-${i}`,
        companyName: issuerCompanies[i % issuerCompanies.length],
        companyType: randomChoice(['C Corporation', 'Limited Liability Company']),
        yearOfIncorporation: randomInt(2015, 2022),
        countryOfIncorporation: 'United States',
        headquarters: {
          city: randomChoice(['San Francisco', 'New York', 'Boston', 'Seattle']),
          state: randomChoice(['CA', 'NY', 'MA', 'WA']),
          country: 'United States'
        },
        sector: [randomChoice(sectors)],  // FIX: Wrap in array! Schema expects [String]
        industryGroup: randomChoice(issuerIndustryGroups),
        dealStage: randomChoice(dealStages),  // OK: Issuer.dealStage is String, not array
        targetRaiseAmount: randomInt(5000000, 50000000),
        minimumInvestment: randomInt(250000, 2000000),
        isActive: true,
        dealStatus: 'active'
      });
      
      issuers.push(issuer);
      results.issuers.created++;
      results.issuers.userIds.push(userId.toString());
    }

    // Step 3: Create Deals
    console.log('[BulkUpload] Creating deals...');
    const deals = [];
    for (let i = 0; i < numDeals; i++) {
      const issuer = issuers[i % issuers.length];
      const allocator = allocators[i % allocators.length];
      
      const targetRaiseAmount = randomInt(5000000, 30000000);
      const minimumInvestment = randomInt(250000, 2000000);
      
      // First 4 deals are tokenized
      const isTokenized = i < 4;
      const status = isTokenized ? (i < 3 ? 'published' : 'funded') : randomChoice(['screening', 'due_diligence']);
      
      const dealData = {
        allocatorId: allocator._id,
        issuerId: issuer._id,
        offeringId: new mongoose.Types.ObjectId(),
        status,
        companyName: issuer.companyName,
        targetRaiseAmount,
        currentCommitment: 0,
        minimumInvestment,
        alphaIqScore: randomInt(70, 95),
        matchPercent: randomInt(75, 98),
        investmentType: randomChoice(investmentTypes),
        roundStage: randomChoice(dealStages),
        sector: randomChoice(sectors),  // OK: Deal.sector is String, not array
        hqLocation: `${issuer.headquarters.city}, ${issuer.headquarters.state}, USA`,
        isActive: true,
        fundraisingDeadline: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
      };
      
      if (isTokenized) {
        const pricePerToken = randomInt(100, 1000);
        const totalTokens = Math.floor(targetRaiseAmount / (pricePerToken / 100));
        
        dealData.offerID = `offer-${Date.now()}-${i}`;
        dealData.tokenSymbol = issuer.companyName.substring(0, 3).toUpperCase() + randomInt(10, 99);
        dealData.totalTokens = totalTokens;
        dealData.tokensAvailable = totalTokens;
        dealData.tokensSold = 0;
        dealData.pricePerToken = pricePerToken;
        dealData.isTokenized = true;
        
        results.deals.tokenized++;
      }
      
      const deal = await Deal.create(dealData);
      deals.push(deal);
      results.deals.created++;
    }

    console.log('[BulkUpload] Test data generation complete!');

    res.json({
      success: true,
      message: 'Synthetic test data generated successfully',
      results,
      summary: {
        totalAllocators: results.allocators.created,
        totalIssuers: results.issuers.created,
        totalDeals: results.deals.created,
        tokenizedDeals: results.deals.tokenized
      }
    });

  } catch (error) {
    console.error('[BulkUpload] Generate test data error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
};

/**
 * Get bulk upload status
 * GET /api/bulkUploader/status
 */
export const getUploadStatus = async (req, res) => {
  try {
    const [
      issuerCount,
      allocatorCount,
      offeringCount,
      dealCount,
      tokenizedDealCount,
      userCount,
      enrolledUserCount,
      transactionCount
    ] = await Promise.all([
      Issuer.countDocuments({}),
      Allocator.countDocuments({}),
      Offering.countDocuments({}),
      Deal.countDocuments({}),
      Deal.countDocuments({ isTokenized: true }),
      User.countDocuments({}),
      User.countDocuments({ enrollmentId: { $exists: true, $ne: null } }),
      Transaction.countDocuments({})
    ]);
    
    res.json({
      success: true,
      counts: {
        users: {
          total: userCount,
          enrolled: enrolledUserCount,
          notEnrolled: userCount - enrolledUserCount
        },
        issuers: issuerCount,
        allocators: allocatorCount,
        offerings: offeringCount,
        deals: {
          total: dealCount,
          tokenized: tokenizedDealCount
        },
        transactions: transactionCount
      },
      status: dealCount > 0 ? 'ready' : 'empty'
    });
  } catch (error) {
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Get sample data for testing
 * GET /api/bulkUploader/sampleData
 */
export const getSampleData = async (req, res) => {
  try {
    const [
      usersNotEnrolled,
      usersEnrolled,
      offeringsToTokenize,
      offeringsTokenized,
      dealsForReserve,
      dealsForDistribute,
      sampleTransactions
    ] = await Promise.all([
      User.find({ enrollmentId: { $exists: false } }).limit(3).select('_id email userType companyName'),
      User.find({ enrollmentId: { $exists: true } }).limit(3).select('_id email userType companyName enrollmentId'),
      Offering.find({ isTokenized: true, blockchainTxID: { $exists: false } }).limit(3).select('_id issuerName tokenSymbol totalTokens pricePerToken'),
      Offering.find({ isTokenized: true, blockchainTxID: { $exists: true } }).limit(3).select('_id offerID issuerName tokenSymbol'),
      Deal.find({ isTokenized: true, status: 'funding_closing', tokensReserved: 0 }).limit(3).select('_id offerID companyName committedAmount'),
      Deal.find({ isTokenized: true, status: 'completed', tokensReserved: { $gt: 0 } }).limit(3).select('_id offerID companyName tokensReserved'),
      Transaction.find().limit(3).sort({ timestamp: -1 }).select('txID offerID txType amount')
    ]);

    res.json({
      success: true,
      testData: {
        '1_ENROLL_IDENTITY': {
          description: 'Users without enrollmentId - login as these to test enrollment',
          users: usersNotEnrolled
        },
        '2_TOKENIZE_OFFERING': {
          description: 'Offerings with isTokenized=true but no blockchainTxID',
          offerings: offeringsToTokenize
        },
        '3_RESERVE_TOKENS': {
          description: 'Deals with status=funding_closing, isTokenized=true, tokensReserved=0',
          deals: dealsForReserve
        },
        '4_DISTRIBUTE_TOKENS': {
          description: 'Deals with status=completed, isTokenized=true, tokensReserved>0',
          deals: dealsForDistribute
        },
        alreadyProcessed: {
          enrolledUsers: usersEnrolled,
          tokenizedOfferings: offeringsTokenized,
          transactions: sampleTransactions
        }
      },
      note: 'Use these IDs for testing blockchain API endpoints'
    });
  } catch (error) {
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Get all indexes from collections
 * GET /api/bulkUploader/indexes
 */
export const getIndexes = async (req, res) => {
  try {
    console.log('[BulkUpload] Fetching indexes...');
    
    const issuerIndexes = await Issuer.collection.getIndexes();
    const allocatorIndexes = await Allocator.collection.getIndexes();
    const dealIndexes = await Deal.collection.getIndexes();
    const offeringIndexes = await Offering.collection.getIndexes();
    
    res.json({
      success: true,
      indexes: {
        issuers: issuerIndexes,
        allocators: allocatorIndexes,
        deals: dealIndexes,
        offerings: offeringIndexes
      }
    });
  } catch (error) {
    console.error('[BulkUpload] Error fetching indexes:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Drop a specific index
 * DELETE /api/bulkUploader/indexes/:collection/:indexName
 */
export const dropIndex = async (req, res) => {
  try {
    const { collection, indexName } = req.params;
    
    console.log(`[BulkUpload] Dropping index ${indexName} from ${collection}...`);
    
    let result;
    if (collection === 'issuers') {
      result = await Issuer.collection.dropIndex(indexName);
    } else if (collection === 'allocators') {
      result = await Allocator.collection.dropIndex(indexName);
    } else if (collection === 'deals') {
      result = await Deal.collection.dropIndex(indexName);
    } else if (collection === 'offerings') {
      result = await Offering.collection.dropIndex(indexName);
    } else {
      return res.status(400).json({
        success: false,
        error: 'Invalid collection. Must be "issuers", "allocators", "deals", or "offerings"'
      });
    }
    
    console.log(`[BulkUpload] Index ${indexName} dropped successfully`);
    
    res.json({
      success: true,
      message: `Index ${indexName} dropped from ${collection}`,
      result
    });
  } catch (error) {
    console.error('[BulkUpload] Error dropping index:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Auto-fix problematic indexes
 * POST /api/bulkUploader/indexes/fix
 */
export const fixIndexes = async (req, res) => {
  try {
    console.log('[BulkUpload] Auto-fixing indexes...');
    
    const results = {
      issuers: { dropped: [], errors: [] },
      allocators: { dropped: [], errors: [] },
      deals: { dropped: [], errors: [] },
      offerings: { dropped: [], errors: [] }
    };
    
    // Fix issuer indexes
    try {
      const issuerIndexes = await Issuer.collection.getIndexes();
      
      if (issuerIndexes.companyId_1) {
        await Issuer.collection.dropIndex('companyId_1');
        results.issuers.dropped.push('companyId_1');
      }
    } catch (error) {
      results.issuers.errors.push({ error: error.message });
    }
    
    // Fix deal indexes
    try {
      const dealIndexes = await Deal.collection.getIndexes();
      
      if (dealIndexes.companyId_1) {
        await Deal.collection.dropIndex('companyId_1');
        results.deals.dropped.push('companyId_1');
      }
    } catch (error) {
      results.deals.errors.push({ error: error.message });
    }
    
    const totalDropped = Object.values(results).reduce((sum, r) => sum + r.dropped.length, 0);
    const totalErrors = Object.values(results).reduce((sum, r) => sum + r.errors.length, 0);
    
    res.json({
      success: true,
      message: `Fixed indexes: ${totalDropped} dropped, ${totalErrors} errors`,
      results
    });
  } catch (error) {
    console.error('[BulkUpload] Error in fixIndexes:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Resync offerings to Elasticsearch (BATCHED)
 * POST /api/bulkUploader/resync-offerings
 */
export const resyncOfferingsToES = async (req, res) => {
  try {
    const { 
      unsyncedOnly, 
      limit = '100', 
      batchSize = '10',
      delayMs = '500',
      dryRun 
    } = req.query;
    
    const BATCH_SIZE = parseInt(batchSize);
    const DELAY_MS = parseInt(delayMs);
    const LIMIT = parseInt(limit);
    
    console.log('[ES Resync] Starting offering resync...');
    console.log(`  Options: unsyncedOnly=${unsyncedOnly}, limit=${LIMIT}, batchSize=${BATCH_SIZE}, delayMs=${DELAY_MS}`);
    
    let query = { isActive: true };
    if (unsyncedOnly === 'true') {
      query.$or = [
        { esIndexed: false },
        { esIndexed: { $exists: false } },
        { lastSyncedToEs: { $exists: false } }
      ];
    }
    
    const offerings = await Offering.find(query).limit(LIMIT).lean();
    console.log(`[ES Resync] Found ${offerings.length} offerings to process`);
    
    if (dryRun === 'true') {
      return res.json({
        success: true,
        dryRun: true,
        wouldSync: offerings.length,
        offerings: offerings.slice(0, 20).map(o => ({
          _id: o._id,
          issuerName: o.issuerName,
          status: o.status,
          esIndexed: o.esIndexed
        }))
      });
    }
    
    const results = {
      total: offerings.length,
      synced: 0,
      failed: 0,
      skipped: 0,
      errors: []
    };
    
    for (let i = 0; i < offerings.length; i += BATCH_SIZE) {
      const batch = offerings.slice(i, i + BATCH_SIZE);
      const batchNum = Math.floor(i / BATCH_SIZE) + 1;
      const totalBatches = Math.ceil(offerings.length / BATCH_SIZE);
      
      console.log(`[ES Resync] Processing batch ${batchNum}/${totalBatches} (${batch.length} offerings)`);
      
      const batchPromises = batch.map(async (offering) => {
        try {
          const issuer = await Issuer.findOne({ userId: offering.issuerId }).lean();
          
          if (!issuer) {
            return { 
              status: 'skipped', 
              offeringId: offering._id.toString(),
              error: `No issuer found for userId: ${offering.issuerId}`
            };
          }
          
          if (!issuer.issuerId) {
            return { 
              status: 'skipped', 
              offeringId: offering._id.toString(),
              error: `Issuer ${issuer._id} missing issuerId field`
            };
          }
          
          const syncResult = await syncOfferingToES(offering, issuer, { skipIfDisabled: false });
          
          if (syncResult.success) {
            await Offering.updateOne(
              { _id: offering._id },
              { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
            );
            return { status: 'synced', offeringId: offering._id.toString() };
          } else {
            return { 
              status: 'failed', 
              offeringId: offering._id.toString(),
              error: syncResult.error
            };
          }
          
        } catch (err) {
          return { 
            status: 'failed', 
            offeringId: offering._id.toString(),
            error: err.message
          };
        }
      });
      
      const batchResults = await Promise.all(batchPromises);
      
      for (const result of batchResults) {
        if (result.status === 'synced') {
          results.synced++;
        } else if (result.status === 'skipped') {
          results.skipped++;
          results.errors.push({ offeringId: result.offeringId, error: result.error });
        } else {
          results.failed++;
          results.errors.push({ offeringId: result.offeringId, error: result.error });
        }
      }
      
      console.log(`[ES Resync] Batch ${batchNum} complete: ${batchResults.filter(r => r.status === 'synced').length} synced`);
      
      if (i + BATCH_SIZE < offerings.length) {
        await delay(DELAY_MS);
      }
    }
    
    console.log(`[ES Resync] Complete: ${results.synced} synced, ${results.failed} failed, ${results.skipped} skipped`);
    
    res.json({
      success: true,
      results,
      errors: results.errors.slice(0, 20),
      hasMoreErrors: results.errors.length > 20
    });
    
  } catch (error) {
    console.error('[ES Resync] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Resync all issuers to Elasticsearch  
 * POST /api/bulkUploader/resync-issuers
 */
export const resyncIssuersToES = async (req, res) => {
  try {
    const { 
      unsyncedOnly, 
      limit = '100',
      skip = '0',
      dryRun,
      batchSize = '50'
    } = req.query;
    
    const limitNum = Math.min(parseInt(limit) || 100, 500);
    const skipNum = parseInt(skip) || 0;
    const batchSizeNum = Math.min(parseInt(batchSize) || 50, 100);
    
    console.log(`[ES Resync] Starting issuer resync (limit=${limitNum}, skip=${skipNum})...`);
    
    let query = { isActive: { $ne: false } };
    if (unsyncedOnly === 'true') {
      query.$or = [
        { esIndexed: false },
        { esIndexed: { $exists: false } },
        { lastSyncedToEs: { $exists: false } }
      ];
    }
    
    const totalCount = await Issuer.countDocuments(query);
    
    const issuers = await Issuer.find(query)
      .skip(skipNum)
      .limit(limitNum)
      .lean();
    
    console.log(`[ES Resync] Found ${issuers.length} issuers (${totalCount} total matching)`);
    
    if (dryRun === 'true') {
      return res.json({
        success: true,
        dryRun: true,
        wouldSync: issuers.length,
        totalMatching: totalCount,
        pagination: {
          skip: skipNum,
          limit: limitNum,
          hasMore: skipNum + issuers.length < totalCount
        }
      });
    }
    
    const results = {
      total: issuers.length,
      synced: 0,
      failed: 0,
      skipped: 0,
      errors: []
    };
    
    for (let i = 0; i < issuers.length; i += batchSizeNum) {
      const batch = issuers.slice(i, i + batchSizeNum);
      console.log(`[ES Resync] Processing batch ${Math.floor(i/batchSizeNum) + 1}/${Math.ceil(issuers.length/batchSizeNum)}`);
      
      const batchPromises = batch.map(async (issuer) => {
        try {
          if (!issuer.issuerId) {
            results.skipped++;
            return;
          }
          
          const offerings = await Offering.find({ issuerId: issuer.userId }).lean();
          
          const getOfferings = async () => offerings;
          
          const syncResult = await syncIssuerToES(issuer, { 
            skipIfDisabled: false,
            getOfferings 
          });
          
          if (syncResult.success || syncResult.skipped) {
            await Issuer.updateOne(
              { _id: issuer._id },
              { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
            );
            results.synced++;
          } else {
            results.failed++;
            if (results.errors.length < 20) {
              results.errors.push({
                issuerId: issuer.issuerId,
                error: syncResult.error
              });
            }
          }
          
        } catch (err) {
          results.failed++;
          if (results.errors.length < 20) {
            results.errors.push({
              issuerId: issuer.issuerId,
              error: err.message
            });
          }
        }
      });
      
      await Promise.all(batchPromises);
    }
    
    console.log(`[ES Resync] Complete: ${results.synced} synced, ${results.failed} failed, ${results.skipped} skipped`);
    
    res.json({
      success: true,
      results,
      pagination: {
        skip: skipNum,
        limit: limitNum,
        processed: issuers.length,
        totalMatching: totalCount,
        hasMore: skipNum + issuers.length < totalCount,
        nextSkip: skipNum + issuers.length < totalCount ? skipNum + limitNum : null
      },
      errors: results.errors
    });
    
  } catch (error) {
    console.error('[ES Resync] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};

/**
 * Resync all allocators to Elasticsearch
 * POST /api/bulkUploader/resync-allocators
 */
export const resyncAllocatorsToES = async (req, res) => {
  try {
    const { 
      unsyncedOnly, 
      limit = '100',
      skip = '0',
      dryRun 
    } = req.query;
    
    const limitNum = Math.min(parseInt(limit) || 100, 500);
    const skipNum = parseInt(skip) || 0;
    
    console.log(`[ES Resync] Starting allocator resync (limit=${limitNum}, skip=${skipNum})...`);
    
    let query = { isActive: { $ne: false } };
    if (unsyncedOnly === 'true') {
      query.$or = [
        { esIndexed: false },
        { esIndexed: { $exists: false } }
      ];
    }
    
    const totalCount = await Allocator.countDocuments(query);
    
    const allocators = await Allocator.find(query)
      .skip(skipNum)
      .limit(limitNum)
      .lean();
    
    console.log(`[ES Resync] Found ${allocators.length} allocators (${totalCount} total)`);
    
    if (dryRun === 'true') {
      return res.json({
        success: true,
        dryRun: true,
        wouldSync: allocators.length,
        totalMatching: totalCount,
        pagination: {
          skip: skipNum,
          limit: limitNum,
          hasMore: skipNum + allocators.length < totalCount
        }
      });
    }
    
    const results = {
      total: allocators.length,
      synced: 0,
      failed: 0,
      skipped: 0,
      errors: []
    };
    
    const batchSize = 50;
    for (let i = 0; i < allocators.length; i += batchSize) {
      const batch = allocators.slice(i, i + batchSize);
      
      const batchPromises = batch.map(async (allocator) => {
        try {
          if (!allocator.allocatorId) {
            results.skipped++;
            return;
          }
          
          const syncResult = await syncAllocatorToES(allocator, { skipIfDisabled: false });
          
          if (syncResult.success) {
            await Allocator.updateOne(
              { _id: allocator._id },
              { $set: { esIndexed: true, lastSyncedToES: new Date() } }
            );
            results.synced++;
          } else {
            results.failed++;
            if (results.errors.length < 20) {
              results.errors.push({
                allocatorId: allocator.allocatorId,
                error: syncResult.error
              });
            }
          }
          
        } catch (err) {
          results.failed++;
        }
      });
      
      await Promise.all(batchPromises);
      console.log(`[ES Resync] Processed ${Math.min(i + batchSize, allocators.length)}/${allocators.length} allocators`);
    }
    
    console.log(`[ES Resync] Complete: ${results.synced} synced, ${results.failed} failed`);
    
    res.json({
      success: true,
      results,
      pagination: {
        skip: skipNum,
        limit: limitNum,
        processed: allocators.length,
        totalMatching: totalCount,
        hasMore: skipNum + allocators.length < totalCount,
        nextSkip: skipNum + allocators.length < totalCount ? skipNum + limitNum : null
      }
    });
    
  } catch (error) {
    console.error('[ES Resync] Fatal error:', error);
    res.status(500).json({ 
      success: false,
      error: error.message 
    });
  }
};
