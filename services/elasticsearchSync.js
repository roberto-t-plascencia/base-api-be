// services/elasticsearchSync.js
// 
// Dedicated Elasticsearch sync service for automatic synchronization
// This module is designed to be called from Mongoose middleware hooks
// It contains pure sync functions without HTTP request/response handling
//

import { getEsClient, ISSUER_INDEX, ALLOCATOR_INDEX } from '../config/elasticsearch.js';

// ========================================
// CONFIGURATION
// ========================================
const config = {
  // Whether to wait for ES to make document searchable before returning
  refreshOnWrite: process.env.ES_REFRESH_ON_WRITE === 'true' || false,
  
  // Enable/disable automatic sync (useful for bulk imports)
  autoSyncEnabled: true,
  
  // Retry configuration
  maxRetries: 3,
  retryDelayMs: 1000
};

/**
 * Enable or disable automatic sync
 * Useful during bulk imports to avoid overwhelming ES
 */
export function setAutoSyncEnabled(enabled) {
  config.autoSyncEnabled = enabled;
  console.log(`🔄 ES Auto-sync ${enabled ? 'enabled' : 'disabled'}`);
}

/**
 * Check if auto-sync is currently enabled
 */
export function isAutoSyncEnabled() {
  return config.autoSyncEnabled;
}

// ========================================
// ALLOCATOR SYNC FUNCTIONS
// ========================================

/**
 * Build allocator document for ES indexing
 * Extracts and formats relevant fields from MongoDB document
 */
function buildAllocatorDocument(allocator) {
  return {
    // IDs
    userId: allocator.userId?.toString(),
    allocatorId: allocator.allocatorId,

    // General Info
    companyName: allocator.companyName,
    profileCompletion: allocator.profileCompletion?.percentage,

    // Status flags
    isVerified: allocator.isVerified || false,
    isActive: allocator.isActive !== false,
    isOnline: !allocator.offlineStatus,

    // Contact info (excluding profilePicture - base64 images exceed ES 32KB field limit)
    // profilePicture: EXCLUDED
    phoneNumber: allocator.phoneNumber,
    contactEmail: allocator.contactEmail,
    designation: allocator.designation,
    digitalPresence: allocator.digitalPresence,

    // Legal entity
    companyType: allocator.companyType,
    yearOfIncorporation: allocator.yearOfIncorporation,
    countryOfIncorporation: allocator.countryOfIncorporation,
    stateOfIncorporation: allocator.stateOfIncorporation,

    // Geography (excluding logo - base64 images exceed ES 32KB field limit)
    headquarters: allocator.headquarters,
    // logo: EXCLUDED
    teamSize: allocator.teamSize,

    // Financial capacity
    navAum: allocator.netAssetValue || allocator.aum,
    dryPowder: allocator.dryPowder,

    // Categorization
    userCategory: allocator.userCategory,
    userSubCategory: allocator.userSubCategory,

    // Investment preferences
    sectors: allocator.sectors,
    industries: allocator.industries,
    targetIndustry: allocator.targetIndustry,

    // Deal preferences
    dealStage: allocator.dealStage,
    investmentInstrument: allocator.investmentInstrument,

    // Geographic preferences
    regions: allocator.regions,
    geographicFocusCountry: allocator.geographicFocusCountry,
    geographicFocusContinent: allocator.geographicFocusContinent,
    issuerGeographyPreference: allocator.issuerGeographyPreference,

    // Investment criteria
    investmentTicketSize: allocator.investmentTicketSize,
    investmentHorizon: allocator.investmentHorizon,
    investmentPhilosophy: allocator.investmentPhilosophy,

    // Track record
    trackRecord: allocator.trackRecord,
    recentExits: allocator.recentExits,

    // Team
    teamBackground: allocator.teamBackground,

    // Portfolio
    portfolioComposition: allocator.portfolioComposition,
    operationalMilestones: allocator.operationalMilestones,

    // Timestamps
    createdAt: allocator.createdAt,
    updatedAt: allocator.updatedAt,
    lastActive: allocator.lastActive
  };
}

/**
 * Sync a single allocator to Elasticsearch
 * Called from Mongoose post-save/post-update hooks
 * 
 * @param {Object} allocator - The allocator document (Mongoose document or plain object)
 * @param {Object} options - Optional settings
 * @returns {Promise<Object>} - Sync result
 */
