// controllers/blockchainController.js
// UPDATED: Deal-level tokenization endpoints

import { tokenizationService } from '../services/tokenizationService.js';

/**
 * Extract meaningful error details from various error types
 * Handles: Axios errors, standard errors, blockchain errors
 */
function extractErrorDetails(error, context = '') {
  const details = {
    message: error.message || 'Unknown error',
    context,
    code: error.code || error.statusCode || null,
  };

  // Axios error (HTTP call to external service)
  if (error.response) {
    details.message = error.response.data?.message 
      || error.response.data?.error 
      || `External service error: ${error.response.status}`;
    details.statusCode = error.response.status;
    details.serviceError = error.response.data;
  }
  
  // Axios network error (service unreachable)
  else if (error.request && !error.response) {
    details.message = 'Blockchain service unreachable. Please try again later.';
    details.code = 'SERVICE_UNAVAILABLE';
  }

  // Mongoose/MongoDB errors
  else if (error.name === 'ValidationError') {
    details.message = `Validation failed: ${Object.values(error.errors).map(e => e.message).join(', ')}`;
    details.code = 'VALIDATION_ERROR';
  }
  
  // JWT/Auth errors
  else if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    details.message = 'Authentication failed. Please log in again.';
    details.code = 'AUTH_ERROR';
  }

  return details;
}

/**
 * Health check
 * GET /api/blockchain/health
 */
export const healthCheck = async (req, res) => {
  try {
    const health = await tokenizationService.healthCheck();
    const allHealthy = health.identity === 'ok' && health.tx === 'ok';
    res.status(allHealthy ? 200 : 503).json({
      status: allHealthy ? 'healthy' : 'degraded',
      services: health,
    });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'healthCheck');
    console.error('[blockchainController] healthCheck error:', errorDetails);
    res.status(503).json({ 
      status: 'unhealthy', 
      error: errorDetails.message,
      code: errorDetails.code 
    });
  }
};

/**
 * Enroll user with blockchain identity
 * POST /api/blockchain/identity/enroll
 */
export const enrollIdentity = async (req, res) => {
  try {
    // Validate user is authenticated
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required. Please provide a valid Bearer token.',
        code: 'AUTH_REQUIRED'
      });
    }

    const userId = req.user._id.toString();
    const role = req.user.userType === 'issuer' ? 'issuer' : 'allocator';
    
    console.log(`[blockchainController] Enrolling identity for user ${userId} with role ${role}`);
    
    const result = await tokenizationService.ensureUserIdentity(userId, role);
    
    res.json({ success: true, ...result });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'enrollIdentity');
    console.error('[blockchainController] enrollIdentity error:', {
      userId: req.user?._id,
      role: req.user?.userType,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: 'Failed to enroll blockchain identity'
    });
  }
};

// ============================================
// DEAL-LEVEL TOKENIZATION ENDPOINTS
// ============================================

/**
 * Tokenize a deal (mint tokens for this specific deal)
 * POST /api/blockchain/deals/:dealId/tokenize
 */
export const tokenizeDeal = async (req, res) => {
  try {
    const { dealId } = req.params;
    const { symbol, totalTokens, pricePerToken } = req.body;
    
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }
    
    const issuerId = req.user._id.toString();

    // Validation with specific messages
    const missingFields = [];
    if (!symbol) missingFields.push('symbol');
    if (!totalTokens) missingFields.push('totalTokens');
    if (!pricePerToken) missingFields.push('pricePerToken');
    
    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        error: `Missing required fields: ${missingFields.join(', ')}`,
        code: 'VALIDATION_ERROR',
        requiredFields: ['symbol', 'totalTokens', 'pricePerToken']
      });
    }

    console.log(`[blockchainController] Tokenizing deal ${dealId} for issuer ${issuerId}`);

    const result = await tokenizationService.tokenizeDeal(dealId, issuerId, {
      symbol,
      totalTokens: Number(totalTokens),
      pricePerToken: Number(pricePerToken),
    });

    res.json({ success: true, ...result });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'tokenizeDeal');
    console.error('[blockchainController] tokenizeDeal error:', {
      dealId: req.params.dealId,
      issuerId: req.user?._id,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to tokenize deal ${req.params.dealId}`
    });
  }
};

/**
 * Distribute tokens for a deal (transfer to allocator)
 * POST /api/blockchain/deals/:dealId/distribute
 */
export const distributeTokensForDeal = async (req, res) => {
  try {
    const { dealId } = req.params;
    
    console.log(`[blockchainController] Distributing tokens for deal ${dealId}`);
    
    const result = await tokenizationService.distributeTokensForDeal(dealId);
    
    res.json({ success: true, ...result });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'distributeTokensForDeal');
    console.error('[blockchainController] distributeTokensForDeal error:', {
      dealId: req.params.dealId,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to distribute tokens for deal ${req.params.dealId}`
    });
  }
};

