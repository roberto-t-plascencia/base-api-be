// routes/blockchain.js
// Blockchain/tokenization routes with explorer endpoints

import express from 'express';
import { protect } from '../middleware/auth.js';

// Core blockchain operations
import {
  healthCheck,
  enrollIdentity,
  tokenizeOffering,
  reserveTokens,
  distributeTokens,
  getOfferingTransactions,
  getDealTransactions,
  getBalance,
  getTokenDetails,
  // Deal-level endpoints
  tokenizeDeal,
  distributeTokensForDeal,
  getDealBalance,
  getDealTokenDetails,
} from '../controllers/blockchainController.js';

// Explorer endpoints
import {
  getDealExplorer,
  getTransactionDetails,
  getDealTokenHolders,
  getRecentTransactions,
  getTokenizedDeals,
} from '../controllers/blockchainExplorerController.js';

const router = express.Router();

// ============================================
// HEALTH CHECK (no auth)
// ============================================
router.get('/health', healthCheck);

// ============================================
// IDENTITY MANAGEMENT
// ============================================
router.post('/identity/enroll', protect, enrollIdentity);

// ============================================
// EXPLORER ENDPOINTS (for frontend display)
// ============================================

/**
 * @route   GET /api/blockchain/explorer/tokenized-deals
 * @desc    List all tokenized deals with transaction counts (for finding test data)
 * @query   limit - max results (default: 20, max: 100)
 * @access  Public
 */
router.get('/explorer/tokenized-deals', getTokenizedDeals);

/**
 * @route   GET /api/blockchain/explorer/deals/:dealId
 * @desc    Get comprehensive token info and transaction history for a deal
 * @query   limit - number of transactions (default: 10, max: 100)
 * @query   offset - pagination offset (default: 0)
 * @query   type - filter by tx type (MINT, TRANSFER, BURN)
 * @access  Public (no auth required for viewing)
 */
router.get('/explorer/deals/:dealId', getDealExplorer);

/**
 * @route   GET /api/blockchain/explorer/deals/:dealId/holders
 * @desc    Get token holder balances for a deal
 * @access  Private (requires blockchain query)
 */
router.get('/explorer/deals/:dealId/holders', protect, getDealTokenHolders);

/**
 * @route   GET /api/blockchain/explorer/transactions/:txId
 * @desc    Get detailed transaction info by txID or blockchainTxID
 * @access  Public
 */
router.get('/explorer/transactions/:txId', getTransactionDetails);

/**
 * @route   GET /api/blockchain/explorer/transactions/recent
 * @desc    Get recent transactions across all deals
 * @query   limit - number of transactions (default: 20, max: 100)
 * @query   type - filter by tx type
 * @access  Public
 */
router.get('/explorer/recent', getRecentTransactions);

// ============================================
// DEAL-LEVEL TOKENIZATION (recommended)
// ============================================

/**
 * @route   POST /api/blockchain/deals/:dealId/tokenize
 * @desc    Mint tokens for a specific deal
 * @body    { symbol, totalTokens, pricePerToken }
 * @access  Private (issuer only)
 */
router.post('/deals/:dealId/tokenize', protect, tokenizeDeal);

/**
 * @route   POST /api/blockchain/deals/:dealId/distribute
 * @desc    Transfer all deal tokens to allocator
 * @access  Private
 */
router.post('/deals/:dealId/distribute', protect, distributeTokensForDeal);

/**
 * @route   GET /api/blockchain/deals/:dealId/balance
 * @desc    Get token balance for current user on a deal
 * @access  Private
 */
router.get('/deals/:dealId/balance', protect, getDealBalance);

/**
 * @route   GET /api/blockchain/deals/:dealId/token
 * @desc    Get token details for a deal
 * @access  Private
 */
router.get('/deals/:dealId/token', protect, getDealTokenDetails);

/**
 * @route   GET /api/blockchain/deals/:dealId/transactions
 * @desc    Get all transactions for a deal (raw format)
 * @access  Private
 */
router.get('/deals/:dealId/transactions', protect, getDealTransactions);

/**
 * @route   POST /api/blockchain/deals/:dealId/reserve
 * @desc    Reserve tokens for a deal (prepares for tokenization)
 * @body    { amount, totalTokens?, pricePerToken?, symbol? }
 * @access  Private
 */
router.post('/deals/:dealId/reserve', protect, reserveTokens);

// ============================================
// OFFERING-LEVEL TOKENIZATION (legacy/deprecated)
// ============================================

/**
 * @deprecated Use /deals/:dealId/tokenize instead
 * @route   POST /api/blockchain/offerings/:offeringId/tokenize
 */
router.post('/offerings/:offeringId/tokenize', protect, tokenizeOffering);

/**
 * @route   GET /api/blockchain/offerings/:offerID/transactions
 * @desc    Get transactions for an offering
 * @access  Private
 */
router.get('/offerings/:offerID/transactions', protect, getOfferingTransactions);

// ============================================
// GENERIC TOKEN QUERIES
// ============================================

/**
 * @route   GET /api/blockchain/tokens/:tokenID
 * @desc    Get token details by tokenID
 * @access  Private
 */
router.get('/tokens/:tokenID', protect, getTokenDetails);

/**
 * @route   GET /api/blockchain/balance/:tokenID
 * @desc    Get balance for current user on a token
 * @access  Private
 */
router.get('/balance/:tokenID', protect, getBalance);

// ============================================
// LEGACY ENDPOINTS (for backward compatibility)
// ============================================

/**
 * @deprecated Use /deals/:dealId/distribute instead
 */
router.post('/deals/:dealId/distribute-legacy', protect, distributeTokens);

export default router;