export async function syncAllocatorToES(allocator, options = {}) {
  const { refresh = config.refreshOnWrite, skipIfDisabled = true } = options;

  // Check if auto-sync is enabled
  if (skipIfDisabled && !config.autoSyncEnabled) {
    console.log(`⏸️ Auto-sync disabled, skipping allocator: ${allocator.allocatorId}`);
    return { skipped: true, reason: 'auto-sync disabled' };
  }

  // Validate allocator has required fields
  if (!allocator.allocatorId) {
    console.error('❌ Cannot sync allocator: missing allocatorId');
    return { success: false, error: 'Missing allocatorId' };
  }

  try {
    // Build the ES document
    const allocatorDoc = buildAllocatorDocument(allocator);

    // Upsert into Elasticsearch
    const result = await getEsClient().index({
      index: ALLOCATOR_INDEX,
      id: allocator.allocatorId,
      body: allocatorDoc,
      refresh: refresh ? 'true' : 'false'
    });

    console.log(`✅ ES Sync: Allocator ${allocator.allocatorId} -> ${result.result}`);

    return {
      success: true,
      allocatorId: allocator.allocatorId,
      result: result.result,
      index: ALLOCATOR_INDEX
    };

  } catch (error) {
    console.error(`❌ ES Sync failed for allocator ${allocator.allocatorId}:`, error.message);
    
    return {
      success: false,
      allocatorId: allocator.allocatorId,
      error: error.message
    };
  }
}

/**
 * Remove an allocator from Elasticsearch
 * Called from Mongoose post-remove/post-delete hooks
 * 
 * @param {string} allocatorId - The allocator's unique ID
 * @returns {Promise<Object>} - Deletion result
 */
export async function removeAllocatorFromES(allocatorId) {
  if (!allocatorId) {
    return { success: false, error: 'Missing allocatorId' };
  }

  try {
    const result = await getEsClient().delete({
      index: ALLOCATOR_INDEX,
      id: allocatorId,
      refresh: config.refreshOnWrite ? 'true' : 'false'
    });

    console.log(`🗑️ ES Remove: Allocator ${allocatorId} deleted`);

    return {
      success: true,
      allocatorId,
      result: result.result
    };

  } catch (error) {
    // 404 is okay - document didn't exist in ES
    if (error.meta?.statusCode === 404) {
      console.log(`ℹ️ Allocator ${allocatorId} not in ES index (already removed)`);
      return { success: true, allocatorId, result: 'not_found' };
    }

    console.error(`❌ ES Remove failed for allocator ${allocatorId}:`, error.message);
    return { success: false, allocatorId, error: error.message };
  }
}

// ========================================
// ISSUER SYNC FUNCTIONS
// ========================================

/**
 * Build issuer document for ES indexing (without offering)
 */