/**
 * Get token balance for a deal
 * GET /api/blockchain/deals/:dealId/balance
 */
export const getDealBalance = async (req, res) => {
  try {
    const { dealId } = req.params;
    
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }
    
    const userId = req.user._id.toString();
    
    const balance = await tokenizationService.getBalanceForDeal(userId, dealId);
    
    res.json({ success: true, dealId, userId, balance });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'getDealBalance');
    console.error('[blockchainController] getDealBalance error:', {
      dealId: req.params.dealId,
      userId: req.user?._id,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to get balance for deal ${req.params.dealId}`
    });
  }
};

/**
 * Get token details for a deal
 * GET /api/blockchain/deals/:dealId/token
 */
export const getDealTokenDetails = async (req, res) => {
  try {
    const { dealId } = req.params;
    
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }
    
    const userId = req.user._id.toString();
    
    const token = await tokenizationService.getTokenDetailsForDeal(userId, dealId);
    
    if (!token) {
      return res.status(404).json({ 
        success: false, 
        error: `Token not found for deal ${dealId}`,
        code: 'NOT_FOUND'
      });
    }
    
    res.json({ success: true, dealId, token });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'getDealTokenDetails');
    console.error('[blockchainController] getDealTokenDetails error:', {
      dealId: req.params.dealId,
      userId: req.user?._id,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to get token details for deal ${req.params.dealId}`
    });
  }
};

// ============================================
// LEGACY OFFERING-LEVEL ENDPOINTS (DEPRECATED)
// ============================================

/**
 * @deprecated Use tokenizeDeal() instead
 * Tokenize an offering (mint tokens)
 * POST /api/blockchain/offerings/:offeringId/tokenize
 */
export const tokenizeOffering = async (req, res) => {
  try {
    const { offeringId } = req.params;
    const { symbol, totalTokens, pricePerToken } = req.body;
    
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }
    
    const issuerId = req.user._id.toString();

    // Validation with specific messages
    const missingFields = [];
    if (!symbol) missingFields.push('symbol');
    if (!totalTokens) missingFields.push('totalTokens');
    if (!pricePerToken) missingFields.push('pricePerToken');
    
    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        error: `Missing required fields: ${missingFields.join(', ')}`,
        code: 'VALIDATION_ERROR',
        requiredFields: ['symbol', 'totalTokens', 'pricePerToken']
      });
    }

    console.log(`[blockchainController] ⚠️ DEPRECATED: Tokenizing offering ${offeringId} for issuer ${issuerId}`);
    console.log(`[blockchainController] Consider using /api/blockchain/deals/:dealId/tokenize instead`);

    const result = await tokenizationService.tokenizeOffering(offeringId, issuerId, {
      symbol,
      totalTokens: Number(totalTokens),
      pricePerToken: Number(pricePerToken),
    });

    res.json({ 
      success: true, 
      ...result,
      warning: 'This endpoint is deprecated. Use /api/blockchain/deals/:dealId/tokenize for deal-level tokenization.'
    });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'tokenizeOffering');
    console.error('[blockchainController] tokenizeOffering error:', {
      offeringId: req.params.offeringId,
      issuerId: req.user?._id,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to tokenize offering ${req.params.offeringId}`
    });
  }
};

/**
 * Reserve tokens for a deal (when allocator commits)
 * POST /api/blockchain/deals/:dealId/reserve
 */
export const reserveTokens = async (req, res) => {
  try {
    const { dealId } = req.params;
    const { amount, totalTokens, pricePerToken, symbol } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'A positive amount is required',
        code: 'VALIDATION_ERROR'
      });
    }

    console.log(`[blockchainController] Reserving tokens for deal ${dealId} with amount ${amount}`);

    const result = await tokenizationService.reserveTokens(dealId, Number(amount), {
      totalTokens: totalTokens ? Number(totalTokens) : undefined,
      pricePerToken: pricePerToken ? Number(pricePerToken) : undefined,
      symbol,
    });
    
    res.json({ success: true, ...result });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'reserveTokens');
    console.error('[blockchainController] reserveTokens error:', {
      dealId: req.params.dealId,
      amount: req.body.amount,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to reserve tokens for deal ${req.params.dealId}`
    });
  }
};

