// controllers/matchingController.js
//
// CLEANED UP: Removed individual sync functions - now handled by Mongoose middleware
// KEPT: Matching endpoints, query builders, bulk sync for migrations
//

import Allocator from "../models/Allocator.js";
import Issuer from "../models/Issuer.js";
import Offering from "../models/Offering.js";
import { getEsClient } from "../config/elasticsearch.js";

// Import bulk sync and document builders from the sync service
import {
  bulkSyncAllocators,
  bulkSyncIssuers,
  syncIssuerToES as syncIssuerService,
  syncOfferingToES as syncOfferingService,
  setAutoSyncEnabled,
} from "../services/elasticsearchSync.js";

const ISSUER_INDEX = process.env.ISSUER_INDEX || "issuer";
const ALLOCATOR_INDEX = process.env.ALLOCATOR_INDEX || "allocator";

/**
 * Helper to safely convert a value to a flat array
 * Handles: arrays (including nested), strings, null, undefined
 * THIS IS THE KEY FIX - prevents nested arrays in ES queries
 *
 * Examples:
 *   toFlatArray(["Tech", "Finance"]) => ["Tech", "Finance"]
 *   toFlatArray("Tech") => ["Tech"]
 *   toFlatArray([["Tech"], "Finance"]) => ["Tech", "Finance"]
 *   toFlatArray(null) => []
 */
function toFlatArray(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value.flat().filter(Boolean);
  return [value].filter(Boolean);
}

// ========================================
// IDENTITY FILTER HELPERS
// ========================================

/**
 * Identity fields that should be filtered at ES level (before pagination)
 * These are exact-match lookups that narrow results, not scoring criteria
 */
const IDENTITY_FILTER_FIELDS = ['issuerId', 'allocatorId', 'offeringId', '_id'];

/**
 * Separate identity filters from other filters
 * Identity filters get applied at ES level, others remain as post-filters
 * 
 * @param {Array} filters - Array of filter objects { field, operator, value }
 * @returns {{ identityFilters: Array, otherFilters: Array }}
 */
function separateIdentityFilters(filters = []) {
  const identityFilters = [];
  const otherFilters = [];

  for (const filter of filters) {
    if (IDENTITY_FILTER_FIELDS.includes(filter.field) && filter.operator === 'equals') {
      identityFilters.push(filter);
    } else {
      otherFilters.push(filter);
    }
  }

  return { identityFilters, otherFilters };
}

/**
 * MATCH SCORING CRITERIA (8 fields):
 * 1. Investment Horizon
 * 2. Deal Stage/Fundraising Stage
 * 3. Investment Instrument
 * 4. Investment Ticket Size
 * 5. Regions
 * 6. Issuer Geography Preference
 * 7. Sector
 * 8. Industry
 */

// ========================================
// MATCHING ENDPOINTS
// ========================================

/**
 * Use Case #1: Match Issuers to Allocator
 * Given an allocator ID, find all matching issuers in Elasticsearch
 *
 * @route   POST /api/matching/match-issuers-to-allocator
 * @body    { allocatorId: string, page?: number, limit?: number, minScore?: number, includePartialMatches?: boolean, filters?: array }
 */
export const matchIssuersToAllocator = async (req, res) => {
  try {
    const {
      allocatorId,
      page = 1,
      limit = 20,
      minScore = 0,
      includePartialMatches = true,
      filters = [],
    } = req.body;

    // Validate pagination params
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20)); // Cap at 100

    if (!allocatorId) {
      return res.status(400).json({
        success: false,
        error: "Allocator ID is required",
      });
    }

    // Fetch allocator (no images needed for query building)
    const allocator = await Allocator.findOne({ allocatorId: allocatorId })
      .select("-logo -profilePicture")
      .lean();

    if (!allocator) {
      return res.status(404).json({
        success: false,
        error: "Allocator not found",
      });
    }

    const esQuery = buildIssuerMatchQuery(allocator, includePartialMatches);

    // Get ALL matching IDs from ES (up to 500) - we'll paginate after
    const searchResponse = await getEsClient().search({
      index: ISSUER_INDEX,
      body: {
        query: esQuery,
        size: 500, // Get more results for filtering, will paginate after
        min_score: minScore,
        sort: [
          { _score: { order: "desc" } },
          { lastFundingDate: { order: "desc", missing: "_last" } },
          { createdAt: { order: "desc" } },
        ],
        _source: ["issuerId", "offeringId"],
      },
    });

    let allEsMatches = searchResponse.hits.hits.map((hit) => ({
      issuerId: hit._source.issuerId,
      offeringId: hit._source.offeringId || null,
      score: hit._score,
    }));

    // ========================================
    // FIX: Separate identity filters from other filters
    // Identity filters (issuerId, offeringId) applied to ES results BEFORE pagination
    // Other filters applied after MongoDB fetch
    // ========================================
    const { identityFilters, otherFilters } = separateIdentityFilters(filters);

    // Apply identity filters to ES results (before pagination)
    if (identityFilters.length > 0) {
      allEsMatches = allEsMatches.filter((match) => {
        return identityFilters.every((filter) => {
          const fieldValue = match[filter.field];
          return fieldValue === filter.value;
        });
      });
    }

    // ========================================
    // PAGINATION: Calculate which results to fetch
    // ========================================
    const totalMatches = allEsMatches.length;
    const totalPages = Math.ceil(totalMatches / limitNum);
    const startIndex = (pageNum - 1) * limitNum;
    const endIndex = startIndex + limitNum;

    // Get only the matches for this page
    const pageEsMatches = allEsMatches.slice(startIndex, endIndex);

    // Extract unique IDs for this page only
    const pageIssuerIds = [...new Set(pageEsMatches.map((m) => m.issuerId))];
    const pageOfferingIds = pageEsMatches
      .map((m) => m.offeringId)
      .filter(Boolean);

    // Fetch issuers from MongoDB - ONLY for this page
    const issuers = await Issuer.find({ issuerId: { $in: pageIssuerIds } })
      .select("-__v")
      .lean();
    const issuerMap = new Map(
      issuers.map((issuer) => [issuer.issuerId, issuer])
    );

    // ========================================
    // OFFERING FETCH: Two-pronged approach
    // 1. Fetch by offeringId from ES (if available)
    // 2. Fetch active offerings by issuer userId (fallback)
    // ========================================

    // fetch offerings by id if available from es
    const offeringsById = await Offering.find({ _id: { $in: pageOfferingIds } })
      .select("-__v -attachment")
      .lean();
    const offeringByIdMap = new Map(
      offeringsById.map((o) => [o._id.toString(), o])
    );

    // fetch active offerings by issuer userId for issuers without offeringId in es
    const issuerUserIds = issuers
      .map((i) => i.userId?._id || i.userId)
      .filter(Boolean);
    const activeOfferingsByIssuer = await Offering.find({
      issuerId: { $in: issuerUserIds },
      status: { $in: ["active", "published"] },
      isActive: { $ne: false },
    })
      .select("-__v -attachment")
      .lean();

    // create map of issuer userId -> active offering
    const offeringByIssuerMap = new Map();
    for (const offering of activeOfferingsByIssuer) {
      const issuerIdStr = offering.issuerId?.toString();
      if (issuerIdStr && !offeringByIssuerMap.has(issuerIdStr)) {
        offeringByIssuerMap.set(issuerIdStr, offering);
      }
    }

    // ========================================
    // BUILD MATCHES: Merge issuer + offering data
    // ========================================
    const matches = pageEsMatches
      .map((esMatch) => {
        const issuer = issuerMap.get(esMatch.issuerId);
        if (!issuer) return null;

        // try to get offering from es offeringId first
        let offering = esMatch.offeringId
          ? offeringByIdMap.get(esMatch.offeringId)
          : null;

        // fallback: get active offering by issuer userId
        if (!offering) {
          const issuerUserId =
            issuer.userId?._id?.toString() || issuer.userId?.toString();
          offering = issuerUserId
            ? offeringByIssuerMap.get(issuerUserId)
            : null;
        }

        // merge issuer and offering data
        const mergedData = offering
          ? { ...issuer, ...offering, _id: issuer._id }
          : issuer;

        return {
          id: offering?._id
            ? `${issuer._id}_${offering._id}`
            : issuer._id,
          score: esMatch.score,
          issuer: mergedData,
          matchExplanation: explainMatch(allocator, mergedData),
        };
      })
      .filter((match) => match !== null);

    // Apply remaining (non-identity) filters as post-filters
    const filteredMatches = applyAdditionalFilters(
      matches,
      otherFilters,
      "issuer"
    );

    return res.status(200).json({
      success: true,
      allocatorId,
      allocatorName: allocator.companyName || "Unnamed Allocator",
      // Pagination metadata
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalMatches,
        totalPages,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1,
      },
      // Results for this page
      matches: filteredMatches,
      filters: extractActiveFilters(allocator),
      appliedFilters: filters,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in matchIssuersToAllocator:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to match issuers to allocator",
      details: error.message,
    });
  }
};