function buildIssuerDocument(issuer) {
  return {
    // IDs
    userId: issuer.userId?.toString(),
    issuerId: issuer.issuerId,

    // General Info
    companyName: issuer.companyName,
    organizationNameUrl: issuer.organizationNameUrl,
    profileCompletion: issuer.profileCompletion,

    // Status flags
    isVerified: issuer.isVerified || false,
    isActive: issuer.isActive !== false,
    isOnline: issuer.isOnline || false,
    operatingStatus: issuer.operatingStatus,
    dealStatus: issuer.dealStatus,

    // Contact info (excluding profilePicture - base64 images exceed ES 32KB field limit)
    // profilePicture: EXCLUDED
    phoneNumber: issuer.phoneNumber,
    contactEmail: issuer.contactEmail,
    designation: issuer.designation,
    digitalPresence: issuer.digitalPresence,

    // Legal entity
    companyType: issuer.companyType,
    legalEntity: issuer.legalEntity,
    yearOfIncorporation: issuer.yearOfIncorporation,
    foundedDate: issuer.foundedDate,
    countryOfIncorporation: issuer.countryOfIncorporation,

    // Geography (excluding logo - base64 images exceed ES 32KB field limit)
    headquarters: issuer.headquarters,
    hqLocation: issuer.hqLocation,
    // logo: EXCLUDED
    teamSize: issuer.teamSize,
    numberOfEmployees: issuer.numberOfEmployees,

    // Company overview
    aboutUs: issuer.aboutUs,
    mission: issuer.mission,
    vision: issuer.vision,

    // Categorization
    userCategory: issuer.userCategory,
    userSubCategory: issuer.userSubCategory,

    // Industry (GICS)
    sector: issuer.sector,
    industryGroup: issuer.industryGroup,
    industry: issuer.industry,
    industries: issuer.industries,
    subIndustry: issuer.subIndustry,

    // Asset class
    assetClass: issuer.assetClass,
    assetClassSubClass: issuer.assetClassSubClass,

    // Offering details
    offeringType: issuer.offeringType,
    investmentType: issuer.investmentType,
    targetRaiseAmount: issuer.targetRaiseAmount,
    minimumInvestment: issuer.minimumInvestment,
    currentCommitment: issuer.currentCommitment,
    commitmentProgress: issuer.commitmentProgress,

    // Deal stage
    dealStage: issuer.dealStage,
    roundStage: issuer.roundStage,
    lastFundingDate: issuer.lastFundingDate,
    lastFundingType: issuer.lastFundingType,

    // Investment instrument
    investmentInstrument: issuer.investmentInstrument,

    // Financial metrics
    valuation: issuer.valuation,
    revenue: issuer.revenue,
    annualRecurringRevenue: issuer.annualRecurringRevenue,
    revenueGrowth: issuer.revenueGrowth,
    grossMargin: issuer.grossMargin,
    ebitda: issuer.ebitda,
    netIncome: issuer.netIncome,
    cashFlow: issuer.cashFlow,
    cashBurn: issuer.cashBurn,
    runway: issuer.runway,
    debt: issuer.debt,

    // Buckets for filtering
    revenueFilterBucket: issuer.revenueFilterBucket,
    valuationFilterBucket: issuer.valuationFilterBucket,
    revenueStage: issuer.revenueStage,

    // Investment horizon
    investmentHorizon: issuer.investmentHorizon,

    // Regions
    regions: issuer.regions,

    // Team
    teamBackground: issuer.teamBackground,

    // Operational
    operationalMilestones: issuer.operationalMilestones,

    // Timestamps
    createdAt: issuer.createdAt,
    updatedAt: issuer.updatedAt,
    lastUpdated: issuer.lastUpdated,
    lastActive: issuer.lastActive
  };
}

/**
 * Build combined issuer-offering document for ES indexing
 */