/**
 * @deprecated Use distributeTokensForDeal() instead
 * Distribute tokens to allocator (when deal completes)
 * POST /api/blockchain/deals/:dealId/distribute-legacy
 */
export const distributeTokens = async (req, res) => {
  try {
    const { dealId } = req.params;
    
    console.log(`[blockchainController] ⚠️ DEPRECATED: Distributing tokens for deal ${dealId} (legacy)`);
    
    const result = await tokenizationService.distributeTokens(dealId);
    
    res.json({ 
      success: true, 
      ...result,
      warning: 'This endpoint is deprecated. Use /api/blockchain/deals/:dealId/distribute for deal-level distribution.'
    });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'distributeTokens');
    console.error('[blockchainController] distributeTokens error:', {
      dealId: req.params.dealId,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to distribute tokens for deal ${req.params.dealId}`
    });
  }
};

/**
 * Get transactions for an offering
 * GET /api/blockchain/offerings/:offerID/transactions
 */
export const getOfferingTransactions = async (req, res) => {
  try {
    const { offerID } = req.params;
    
    if (!offerID) {
      return res.status(400).json({
        success: false,
        error: 'Offering ID is required',
        code: 'VALIDATION_ERROR'
      });
    }
    
    const transactions = await tokenizationService.getTransactionsByOffer(offerID);
    
    res.json({ success: true, offerID, transactions, count: transactions.length });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'getOfferingTransactions');
    console.error('[blockchainController] getOfferingTransactions error:', {
      offerID: req.params.offerID,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to get transactions for offering ${req.params.offerID}`
    });
  }
};

/**
 * Get transactions for a deal
 * GET /api/blockchain/deals/:dealId/transactions
 */
export const getDealTransactions = async (req, res) => {
  try {
    const { dealId } = req.params;
    
    if (!dealId) {
      return res.status(400).json({
        success: false,
        error: 'Deal ID is required',
        code: 'VALIDATION_ERROR'
      });
    }
    
    const transactions = await tokenizationService.getTransactionsByDeal(dealId);
    
    res.json({ success: true, dealId, transactions, count: transactions.length });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'getDealTransactions');
    console.error('[blockchainController] getDealTransactions error:', {
      dealId: req.params.dealId,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to get transactions for deal ${req.params.dealId}`
    });
  }
};

/**
 * Get token balance for current user (generic - works with any tokenID)
 * GET /api/blockchain/balance/:tokenID
 */
export const getBalance = async (req, res) => {
  try {
    const { tokenID } = req.params;
    
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }
    
    if (!tokenID) {
      return res.status(400).json({
        success: false,
        error: 'Token ID is required',
        code: 'VALIDATION_ERROR'
      });
    }
    
    const userId = req.user._id.toString();
    
    const balance = await tokenizationService.getBalance(userId, tokenID);
    
    res.json({ success: true, tokenID, userId, balance });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'getBalance');
    console.error('[blockchainController] getBalance error:', {
      tokenID: req.params.tokenID,
      userId: req.user?._id,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to get balance for token ${req.params.tokenID}`
    });
  }
};

/**
 * Get token details (generic - works with any tokenID)
 * GET /api/blockchain/tokens/:tokenID
 */
export const getTokenDetails = async (req, res) => {
  try {
    const { tokenID } = req.params;
    
    if (!req.user || !req.user._id) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }
    
    if (!tokenID) {
      return res.status(400).json({
        success: false,
        error: 'Token ID is required',
        code: 'VALIDATION_ERROR'
      });
    }
    
    const userId = req.user._id.toString();
    
    const token = await tokenizationService.getTokenDetails(userId, tokenID);
    
    if (!token) {
      return res.status(404).json({ 
        success: false, 
        error: `Token not found: ${tokenID}`,
        code: 'NOT_FOUND'
      });
    }
    
    res.json({ success: true, tokenID, token });
  } catch (error) {
    const errorDetails = extractErrorDetails(error, 'getTokenDetails');
    console.error('[blockchainController] getTokenDetails error:', {
      tokenID: req.params.tokenID,
      userId: req.user?._id,
      error: errorDetails
    });
    res.status(500).json({ 
      success: false, 
      error: errorDetails.message,
      code: errorDetails.code,
      context: `Failed to get token details for ${req.params.tokenID}`
    });
  }
};