/**
 * Use Case #2: Match Allocators to an Issuer (with optional Offering override)
 * Given an issuer ID (and optionally an offering ID), find all matching allocators in Elasticsearch
 *
 * @route   POST /api/matching/match-allocators-to-issuer
 * @body    { issuerId: string, offerId?: string, page?: number, limit?: number, minScore?: number, filters?: array }
 */
export const matchAllocatorsToIssuer = async (req, res) => {
  try {
    const {
      issuerId,
      offerId,
      page = 1,
      limit = 20,
      minScore = 0,
      filters = [],
    } = req.body;

    // Validate pagination params
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20)); // Cap at 100

    if (!issuerId) {
      return res.status(400).json({
        success: false,
        error: "Issuer ID is required",
      });
    }

    // Fetch issuer from MongoDB (no images needed for query building)
    const issuer = await Issuer.findOne({ issuerId: issuerId })
      .select("-logo -profilePicture")
      .lean();

    if (!issuer) {
      return res.status(404).json({
        success: false,
        error: "Issuer not found",
      });
    }

    // Fetch offering if offerId provided
    let offering = null;
    if (offerId) {
      offering = await Offering.findById(offerId).select("-attachment").lean();

      if (!offering) {
        return res.status(404).json({
          success: false,
          error: "Offering not found",
        });
      }

      // Verify offering belongs to this issuer
      if (offering.issuerId.toString() !== issuer._id.toString()) {
        return res.status(400).json({
          success: false,
          error: "Offering does not belong to this issuer",
        });
      }
    }

    // Build Elasticsearch query to find matching allocators
    const esQuery = buildAllocatorMatchQuery(issuer, offering);

    // Execute search in Elasticsearch - get ALL matching IDs and scores (up to 500)
    // We need all results to apply filters and calculate total, then paginate
    const searchResponse = await getEsClient().search({
      index: ALLOCATOR_INDEX,
      body: {
        query: esQuery,
        size: 500, // Get more results for filtering, will paginate after
        min_score: minScore,
        sort: [
          { _score: { order: "desc" } },
          { dryPowder: { order: "desc", missing: "_last" } },
        ],
        _source: ["allocatorId"],
      },
    });

    // Extract allocator IDs and scores from ES results
    let allEsMatches = searchResponse.hits.hits.map((hit) => ({
      allocatorId: hit._source.allocatorId,
      score: hit._score,
    }));

    // ========================================
    // FIX: Separate identity filters from other filters
    // Identity filters (allocatorId) applied to ES results BEFORE pagination
    // Other filters applied after MongoDB fetch
    // ========================================
    const { identityFilters, otherFilters } = separateIdentityFilters(filters);

    // Apply identity filters to ES results (before pagination)
    if (identityFilters.length > 0) {
      allEsMatches = allEsMatches.filter((match) => {
        return identityFilters.every((filter) => {
          const fieldValue = match[filter.field];
          return fieldValue === filter.value;
        });
      });
    }

    // ========================================
    // PAGINATION: Calculate which results to fetch
    // ========================================
    const totalMatches = allEsMatches.length;
    const totalPages = Math.ceil(totalMatches / limitNum);
    const startIndex = (pageNum - 1) * limitNum;
    const endIndex = startIndex + limitNum;

    // Get only the IDs for this page
    const pageEsMatches = allEsMatches.slice(startIndex, endIndex);
    const pageAllocatorIds = pageEsMatches.map((m) => m.allocatorId);

    // Fetch full allocator data from MongoDB - ONLY for this page
    // Include logo since we're only fetching ~20 records now
    const allocators = await Allocator.find({
      allocatorId: { $in: pageAllocatorIds },
    })
      .select("-__v")
      .populate("userId", "_id")
      .lean();

    // Create a map for quick lookup
    const allocatorMap = new Map(
      allocators.map((allocator) => [allocator.allocatorId, allocator])
    );

    // Combine ES scores with MongoDB data (maintains ES sort order)
    const matches = pageEsMatches
      .map((esMatch) => {
        const allocator = allocatorMap.get(esMatch.allocatorId);
        if (!allocator) return null;

        return {
          id: allocator._id,
          score: esMatch.score,
          allocator: allocator,
          matchExplanation: explainAllocatorMatch(allocator, issuer, offering),
        };
      })
      .filter((match) => match !== null);

    // Apply remaining (non-identity) filters as post-filters
    const filteredMatches = applyAdditionalFilters(
      matches,
      otherFilters,
      "allocator"
    );

    return res.status(200).json({
      success: true,
      issuerId,
      offerId: offerId || null,
      companyName: issuer.companyName,
      // Pagination metadata
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalMatches,
        totalPages,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1,
      },
      // Results for this page
      matches: filteredMatches,
      appliedFilters: filters,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in matchAllocatorsToIssuer:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to match allocators to issuer",
      details: error.message,
    });
  }
};