function buildIssuerOfferingDocument(issuer, offering) {
  return {
    // IDs
    userId: issuer.userId?.toString(),
    issuerId: issuer.issuerId,
    offeringId: offering._id?.toString(),

    // From Issuer - General Info
    companyName: issuer.companyName,
    organizationNameUrl: issuer.organizationNameUrl,
    profileCompletion: issuer.profileCompletion,

    // Status flags
    isVerified: issuer.isVerified || false,
    isActive: issuer.isActive !== false,
    isOnline: issuer.isOnline || false,
    operatingStatus: issuer.operatingStatus,
    dealStatus: issuer.dealStatus,

    // Contact info (excluding profilePicture - base64 images exceed ES 32KB field limit)
    // profilePicture: EXCLUDED
    phoneNumber: issuer.phoneNumber,
    contactEmail: issuer.contactEmail,
    designation: issuer.designation,
    digitalPresence: issuer.digitalPresence,

    // Legal entity - prefer offering data, fallback to issuer
    companyType: offering.companyType || issuer.companyType,
    legalEntity: issuer.legalEntity,
    yearOfIncorporation: issuer.yearOfIncorporation,
    foundedDate: issuer.foundedDate,
    countryOfIncorporation: issuer.countryOfIncorporation,

    // Geography - prefer offering's hqLocation if available
    headquarters: {
      city: offering.hqLocation?.city || issuer.headquarters?.city,
      country: offering.hqLocation?.country || issuer.headquarters?.country,
      continent: offering.hqLocation?.continent || issuer.headquarters?.continent
    },
    hqLocation: offering.hqLocation || issuer.hqLocation,

    // logo: EXCLUDED - base64 images exceed ES 32KB field limit
    teamSize: issuer.teamSize,
    numberOfEmployees: issuer.numberOfEmployees,

    // Company overview
    aboutUs: issuer.aboutUs,
    mission: issuer.mission,
    vision: issuer.vision,

    // Categorization
    userCategory: issuer.userCategory,
    userSubCategory: issuer.userSubCategory,

    // Industry - prefer offering data
    sector: offering.sector || issuer.sector,
    industryGroup: issuer.industryGroup,
    industry: offering.industry || issuer.industry,
    industries: issuer.industries,
    subIndustry: issuer.subIndustry,

    // Asset class
    assetClass: issuer.assetClass,
    assetClassSubClass: issuer.assetClassSubClass,

    // Offering details - prefer offering data
    offeringType: issuer.offeringType,
    investmentType: offering.investmentType || issuer.investmentType,
    targetRaiseAmount: offering.totalRaiseAmount || issuer.targetRaiseAmount,
    minimumInvestment: offering.minimumInvestment || issuer.minimumInvestment,
    currentCommitment: issuer.currentCommitment,
    commitmentProgress: issuer.commitmentProgress,

    // Deal stage - prefer offering roundStage
    dealStage: offering.roundStage || issuer.dealStage,
    roundStage: offering.roundStage || issuer.roundStage,
    lastFundingDate: issuer.lastFundingDate,
    lastFundingType: issuer.lastFundingType,

    // Investment instrument
    investmentInstrument: offering.instrumentType ? [offering.instrumentType] : issuer.investmentInstrument,
    instrumentType: offering.instrumentType,

    // Financial metrics - from offering if available
    valuation: offering.valuation || issuer.valuation,
    revenue: issuer.revenue,
    annualRecurringRevenue: offering.annual_recurring_revenue || issuer.annualRecurringRevenue,
    revenueGrowth: offering.revenue_growth || issuer.revenueGrowth,
    grossMargin: offering.gross_margin || issuer.grossMargin,
    ebitda: offering.ebitda || issuer.ebitda,
    netIncome: offering.net_income || issuer.netIncome,
    cashFlow: offering.cash_flow || issuer.cashFlow,
    cashBurn: offering.cash_burn || issuer.cashBurn,
    runway: offering.runway || issuer.runway,
    debt: offering.debt || issuer.debt,

    // Buckets
    revenueFilterBucket: issuer.revenueFilterBucket,
    valuationFilterBucket: issuer.valuationFilterBucket,
    revenueStage: issuer.revenueStage,

    // Investment horizon
    investmentHorizon: issuer.investmentHorizon,

    // Regions
    regions: issuer.regions,

    // Team
    teamBackground: issuer.teamBackground,

    // Operational
    operationalMilestones: issuer.operationalMilestones,

    // Offering-specific financial data
    roundSize: offering.round_size,
    minInvestment: offering.min_investment,
    closeDate: offering.close_date,
    description: offering.description,

    // Convertible/SAFE terms
    discountRate: offering.discount_rate,
    interestRate: offering.interest_rate,
    maturityDate: offering.maturity_date,
    targetIrr: offering.target_irr,

    // Offering status
    offeringStatus: offering.status,

    // Timestamps
    createdAt: issuer.createdAt,
    updatedAt: offering.updatedAt || issuer.updatedAt,
    lastUpdated: issuer.lastUpdated,
    lastActive: issuer.lastActive
  };
}

/**
 * Sync a single issuer to Elasticsearch
 * If the issuer has offerings, syncs each issuer-offering pair
 * Otherwise syncs the issuer alone
 * 
 * @param {Object} issuer - The issuer document
 * @param {Object} options - Optional settings
 * @param {Function} options.getOfferings - Async function to fetch offerings for issuer
 * @returns {Promise<Object>} - Sync result
 */