/**
 * Use Case #3: Ad-hoc Issuer Search with Custom Criteria
 * Search issuers with custom criteria without saving an allocator
 *
 * @route   POST /api/matching/search-issuers
 * @body    { criteria: object, minScore?: number, maxResults?: number }
 */
export const searchIssuersWithCriteria = async (req, res) => {
  try {
    const { criteria, minScore = 0.3, maxResults = 100 } = req.body;

    // If no criteria provided -> return all issuers (limited to maxResults for safety)
    if (!criteria || Object.keys(criteria).length === 0) {
      const issuers = await Issuer.find({})
        .populate("userId", "-password -__v")
        .limit(maxResults)
        .select("-__v -profilePicture")
        .lean();

      // fetch active offerings for these issuers
      const issuerUserIds = issuers
        .map((i) => i.userId?._id || i.userId)
        .filter(Boolean);
      const activeOfferings = await Offering.find({
        issuerId: { $in: issuerUserIds },
        status: { $in: ["active", "published"] },
        isActive: { $ne: false },
      })
        .select("-__v -attachment")
        .lean();

      // create map of issuer userId -> active offering
      const offeringByIssuerMap = new Map();
      for (const offering of activeOfferings) {
        const issuerIdStr = offering.issuerId?.toString();
        if (issuerIdStr && !offeringByIssuerMap.has(issuerIdStr)) {
          offeringByIssuerMap.set(issuerIdStr, offering);
        }
      }

      // merge issuer and offering data
      const results = issuers.map((issuer) => {
        const issuerUserId =
          issuer.userId?._id?.toString() || issuer.userId?.toString();
        const offering = issuerUserId
          ? offeringByIssuerMap.get(issuerUserId)
          : null;
        const mergedData = offering
          ? { ...issuer, ...offering, _id: issuer._id }
          : issuer;

        return {
          id: issuer._id,
          score: null,
          issuer: mergedData,
        };
      });

      return res.status(200).json({
        success: true,
        totalResults: results.length,
        results,
        appliedCriteria: null,
        timestamp: new Date().toISOString(),
      });
    }

    // Build query from criteria
    const esQuery = buildIssuerMatchQuery(criteria, true);

    // Execute search - only get IDs and scores
    const searchResponse = await getEsClient().search({
      index: ISSUER_INDEX,
      body: {
        query: esQuery,
        size: maxResults,
        min_score: minScore,
        sort: [
          { _score: { order: "desc" } },
          { lastFundingDate: { order: "desc", missing: "_last" } },
        ],
        _source: ["issuerId"],
      },
    });

    // Extract issuer IDs and scores from ES results
    const esMatches = searchResponse.hits.hits.map((hit) => ({
      issuerId: hit._source.issuerId,
      score: hit._score,
    }));

    // Fetch full issuer data from MongoDB
    const issuerIds = esMatches.map((m) => m.issuerId);
    const issuers = await Issuer.find({ issuerId: { $in: issuerIds } })
      .populate("userId", "-password -__v")
      .select("-__v -profilePicture")
      .lean();

    // Create a map for quick lookup
    const issuerMap = new Map(
      issuers.map((issuer) => [issuer.issuerId, issuer])
    );

    // fetch active offerings for these issuers
    const issuerUserIds = issuers
      .map((i) => i.userId?._id || i.userId)
      .filter(Boolean);
    const activeOfferings = await Offering.find({
      issuerId: { $in: issuerUserIds },
      status: { $in: ["active", "published"] },
      isActive: { $ne: false },
    })
      .select("-__v -attachment")
      .lean();

    // create map of issuer userId -> active offering
    const offeringByIssuerMap = new Map();
    for (const offering of activeOfferings) {
      const issuerIdStr = offering.issuerId?.toString();
      if (issuerIdStr && !offeringByIssuerMap.has(issuerIdStr)) {
        offeringByIssuerMap.set(issuerIdStr, offering);
      }
    }

    // Combine ES scores with MongoDB data and merge offering data
    const results = esMatches
      .map((esMatch) => {
        const issuer = issuerMap.get(esMatch.issuerId);
        if (!issuer) return null;

        // get active offering for this issuer
        const issuerUserId =
          issuer.userId?._id?.toString() || issuer.userId?.toString();
        const offering = issuerUserId
          ? offeringByIssuerMap.get(issuerUserId)
          : null;

        // merge issuer and offering data
        const mergedData = offering
          ? { ...issuer, ...offering, _id: issuer._id }
          : issuer;

        return {
          id: issuer._id,
          score: esMatch.score,
          issuer: mergedData,
        };
      })
      .filter((result) => result !== null);

    return res.status(200).json({
      success: true,
      totalResults: results.length,
      results,
      appliedCriteria: criteria,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in searchIssuersWithCriteria:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to search issuers",
      details: error.message,
    });
  }
};

/**
 * Use Case #4: Ad-hoc Allocator Search with Custom Criteria
 * Search allocators with custom criteria without referencing a specific issuer
 *
 * @route   POST /api/matching/search-allocators
 * @body    { criteria: object, minScore?: number, maxResults?: number }
 */