export async function syncIssuerToES(issuer, options = {}) {
  const { 
    refresh = config.refreshOnWrite, 
    skipIfDisabled = true,
    getOfferings = null  // Function to fetch offerings
  } = options;

  // Check if auto-sync is enabled
  if (skipIfDisabled && !config.autoSyncEnabled) {
    console.log(`⏸️ Auto-sync disabled, skipping issuer: ${issuer.issuerId}`);
    return { skipped: true, reason: 'auto-sync disabled' };
  }

  // Validate issuer has required fields
  if (!issuer.issuerId) {
    console.error('❌ Cannot sync issuer: missing issuerId');
    return { success: false, error: 'Missing issuerId' };
  }

  try {
    let syncedCount = 0;
    const errors = [];

    // If getOfferings function provided, fetch and sync with offerings
    if (getOfferings) {
      const offerings = await getOfferings(issuer._id);

      if (offerings && offerings.length > 0) {
        // Sync each issuer-offering pair
        for (const offering of offerings) {
          try {
            const combinedDoc = buildIssuerOfferingDocument(issuer, offering);
            
            await getEsClient().index({
              index: ISSUER_INDEX,
              id: `${issuer.issuerId}_${offering._id}`,
              body: combinedDoc,
              refresh: refresh ? 'true' : 'false'
            });
            
            syncedCount++;
          } catch (err) {
            errors.push({ offeringId: offering._id?.toString(), error: err.message });
          }
        }

        console.log(`✅ ES Sync: Issuer ${issuer.issuerId} with ${syncedCount} offerings`);
        
        return {
          success: errors.length === 0,
          issuerId: issuer.issuerId,
          syncedCount,
          offeringsCount: offerings.length,
          errors: errors.length > 0 ? errors : undefined
        };
      }
    }

    // No offerings - index issuer alone
    const issuerDoc = buildIssuerDocument(issuer);

    const result = await getEsClient().index({
      index: ISSUER_INDEX,
      id: issuer.issuerId,
      body: issuerDoc,
      refresh: refresh ? 'true' : 'false'
    });

    console.log(`✅ ES Sync: Issuer ${issuer.issuerId} -> ${result.result}`);

    return {
      success: true,
      issuerId: issuer.issuerId,
      result: result.result,
      index: ISSUER_INDEX
    };

  } catch (error) {
    console.error(`❌ ES Sync failed for issuer ${issuer.issuerId}:`, error.message);
    
    return {
      success: false,
      issuerId: issuer.issuerId,
      error: error.message
    };
  }
}

/**
 * Sync a specific offering to Elasticsearch
 * Creates/updates the issuer-offering pair document
 * 
 * @param {Object} offering - The offering document
 * @param {Object} issuer - The associated issuer document
 * @param {Object} options - Optional settings
 * @returns {Promise<Object>} - Sync result
 */
export async function syncOfferingToES(offering, issuer, options = {}) {
  const { refresh = config.refreshOnWrite, skipIfDisabled = true } = options;

  if (skipIfDisabled && !config.autoSyncEnabled) {
    return { skipped: true, reason: 'auto-sync disabled' };
  }

  if (!offering._id || !issuer.issuerId) {
    return { success: false, error: 'Missing offering._id or issuer.issuerId' };
  }

  try {
    const combinedDoc = buildIssuerOfferingDocument(issuer, offering);

    const result = await getEsClient().index({
      index: ISSUER_INDEX,
      id: `${issuer.issuerId}_${offering._id}`,
      body: combinedDoc,
      refresh: refresh ? 'true' : 'false'
    });

    console.log(`✅ ES Sync: Offering ${offering._id} for issuer ${issuer.issuerId} -> ${result.result}`);

    return {
      success: true,
      issuerId: issuer.issuerId,
      offeringId: offering._id.toString(),
      result: result.result
    };

  } catch (error) {
    console.error(`❌ ES Sync failed for offering ${offering._id}:`, error.message);
    return {
      success: false,
      offeringId: offering._id?.toString(),
      error: error.message
    };
  }
}

/**
 * Remove an issuer from Elasticsearch
 * Also removes all associated issuer-offering pair documents
 * 
 * @param {string} issuerId - The issuer's unique ID
 * @returns {Promise<Object>} - Deletion result
 */
export async function removeIssuerFromES(issuerId) {
  if (!issuerId) {
    return { success: false, error: 'Missing issuerId' };
  }

  try {
    // Delete all documents for this issuer (including offering pairs)
    // Uses delete_by_query with wildcard match on the ID
    const result = await getEsClient().deleteByQuery({
      index: ISSUER_INDEX,
      body: {
        query: {
          bool: {
            should: [
              { term: { issuerId: issuerId } },
              { prefix: { _id: `${issuerId}_` } }
            ],
            minimum_should_match: 1
          }
        }
      },
      refresh: config.refreshOnWrite
    });

    console.log(`🗑️ ES Remove: Issuer ${issuerId} - deleted ${result.deleted} documents`);

    return {
      success: true,
      issuerId,
      deletedCount: result.deleted
    };

  } catch (error) {
    console.error(`❌ ES Remove failed for issuer ${issuerId}:`, error.message);
    return { success: false, issuerId, error: error.message };
  }
}