export const searchAllocatorsWithCriteria = async (req, res) => {
  try {
    const { criteria, minScore = 0.3, maxResults = 100 } = req.body;

    // If no criteria provided -> return all allocators (limited to maxResults for safety)
    if (!criteria || Object.keys(criteria).length === 0) {
      const allocators = await Allocator.find({})
        .populate("userId", "-password -__v")
        .limit(maxResults)
        .select("-__v -profilePicture") // PERF: Exclude large base64 fields
        .lean();

      return res.status(200).json({
        success: true,
        totalResults: allocators.length,
        results: allocators.map((allocator) => ({
          id: allocator._id,
          score: null,
          allocator,
        })),
        appliedCriteria: null,
        timestamp: new Date().toISOString(),
      });
    }

    // Build query from criteria
    const esQuery = buildAllocatorSearchQuery(criteria);

    // Execute search - only get IDs and scores
    const searchResponse = await getEsClient().search({
      index: ALLOCATOR_INDEX,
      body: {
        query: esQuery,
        size: maxResults,
        min_score: minScore,
        sort: [
          { _score: { order: "desc" } },
          { dryPowder: { order: "desc", missing: "_last" } },
          { aum: { order: "desc", missing: "_last" } },
        ],
        _source: ["allocatorId"],
      },
    });

    // Extract allocator IDs and scores from ES results
    const esMatches = searchResponse.hits.hits.map((hit) => ({
      allocatorId: hit._source.allocatorId,
      score: hit._score,
    }));

    // Fetch full allocator data from MongoDB
    const allocatorIds = esMatches.map((m) => m.allocatorId);
    const allocators = await Allocator.find({
      allocatorId: { $in: allocatorIds },
    })
      .select("-__v -profilePicture") // PERF: Exclude large base64 fields
      .lean();

    // Create a map for quick lookup
    const allocatorMap = new Map(
      allocators.map((allocator) => [allocator.allocatorId, allocator])
    );

    // Combine ES scores with MongoDB data
    const results = esMatches
      .map((esMatch) => {
        const allocator = allocatorMap.get(esMatch.allocatorId);
        if (!allocator) return null;

        return {
          id: allocator._id,
          score: esMatch.score,
          allocator: allocator,
        };
      })
      .filter((result) => result !== null);

    return res.status(200).json({
      success: true,
      totalResults: results.length,
      results,
      appliedCriteria: criteria,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error in searchAllocatorsWithCriteria:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to search allocators",
      details: error.message,
    });
  }
};

/**
 * Use Case #5: Search Issuers with Offerings
 * Returns issuers that have at least one offering
 *
 * @route   POST /api/matching/search-issuers-with-offering
 */
export const searchIssuersWithOffering = async (req, res) => {
  try {
    const allocatorId = req.user.id;
    console.log(req.user.id);
    const minScore = 0;
    const maxResults = 100;
    const includePartialMatches = true;
    const filters = [];

    const userId = req.user.id;
    console.log("Authenticated user ID:", userId);

    // Fetch allocator from MongoDB using userId
    const allocator = await Allocator.findOne({ userId: userId });

    if (!allocator) {
      return res.status(404).json({
        success: false,
        error:
          "Allocator not found. Please ensure you have an allocator profile.",
      });
    }

    // BUG FIX: Only get issuers with ACTIVE offerings (not closed/cancelled)
    const offeringIssuers = await Offering.find({
      isActive: true,
      status: { $in: ["active", "published"] },
      isArchived: { $ne: true },
    }).distinct("issuerId");
    console.log("Active offering issuers:", offeringIssuers.length);

    const issuers = await Issuer.find({ userId: { $in: offeringIssuers } })
      .populate("userId", "-password -__v")
      .select("-__v -profilePicture") // PERF: Exclude large base64 fields
      .lean();
    for (let issuer of issuers) {
      const offerings = await Offering.find({ issuerId: issuer.userId , status: { $in: ['active', 'published'] } })
        .select('-__v -attachment')  // PERF: Exclude large attachment fields
        .lean();
      issuer.offerings = offerings;
    }
    //Create a map for quick lookup
    const issuerMap = new Map(
      issuers.map((issuer) => [issuer.issuerId, issuer])
    );
    // Build Elasticsearch query from allocator criteria
    const esQuery = buildIssuerMatchQuery(allocator, includePartialMatches);

    const searchResponse = await getEsClient().search({
      index: ISSUER_INDEX,
      body: {
        query: esQuery,
        size: maxResults,
        min_score: minScore,
        sort: [
          { _score: { order: "desc" } },
          { lastFundingDate: { order: "desc", missing: "_last" } },
          { createdAt: { order: "desc" } },
        ],
        _source: ["issuerId"],
      },
    });

    // Extract issuer IDs and scores from ES results
    const esMatches = searchResponse.hits.hits.map((hit) => ({
      issuerId: hit._source.issuerId,
      score: hit._score,
    }));
    // Combine ES scores with MongoDB data
    const matches = esMatches
      .map((esMatch) => {
        const issuer = issuerMap.get(esMatch.issuerId);
        if (!issuer) return null;

        return {
          id: issuer._id,
          score: esMatch.score,
          issuer: issuer,
          matchExplanation: explainMatch(allocator, issuer),
        };
      })
      .filter((match) => match !== null);

    return res.status(200).json({
      success: true,
      allocatorId,
      issuers,
     matches,
    });
  } catch (error) {
    console.error("Error in searchIssuersWithOffering:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to search issuers with offerings",
      details: error.message,
    });
  }
};

// ========================================
// HEALTH & STATS ENDPOINTS
// ========================================

/**
 * Health check endpoint for Elasticsearch
 */
export const checkElasticsearchHealth = async (req, res) => {
  try {
    const health = await getEsClient().cluster.health();
    const issuersExists = await getEsClient().indices.exists({
      index: ISSUER_INDEX,
    });
    const allocatorsExists = await getEsClient().indices.exists({
      index: ALLOCATOR_INDEX,
    });

    return res.status(200).json({
      success: true,
      elasticsearch: {
        status: health.status,
        numberOfNodes: health.number_of_nodes,
        activeShards: health.active_shards,
        indices: {
          issuers: issuersExists,
          allocators: allocatorsExists,
        },
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: "Elasticsearch connection failed",
      details: error.message,
    });
  }
};

/**
 * Get matching statistics
 */
export const getMatchingStats = async (req, res) => {
  try {
    const { allocatorId } = req.query;

    if (!allocatorId) {
      return res.status(400).json({
        success: false,
        error: "Allocator ID is required",
      });
    }

    const allocator = await Allocator.findOne({ allocatorId: allocatorId });
    if (!allocator) {
      return res.status(404).json({
        success: false,
        error: "Allocator not found",
      });
    }

    // Get aggregations
    const esQuery = buildIssuerMatchQuery(allocator, true);

    const aggregations = await getEsClient().search({
      index: ISSUER_INDEX,
      body: {
        query: esQuery,
        size: 0,
        aggs: {
          by_sector: { terms: { field: "sector", size: 10 } },
          by_stage: { terms: { field: "dealStage", size: 10 } },
          by_region: { terms: { field: "regions", size: 10 } },
          by_country: { terms: { field: "headquarters.country", size: 10 } },
          avg_funding: { avg: { field: "targetRaiseAmount" } },
          total_funding: { sum: { field: "targetRaiseAmount" } },
        },
      },
    });

    return res.status(200).json({
      success: true,
      allocatorId,
      stats: {
        totalMatches: aggregations.hits.total.value,
        bySector: aggregations.aggregations.by_sector.buckets,
        byStage: aggregations.aggregations.by_stage.buckets,
        byRegion: aggregations.aggregations.by_region.buckets,
        byCountry: aggregations.aggregations.by_country.buckets,
        avgFunding: aggregations.aggregations.avg_funding.value,
        totalFunding: aggregations.aggregations.total_funding.value,
      },
    });
  } catch (error) {
    console.error("Error in getMatchingStats:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to get matching statistics",
      details: error.message,
    });
  }
};