/**
 * Remove a specific offering from Elasticsearch
 * 
 * @param {string} issuerId - The issuer's unique ID
 * @param {string} offeringId - The offering's ID
 * @returns {Promise<Object>} - Deletion result
 */
export async function removeOfferingFromES(issuerId, offeringId) {
  if (!issuerId || !offeringId) {
    return { success: false, error: 'Missing issuerId or offeringId' };
  }

  try {
    const result = await getEsClient().delete({
      index: ISSUER_INDEX,
      id: `${issuerId}_${offeringId}`,
      refresh: config.refreshOnWrite ? 'true' : 'false'
    });

    console.log(`🗑️ ES Remove: Offering ${offeringId} for issuer ${issuerId}`);

    return {
      success: true,
      issuerId,
      offeringId,
      result: result.result
    };

  } catch (error) {
    if (error.meta?.statusCode === 404) {
      return { success: true, issuerId, offeringId, result: 'not_found' };
    }

    console.error(`❌ ES Remove failed for offering ${offeringId}:`, error.message);
    return { success: false, offeringId, error: error.message };
  }
}

// ========================================
// BULK SYNC UTILITIES
// ========================================

/**
 * Bulk sync multiple allocators
 * More efficient than individual syncs for large batches
 */
export async function bulkSyncAllocators(allocators) {
  if (!allocators || allocators.length === 0) {
    return { success: true, synced: 0 };
  }

  const operations = [];
  
  for (const allocator of allocators) {
    if (!allocator.allocatorId) continue;
    
    operations.push(
      { index: { _index: ALLOCATOR_INDEX, _id: allocator.allocatorId } },
      buildAllocatorDocument(allocator)
    );
  }

  if (operations.length === 0) {
    return { success: true, synced: 0 };
  }

  try {
    const result = await getEsClient().bulk({ 
      body: operations,
      refresh: config.refreshOnWrite
    });

    const synced = result.items.filter(item => !item.index.error).length;
    const errors = result.items.filter(item => item.index.error);

    console.log(`✅ ES Bulk Sync: ${synced}/${allocators.length} allocators`);

    return {
      success: errors.length === 0,
      synced,
      total: allocators.length,
      errors: errors.length > 0 ? errors.map(e => e.index.error) : undefined
    };

  } catch (error) {
    console.error('❌ ES Bulk sync failed:', error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Bulk sync multiple issuers (without offerings)
 */
export async function bulkSyncIssuers(issuers) {
  if (!issuers || issuers.length === 0) {
    return { success: true, synced: 0 };
  }

  const operations = [];
  
  for (const issuer of issuers) {
    if (!issuer.issuerId) continue;
    
    operations.push(
      { index: { _index: ISSUER_INDEX, _id: issuer.issuerId } },
      buildIssuerDocument(issuer)
    );
  }

  if (operations.length === 0) {
    return { success: true, synced: 0 };
  }

  try {
    const result = await getEsClient().bulk({ 
      body: operations,
      refresh: config.refreshOnWrite
    });

    const synced = result.items.filter(item => !item.index.error).length;
    const errors = result.items.filter(item => item.index.error);

    console.log(`✅ ES Bulk Sync: ${synced}/${issuers.length} issuers`);

    return {
      success: errors.length === 0,
      synced,
      total: issuers.length,
      errors: errors.length > 0 ? errors.map(e => e.index.error) : undefined
    };

  } catch (error) {
    console.error('❌ ES Bulk sync failed:', error.message);
    return { success: false, error: error.message };
  }
}

// ========================================
// EXPORTS
// ========================================
export default {
  // Configuration
  setAutoSyncEnabled,
  isAutoSyncEnabled,
  
  // Allocator sync
  syncAllocatorToES,
  removeAllocatorFromES,
  bulkSyncAllocators,
  
  // Issuer sync
  syncIssuerToES,
  syncOfferingToES,
  removeIssuerFromES,
  removeOfferingFromES,
  bulkSyncIssuers,
  
  // Document builders (exposed for testing/external use)
  buildAllocatorDocument,
  buildIssuerDocument,
  buildIssuerOfferingDocument
};