// ========================================
// BULK SYNC ENDPOINTS (For migrations/reindexing)
// ========================================

/**
 * Bulk sync all issuers with their offerings to ES
 * Useful for initial setup or full refresh
 *
 * NOTE: This temporarily disables auto-sync to prevent duplicate syncs
 *
 * @route   POST /api/matching/bulk-sync-issuers
 */
export const bulkSyncIssuersToES = async (req, res) => {
  try {
    const { limit = 100, skip = 0 } = req.body;

    // Temporarily disable auto-sync during bulk operation
    setAutoSyncEnabled(false);

    // Get all issuers
    const issuers = await Issuer.find({}).skip(skip).limit(limit).lean();

    let totalSynced = 0;
    let totalErrors = 0;
    const errors = [];

    // Helper to get offerings for an issuer
    const getOfferings = async (issuerId) => {
      return await Offering.find({ issuerId }).lean();
    };

    for (const issuer of issuers) {
      try {
        const result = await syncIssuerService(issuer, {
          getOfferings,
          skipIfDisabled: false,
        });

        if (result.success) {
          totalSynced += result.syncedCount || 1;
        } else {
          totalErrors++;
          errors.push({
            issuerId: issuer.issuerId,
            error: result.error,
          });
        }
      } catch (err) {
        totalErrors++;
        errors.push({
          issuerId: issuer.issuerId,
          error: err.message,
        });
      }
    }

    // Refresh index to make documents searchable
    await getEsClient().indices.refresh({ index: ISSUER_INDEX });

    // Re-enable auto-sync
    setAutoSyncEnabled(true);

    return res.status(200).json({
      success: true,
      message: "Bulk sync completed",
      totalProcessed: issuers.length,
      totalSynced,
      totalErrors,
      errors: errors.length > 0 ? errors.slice(0, 10) : undefined,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Re-enable auto-sync even on error
    setAutoSyncEnabled(true);

    console.error("Error in bulkSyncIssuersToES:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to bulk sync issuers",
      details: error.message,
    });
  }
};

/**
 * Bulk sync all allocators to ES
 * Useful for initial setup or full refresh
 *
 * @route   POST /api/matching/bulk-sync-allocators
 */
export const bulkSyncAllocatorsToES = async (req, res) => {
  try {
    const { limit = 100, skip = 0 } = req.body;

    // Temporarily disable auto-sync during bulk operation
    setAutoSyncEnabled(false);

    // Get all allocators
    const allocators = await Allocator.find({}).skip(skip).limit(limit).lean();

    // Use the bulk sync function from the service
    const result = await bulkSyncAllocators(allocators);

    // Refresh index to make documents searchable
    await getEsClient().indices.refresh({ index: ALLOCATOR_INDEX });

    // Re-enable auto-sync
    setAutoSyncEnabled(true);

    return res.status(200).json({
      success: true,
      message: "Bulk sync completed",
      totalProcessed: allocators.length,
      totalSynced: result.synced,
      totalErrors: allocators.length - result.synced,
      errors: result.errors?.slice(0, 10),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Re-enable auto-sync even on error
    setAutoSyncEnabled(true);

    console.error("Error in bulkSyncAllocatorsToES:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to bulk sync allocators",
      details: error.message,
    });
  }
};

// ========================================
// QUERY BUILDERS
// ========================================

/**
 * Build Elasticsearch query to find issuers matching allocator criteria
 * Uses only the 8 specified criteria for matching
 */
function buildIssuerMatchQuery(allocator, includePartialMatches = true) {
  const must = [];
  const should = [];
  const mustNot = [];

  // Operating status filter (should be active)
  should.push({
    term: {
      operatingStatus: {
        value: "active",
      },
    },
  });

  // 1. SECTOR MATCHING (HIGHEST PRIORITY)
  if (allocator.sectors && allocator.sectors.length > 0) {
    should.push({
      terms: {
        sector: allocator.sectors,
        boost: 1.0,
      },
    });
  }

  // 2. INDUSTRY MATCHING (HIGH PRIORITY)
  // Allocator has industries and targetIndustry arrays, Issuer has industry (array) and industries array
  const allocatorIndustries = [
    ...toFlatArray(allocator.industries),
    ...toFlatArray(allocator.targetIndustry),
  ];

  if (allocatorIndustries.length > 0) {
    should.push({
      terms: {
        industry: allocatorIndustries,
        boost: 1.0,
      },
    });

    should.push({
      terms: {
        industries: allocatorIndustries,
        boost: 1.0,
      },
    });
  }

  // 3. DEAL STAGE / FUNDRAISING STAGE MATCHING (HIGH PRIORITY)
  if (allocator.dealStage && allocator.dealStage.length > 0) {
    should.push({
      terms: {
        dealStage: allocator.dealStage,
        boost: 1.0,
      },
    });
  }

  // 4. INVESTMENT INSTRUMENT MATCHING (MEDIUM-HIGH PRIORITY)
  if (
    allocator.investmentInstrument &&
    allocator.investmentInstrument.length > 0
  ) {
    should.push({
      terms: {
        investmentInstrument: allocator.investmentInstrument,
        boost: 1.0,
      },
    });
  }

  // 5. REGIONS MATCHING (MEDIUM-HIGH PRIORITY)
  if (allocator.regions && allocator.regions.length > 0) {
    should.push({
      terms: {
        regions: allocator.regions,
        boost: 1.0,
      },
    });
  }

  // 6. ISSUER GEOGRAPHY PREFERENCE MATCHING (MEDIUM PRIORITY)
  if (
    allocator.issuerGeographyPreference &&
    allocator.issuerGeographyPreference.length > 0
  ) {
    should.push({
      terms: {
        "issuerGeographyPreference.withinRegions":
          allocator.issuerGeographyPreference,
        boost: 1.0,
      },
    });
  }

  if (
    allocator.geographicFocusCountry &&
    allocator.geographicFocusCountry.length > 0
  ) {
    should.push({
      terms: {
        "headquarters.country": allocator.geographicFocusCountry,
        boost: 1.0,
      },
    });
  }

  if (
    allocator.geographicFocusContinent &&
    allocator.geographicFocusContinent.length > 0
  ) {
    should.push({
      terms: {
        "headquarters.continent": allocator.geographicFocusContinent,
        boost: 1.0,
      },
    });
  }

  // Geographic exclusions (MUST NOT)
  if (
    allocator.geographicExclusionCountry &&
    allocator.geographicExclusionCountry.length > 0
  ) {
    mustNot.push({
      terms: {
        "headquarters.country": allocator.geographicExclusionCountry,
      },
    });
  }

  if (
    allocator.geographicExclusionContinent &&
    allocator.geographicExclusionContinent.length > 0
  ) {
    mustNot.push({
      terms: {
        "headquarters.continent": allocator.geographicExclusionContinent,
      },
    });
  }

  // 7. INVESTMENT TICKET SIZE MATCHING (MEDIUM PRIORITY)
  if (allocator.investmentTicketSize) {
    const { min, max } = allocator.investmentTicketSize;

    if (min || max) {
      const rangeConstraints = {};

      if (min) {
        rangeConstraints.gte = min;
      }
      if (max) {
        rangeConstraints.lte = max;
      }
      rangeConstraints.boost = 1.0;

      should.push({
        range: {
          targetRaiseAmount: rangeConstraints,
        },
      });
    }
  }

  // 8. INVESTMENT HORIZON MATCHING (MEDIUM PRIORITY)
  if (allocator.investmentHorizon) {
    should.push({
      term: {
        investmentHorizon: {
          value: allocator.investmentHorizon,
          boost: 1.0,
        },
      },
    });
  }

  const query = {
    bool: {
      must: must.length > 0 ? must : undefined,
      should: should.length > 0 ? should : undefined,
      must_not: mustNot.length > 0 ? mustNot : undefined,
    },
  };

  if (should.length > 0) {
    query.bool.minimum_should_match = 0;
  }

  Object.keys(query.bool).forEach((key) => {
    if (query.bool[key] === undefined) {
      delete query.bool[key];
    }
  });

  if (Object.keys(query.bool).length === 0) {
    return { match_all: {} };
  }

  return query;
}

/**
 * Build Elasticsearch query to find allocators matching an issuer
 */
function buildAllocatorMatchQuery(issuer, offering = null) {
  const must = [];
  const should = [];
  const mustNot = [];

  const getValue = (offeringField, issuerField) => {
    if (offering && offering[offeringField] != null) {
      return offering[offeringField];
    }
    return issuer[issuerField];
  };

  should.push({
    term: {
      isActive: {
        value: true,
      },
    },
  });

  // 1. SECTOR MATCHING
  const sector = getValue("sector", "sector");
  const sectorArray = toFlatArray(sector);
  if (sectorArray.length > 0) {
    should.push({
      terms: {
        sectors: sectorArray,
        boost: 1.0,
      },
    });
  }

  // 2. INDUSTRY MATCHING (HIGH PRIORITY)
  // Offering has 'industry' (could be string OR array), Issuer has 'industry' (ARRAY) and 'industries' (ARRAY)
  // Allocator has 'industries' and 'targetIndustry' arrays
  // FIX: Use toFlatArray to handle array fields properly and prevent nested arrays
  const industry = getValue("industry", "industry");
  const issuerIndustries = [
    ...toFlatArray(industry), // Safely flatten - handles array OR string
    ...toFlatArray(issuer.industries),
  ];

  if (issuerIndustries.length > 0) {
    should.push({
      terms: {
        industries: issuerIndustries,
        boost: 1.0,
      },
    });

    should.push({
      terms: {
        targetIndustry: issuerIndustries,
        boost: 1.0,
      },
    });
  }

  // 3. DEAL STAGE MATCHING
  const dealStage = getValue("dealStage", "dealStage");
  const dealStageArray = toFlatArray(dealStage);
  if (dealStageArray.length > 0) {
    should.push({
      terms: {
        dealStage: dealStageArray,
        boost: 1.0,
      },
    });
  }

  // 4. INVESTMENT INSTRUMENT MATCHING
  let instruments = [];
  if (offering && offering.instrumentType) {
    instruments = [offering.instrumentType];
  } else if (
    issuer.investmentInstrument &&
    issuer.investmentInstrument.length > 0
  ) {
    instruments = issuer.investmentInstrument;
  }

  if (instruments.length > 0) {
    should.push({
      terms: {
        investmentInstrument: instruments,
        boost: 1.0,
      },
    });
  }

  // 5. REGIONS MATCHING
  if (issuer.regions && issuer.regions.length > 0) {
    should.push({
      terms: {
        regions: issuer.regions,
        boost: 1.0,
      },
    });
  }

  // 6. GEOGRAPHY PREFERENCE MATCHING
  const headquarters = issuer.headquarters;

  if (headquarters) {
    if (headquarters.country) {
      should.push({
        terms: {
          geographicFocusCountry: [headquarters.country],
          boost: 1.0,
        },
      });

      mustNot.push({
        terms: {
          geographicExclusionCountry: [headquarters.country],
        },
      });
    }

    if (headquarters.continent) {
      should.push({
        terms: {
          geographicFocusContinent: [headquarters.continent],
          boost: 1.0,
        },
      });

      mustNot.push({
        terms: {
          geographicExclusionContinent: [headquarters.continent],
        },
      });
    }
  }

  if (
    issuer.issuerGeographyPreference &&
    issuer.issuerGeographyPreference.withinRegions
  ) {
    should.push({
      terms: {
        issuerGeographyPreference:
          issuer.issuerGeographyPreference.withinRegions,
        boost: 1.0,
      },
    });
  }

  // 7. INVESTMENT TICKET SIZE MATCHING
  let targetAmount = null;
  if (offering && offering.totalRaiseAmount) {
    targetAmount =
      typeof offering.totalRaiseAmount === "string"
        ? parseFloat(offering.totalRaiseAmount)
        : offering.totalRaiseAmount;
  } else if (issuer.targetRaiseAmount) {
    targetAmount = issuer.targetRaiseAmount;
  }

  if (targetAmount && !isNaN(targetAmount)) {
    should.push({
      range: {
        "investmentTicketSize.min": {
          lte: targetAmount,
          boost: 1.0,
        },
      },
    });

    should.push({
      range: {
        "investmentTicketSize.max": {
          gte: targetAmount,
          boost: 1.0,
        },
      },
    });
  }

  // 8. INVESTMENT HORIZON MATCHING
  if (issuer.investmentHorizon) {
    should.push({
      term: {
        investmentHorizon: {
          value: issuer.investmentHorizon,
          boost: 1.0,
        },
      },
    });
  }

  const query = {
    bool: {
      must: must.length > 0 ? must : undefined,
      should: should.length > 0 ? should : undefined,
      must_not: mustNot.length > 0 ? mustNot : undefined,
    },
  };

  if (should.length > 0) {
    query.bool.minimum_should_match = 0;
  }

  Object.keys(query.bool).forEach((key) => {
    if (query.bool[key] === undefined) {
      delete query.bool[key];
    }
  });

  if (Object.keys(query.bool).length === 0) {
    return { match_all: {} };
  }

  return query;
}

/**
 * Build Elasticsearch query for ad-hoc allocator search
 */
function buildAllocatorSearchQuery(criteria) {
  const must = [];
  const should = [];
  const mustNot = [];

  // 1. SECTOR MATCHING
  if (criteria.sectors && criteria.sectors.length > 0) {
    should.push({
      terms: {
        sectors: criteria.sectors,
        boost: 1.0,
      },
    });
  }

  // 2. INDUSTRY MATCHING
  if (criteria.industries && criteria.industries.length > 0) {
    should.push({
      terms: {
        industries: criteria.industries,
        boost: 1.0,
      },
    });
  }

  if (criteria.targetIndustry && criteria.targetIndustry.length > 0) {
    should.push({
      terms: {
        targetIndustry: criteria.targetIndustry,
        boost: 1.0,
      },
    });
  }

  // 3. DEAL STAGE MATCHING
  if (criteria.dealStage && criteria.dealStage.length > 0) {
    should.push({
      terms: {
        dealStage: criteria.dealStage,
        boost: 1.0,
      },
    });
  }

  // 4. INVESTMENT INSTRUMENT MATCHING
  if (
    criteria.investmentInstrument &&
    criteria.investmentInstrument.length > 0
  ) {
    should.push({
      terms: {
        investmentInstrument: criteria.investmentInstrument,
        boost: 1.0,
      },
    });
  }

  // 5. REGIONS MATCHING
  if (criteria.regions && criteria.regions.length > 0) {
    should.push({
      terms: {
        regions: criteria.regions,
        boost: 1.0,
      },
    });
  }

  // 6. GEOGRAPHY PREFERENCE MATCHING
  if (
    criteria.geographicFocusCountry &&
    criteria.geographicFocusCountry.length > 0
  ) {
    should.push({
      terms: {
        geographicFocusCountry: criteria.geographicFocusCountry,
        boost: 1.0,
      },
    });
  }

  if (
    criteria.geographicFocusContinent &&
    criteria.geographicFocusContinent.length > 0
  ) {
    should.push({
      terms: {
        geographicFocusContinent: criteria.geographicFocusContinent,
        boost: 1.0,
      },
    });
  }

  if (
    criteria.issuerGeographyPreference &&
    criteria.issuerGeographyPreference.length > 0
  ) {
    should.push({
      terms: {
        issuerGeographyPreference: criteria.issuerGeographyPreference,
        boost: 1.0,
      },
    });
  }

  // 7. INVESTMENT TICKET SIZE MATCHING
  if (criteria.investmentTicketSize) {
    const { min, max } = criteria.investmentTicketSize;

    if (min !== undefined) {
      should.push({
        range: {
          "investmentTicketSize.min": {
            lte: min,
            boost: 1.0,
          },
        },
      });
    }

    if (max !== undefined) {
      should.push({
        range: {
          "investmentTicketSize.max": {
            gte: max,
            boost: 1.0,
          },
        },
      });
    }
  }

  // 8. INVESTMENT HORIZON MATCHING
  if (criteria.investmentHorizon) {
    should.push({
      term: {
        investmentHorizon: {
          value: criteria.investmentHorizon,
          boost: 1.0,
        },
      },
    });
  }

  // Status filters
  if (criteria.offlineStatus !== undefined) {
    must.push({
      term: {
        offlineStatus: {
          value: criteria.offlineStatus,
        },
      },
    });
  }

  if (criteria.isActive !== undefined) {
    must.push({
      term: {
        isActive: {
          value: criteria.isActive,
        },
      },
    });
  }

  const query = {
    bool: {
      must: must.length > 0 ? must : undefined,
      should: should.length > 0 ? should : undefined,
      must_not: mustNot.length > 0 ? mustNot : undefined,
    },
  };

  if (should.length > 0) {
    query.bool.minimum_should_match = 0;
  }

  Object.keys(query.bool).forEach((key) => {
    if (query.bool[key] === undefined) {
      delete query.bool[key];
    }
  });

  if (Object.keys(query.bool).length === 0) {
    return { match_all: {} };
  }

  return query;
}

// ========================================
// HELPER FUNCTIONS
// ========================================

/**
 * Apply additional filters to matches after ES query and MongoDB retrieval
 */
function applyAdditionalFilters(matches, filters, entityType = "issuer") {
  if (!filters || filters.length === 0) {
    return matches;
  }

  return matches.filter((match) => {
    const entity = match[entityType];

    return filters.every((filter) => {
      const { field, operator, value } = filter;
      const fieldValue = getNestedValue(entity, field);

      switch (operator) {
        case "equals":
          return fieldValue === value;
        case "not_equals":
          return fieldValue !== value;
        case "contains":
          if (Array.isArray(fieldValue)) {
            return fieldValue.includes(value);
          }
          if (typeof fieldValue === "string") {
            return fieldValue.toLowerCase().includes(value.toLowerCase());
          }
          return false;
        case "not_contains":
          if (Array.isArray(fieldValue)) {
            return !fieldValue.includes(value);
          }
          if (typeof fieldValue === "string") {
            return !fieldValue.toLowerCase().includes(value.toLowerCase());
          }
          return true;
        case "in":
          return Array.isArray(value) && value.includes(fieldValue);
        case "not_in":
          return Array.isArray(value) && !value.includes(fieldValue);
        case "array_contains_any":
          if (!Array.isArray(fieldValue) || !Array.isArray(value)) return false;
          return value.some((v) => fieldValue.includes(v));
        case "array_contains_all":
          if (!Array.isArray(fieldValue) || !Array.isArray(value)) return false;
          return value.every((v) => fieldValue.includes(v));
        case "gte":
          return fieldValue >= value;
        case "lte":
          return fieldValue <= value;
        case "gt":
          return fieldValue > value;
        case "lt":
          return fieldValue < value;
        case "range":
          const { min, max } = value;
          const passesMin = min === undefined || fieldValue >= min;
          const passesMax = max === undefined || fieldValue <= max;
          return passesMin && passesMax;
        case "exists":
          const exists = fieldValue !== undefined && fieldValue !== null;
          return value ? exists : !exists;
        case "regex":
          if (typeof fieldValue !== "string") return false;
          const regex = new RegExp(value);
          return regex.test(fieldValue);
        default:
          console.warn(`Unknown filter operator: ${operator}`);
          return true;
      }
    });
  });
}

/**
 * Get nested value from object using dot notation
 */
function getNestedValue(obj, path) {
  if (!obj || !path) return undefined;

  return path.split(".").reduce((current, key) => {
    return current?.[key];
  }, obj);
}

/**
 * Explain why an issuer matched an allocator
 */
function explainMatch(allocator, issuer, offering = null) {
  const matches = {
    strongMatches: [],
    goodMatches: [],
    weakMatches: [],
    offeringOverrides: [],
  };

  const fromOffering = (field) => {
    if (offering && offering[field] != null) {
      matches.offeringOverrides.push(field);
      return true;
    }
    return false;
  };

  // 1. Sector match
  const sector = fromOffering("sector") ? offering.sector : issuer.sector;
  const sectorArray = toFlatArray(sector);
  if (sectorArray.some((s) => allocator.sectors?.includes(s))) {
    matches.strongMatches.push("Sector match");
  }

  // 2. Industry match
  const industry = fromOffering("industry")
    ? offering.industry
    : issuer.industry;
  const allocatorIndustries = [
    ...toFlatArray(allocator.industries),
    ...toFlatArray(allocator.targetIndustry),
  ];
  const issuerIndustries = [
    ...toFlatArray(industry),
    ...toFlatArray(issuer.industries),
  ];

  if (allocatorIndustries.some((ind) => issuerIndustries.includes(ind))) {
    matches.strongMatches.push("Industry match");
  }

  // 3. Deal stage match
  const dealStage = fromOffering("dealStage")
    ? offering.dealStage
    : issuer.dealStage;
  const dealStageArray = toFlatArray(dealStage);
  if (dealStageArray.some((ds) => allocator.dealStage?.includes(ds))) {
    matches.strongMatches.push("Funding stage match");
  }

  // 4. Investment instrument match
  let instruments = [];
  if (offering && offering.instrumentType) {
    fromOffering("instrumentType");
    instruments = [offering.instrumentType];
  } else if (issuer.investmentInstrument) {
    instruments = issuer.investmentInstrument;
  }

  if (
    allocator.investmentInstrument?.some((inst) => instruments.includes(inst))
  ) {
    matches.goodMatches.push("Investment instrument match");
  }

  // 5. Region match
  if (allocator.regions?.some((r) => issuer.regions?.includes(r))) {
    matches.goodMatches.push("Region match");
  }

  // 6. Geography match
  if (
    allocator.geographicFocusCountry?.includes(issuer.headquarters?.country)
  ) {
    matches.goodMatches.push("Country match");
  }

  if (
    allocator.geographicFocusContinent?.includes(issuer.headquarters?.continent)
  ) {
    matches.goodMatches.push("Continent match");
  }

  // 7. Investment ticket size match
  let targetAmount = null;
  if (offering && offering.totalRaiseAmount) {
    fromOffering("totalRaiseAmount");
    targetAmount =
      typeof offering.totalRaiseAmount === "string"
        ? parseFloat(offering.totalRaiseAmount)
        : offering.totalRaiseAmount;
  } else {
    targetAmount = issuer.targetRaiseAmount;
  }

  if (targetAmount && allocator.investmentTicketSize) {
    const { min, max } = allocator.investmentTicketSize;
    const inRange =
      (!min || targetAmount >= min) && (!max || targetAmount <= max);

    if (inRange) {
      matches.goodMatches.push("Investment size in range");
    }
  }

  // 8. Investment horizon match
  if (allocator.investmentHorizon === issuer.investmentHorizon) {
    matches.goodMatches.push("Investment horizon match");
  }

  return matches;
}

/**
 * Explain why an allocator matched an issuer
 */
function explainAllocatorMatch(allocator, issuer, offering = null) {
  return explainMatch(allocator, issuer, offering);
}

/**
 * Extract active filters from allocator/criteria
 */
function extractActiveFilters(allocator) {
  const filters = {};

  if (allocator.sectors?.length) filters.sectors = allocator.sectors;
  if (allocator.industries?.length) filters.industries = allocator.industries;
  if (allocator.targetIndustry?.length)
    filters.targetIndustry = allocator.targetIndustry;
  if (allocator.dealStage?.length) filters.dealStage = allocator.dealStage;
  if (allocator.investmentInstrument?.length)
    filters.investmentInstrument = allocator.investmentInstrument;
  if (allocator.regions?.length) filters.regions = allocator.regions;
  if (allocator.geographicFocusCountry?.length)
    filters.geographicFocusCountry = allocator.geographicFocusCountry;
  if (allocator.geographicFocusContinent?.length)
    filters.geographicFocusContinent = allocator.geographicFocusContinent;
  if (allocator.issuerGeographyPreference?.length)
    filters.issuerGeographyPreference = allocator.issuerGeographyPreference;
  if (allocator.investmentTicketSize)
    filters.investmentTicketSize = allocator.investmentTicketSize;
  if (allocator.investmentHorizon)
    filters.investmentHorizon = allocator.investmentHorizon;

  return filters;
}

// ========================================
// EXPORTS
// ========================================

export default {
  // Matching endpoints
  matchIssuersToAllocator,
  matchAllocatorsToIssuer,
  searchIssuersWithCriteria,
  searchAllocatorsWithCriteria,
  searchIssuersWithOffering,

  // Health & Stats
  checkElasticsearchHealth,
  getMatchingStats,

  // Bulk sync (for migrations - kept for admin use)
  bulkSyncIssuersToES,
  bulkSyncAllocatorsToES,
};
