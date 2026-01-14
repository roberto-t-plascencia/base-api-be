// controllers/blockchainExplorerController.js
// Blockchain Explorer endpoints for deal token transactions
// Provides structured data for frontend display

import { tokenizationService } from '../services/tokenizationService.js';
import Deal from '../models/Deal.js';
import User from '../models/User.js';
import Transaction from '../models/blockchain/Transaction.js';

/**
 * Format a transaction for frontend display
 */
function formatTransaction(tx, dealInfo, userMap = {}) {
  const fromUser = userMap[tx.from?.toString()] || {};
  const toUser = userMap[tx.to?.toString()] || {};
  
  // Determine transaction description based on type
  let description = '';
  let icon = '';
  let color = '';
  
  switch (tx.txType) {
    case 'MINT':
      description = `Minted ${tx.amount.toLocaleString()} tokens for ${dealInfo?.tokenSymbol || 'deal'}`;
      icon = 'plus-circle';
      color = 'green';
      break;
    case 'TRANSFER':
      description = `Transferred ${tx.amount.toLocaleString()} tokens`;
      icon = 'arrow-right';
      color = 'blue';
      break;
    case 'BURN':
      description = `Burned ${tx.amount.toLocaleString()} tokens`;
      icon = 'fire';
      color = 'red';
      break;
    case 'RESERVE':
      description = `Reserved ${tx.amount.toLocaleString()} tokens`;
      icon = 'lock';
      color = 'yellow';
      break;
    default:
      description = `${tx.txType}: ${tx.amount.toLocaleString()} tokens`;
      icon = 'activity';
      color = 'gray';
  }

  return {
    // Transaction identifiers
    id: tx._id.toString(),
    txID: tx.txID,
    blockchainTxID: tx.blockTxID,
    
    // Transaction type and description
    type: tx.txType,
    typeLabel: formatTypeLabel(tx.txType),
    description,
    icon,
    color,
    
    // Amount and token info
    amount: tx.amount,
    amountFormatted: tx.amount.toLocaleString(),
    tokenSymbol: dealInfo?.tokenSymbol || tx.metadata?.symbol || 'TKN',
    
    // Participants
    from: {
      id: tx.from?.toString(),
      address: tx.metadata?.fromAddress || formatBlockchainAddress(tx.from),
      name: fromUser.companyName || fromUser.name || 'Unknown',
      type: fromUser.userType || 'unknown',
    },
    to: {
      id: tx.to?.toString(),
      address: tx.metadata?.toAddress || formatBlockchainAddress(tx.to),
      name: toUser.companyName || toUser.name || 'Unknown',
      type: toUser.userType || 'unknown',
    },
    
    // Timestamps
    timestamp: tx.timestamp || tx.createdAt,
    timestampFormatted: formatTimestamp(tx.timestamp || tx.createdAt),
    relativeTime: getRelativeTime(tx.timestamp || tx.createdAt),
    
    // Additional metadata
    metadata: {
      pricePerToken: tx.metadata?.pricePerToken,
      tokenType: tx.metadata?.tokenType,
      dealId: tx.dealId?.toString(),
      ...tx.metadata,
    },
    
    // Status (for future use with pending transactions)
    status: 'confirmed',
    confirmations: tx.blockTxID ? 1 : 0,
  };
}

/**
 * Format transaction type label
 */
function formatTypeLabel(txType) {
  const labels = {
    'MINT': 'Token Minting',
    'TRANSFER': 'Token Transfer',
    'BURN': 'Token Burn',
    'RESERVE': 'Token Reservation',
  };
  return labels[txType] || txType;
}

/**
 * Format blockchain address for display
 */
function formatBlockchainAddress(userId) {
  if (!userId) return null;
  const fullId = `acct:${userId}_CLOUD`;
  // Truncate for display: acct:xxxx...xxxx_CLOUD
  if (fullId.length > 24) {
    return `${fullId.slice(0, 12)}...${fullId.slice(-8)}`;
  }
  return fullId;
}

/**
 * Format timestamp for display
 */
function formatTimestamp(date) {
  if (!date) return null;
  return new Date(date).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

/**
 * Get relative time string
 */
function getRelativeTime(date) {
  if (!date) return null;
  
  const now = new Date();
  const then = new Date(date);
  const diffMs = now - then;
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffSecs < 60) return 'just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} week${Math.floor(diffDays / 7) !== 1 ? 's' : ''} ago`;
  return `${Math.floor(diffDays / 30)} month${Math.floor(diffDays / 30) !== 1 ? 's' : ''} ago`;
}

/**
 * Get deal token explorer data
 * GET /api/blockchain/explorer/deals/:dealId
 * 
 * Returns comprehensive token information and transaction history
 * 
 * Query params:
 *   - limit: number of transactions (default: 10, max: 100)
 *   - offset: pagination offset (default: 0)
 *   - type: filter by transaction type (MINT, TRANSFER, BURN, etc.)
 */
export const getDealExplorer = async (req, res) => {
  try {
    const { dealId } = req.params;
    const { 
      limit = 10, 
      offset = 0, 
      type = null 
    } = req.query;

    // Validate limit
    const parsedLimit = Math.min(Math.max(1, parseInt(limit) || 10), 100);
    const parsedOffset = Math.max(0, parseInt(offset) || 0);

    if (!dealId) {
      return res.status(400).json({
        success: false,
        error: 'Deal ID is required',
        code: 'VALIDATION_ERROR',
      });
    }

    // Fetch deal information
    const deal = await Deal.findById(dealId)
      .populate('issuerId', 'name companyName userType email')
      .populate('allocatorId', 'name companyName userType email')
      .lean();

    if (!deal) {
      return res.status(404).json({
        success: false,
        error: `Deal not found: ${dealId}`,
        code: 'NOT_FOUND',
      });
    }

    // Check if deal is tokenized
    if (!deal.isTokenized) {
      return res.status(400).json({
        success: false,
        error: 'Deal is not tokenized',
        code: 'NOT_TOKENIZED',
        deal: {
          id: deal._id.toString(),
          status: deal.status,
          isTokenized: false,
        },
      });
    }

    // Build transaction query
    const txQuery = { dealId: deal._id };
    if (type) {
      txQuery.txType = type.toUpperCase();
    }

    // Count total transactions
    const totalCount = await Transaction.countDocuments(txQuery);

    // Fetch transactions with pagination
    const transactions = await Transaction.find(txQuery)
      .sort({ timestamp: -1, createdAt: -1 })
      .skip(parsedOffset)
      .limit(parsedLimit)
      .lean();

    // Collect unique user IDs for name resolution
    const userIds = new Set();
    transactions.forEach(tx => {
      if (tx.from) userIds.add(tx.from.toString());
      if (tx.to) userIds.add(tx.to.toString());
    });

    // Fetch user details
    const users = await User.find({ 
      _id: { $in: Array.from(userIds) } 
    }).select('name companyName userType').lean();

    const userMap = {};
    users.forEach(user => {
      userMap[user._id.toString()] = user;
    });

    // Format deal info for response
    const dealInfo = {
      id: deal._id.toString(),
      dealTokenID: deal.dealTokenID,
      tokenSymbol: deal.tokenSymbol || `TKN${dealId.slice(-6).toUpperCase()}`,
      totalTokens: deal.totalTokens,
      tokensReserved: deal.tokensReserved,
      pricePerToken: deal.pricePerToken,
      status: deal.status,
      isTokenized: deal.isTokenized,
      tokenizedAt: deal.tokenizedAt,
      blockchainTxID: deal.blockchainTxID,
      distributionTxID: deal.distributionTxID,
    };

    // Format transactions for frontend
    const formattedTransactions = transactions.map(tx => 
      formatTransaction(tx, dealInfo, userMap)
    );

    // Calculate transaction summary
    const summary = {
      totalTransactions: totalCount,
      mintCount: await Transaction.countDocuments({ ...txQuery, txType: 'MINT' }),
      transferCount: await Transaction.countDocuments({ ...txQuery, txType: 'TRANSFER' }),
      burnCount: await Transaction.countDocuments({ ...txQuery, txType: 'BURN' }),
      totalMinted: 0,
      totalTransferred: 0,
      totalBurned: 0,
    };

    // Calculate totals from all transactions (not just paginated)
    const allTxs = await Transaction.find(txQuery).select('txType amount').lean();
    allTxs.forEach(tx => {
      switch (tx.txType) {
        case 'MINT':
          summary.totalMinted += tx.amount || 0;
          break;
        case 'TRANSFER':
          summary.totalTransferred += tx.amount || 0;
          break;
        case 'BURN':
          summary.totalBurned += tx.amount || 0;
          break;
      }
    });

    // Participants info
    const participants = {
      issuer: {
        id: deal.issuerId?._id?.toString() || deal.issuerId?.toString(),
        name: deal.issuerId?.companyName || deal.issuerId?.name || 'Unknown Issuer',
        type: 'issuer',
      },
      allocator: deal.allocatorId ? {
        id: deal.allocatorId?._id?.toString() || deal.allocatorId?.toString(),
        name: deal.allocatorId?.companyName || deal.allocatorId?.name || 'Unknown Allocator',
        type: 'allocator',
      } : null,
    };

    res.json({
      success: true,
      deal: dealInfo,
      participants,
      summary,
      transactions: formattedTransactions,
      pagination: {
        total: totalCount,
        limit: parsedLimit,
        offset: parsedOffset,
        hasMore: parsedOffset + parsedLimit < totalCount,
        nextOffset: parsedOffset + parsedLimit < totalCount ? parsedOffset + parsedLimit : null,
      },
    });

  } catch (error) {
    console.error('[blockchainExplorerController] getDealExplorer error:', {
      dealId: req.params.dealId,
      error: error.message,
      stack: error.stack,
    });
    
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch deal explorer data',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Get transaction details by transaction ID
 * GET /api/blockchain/explorer/transactions/:txId
 */
export const getTransactionDetails = async (req, res) => {
  try {
    const { txId } = req.params;

    if (!txId) {
      return res.status(400).json({
        success: false,
        error: 'Transaction ID is required',
        code: 'VALIDATION_ERROR',
      });
    }

    // Find by txID (our internal ID) or blockTxID (blockchain ID)
    const transaction = await Transaction.findOne({
      $or: [
        { txID: txId },
        { blockTxID: txId },
        { _id: txId },
      ],
    }).lean();

    if (!transaction) {
      return res.status(404).json({
        success: false,
        error: `Transaction not found: ${txId}`,
        code: 'NOT_FOUND',
      });
    }

    // Get deal info if available
    let dealInfo = null;
    if (transaction.dealId) {
      const deal = await Deal.findById(transaction.dealId)
        .select('dealTokenID tokenSymbol totalTokens pricePerToken status')
        .lean();
      if (deal) {
        dealInfo = {
          id: deal._id.toString(),
          dealTokenID: deal.dealTokenID,
          tokenSymbol: deal.tokenSymbol,
          status: deal.status,
        };
      }
    }

    // Get user info
    const userIds = [transaction.from, transaction.to].filter(Boolean);
    const users = await User.find({ _id: { $in: userIds } })
      .select('name companyName userType')
      .lean();
    
    const userMap = {};
    users.forEach(user => {
      userMap[user._id.toString()] = user;
    });

    const formattedTx = formatTransaction(transaction, dealInfo, userMap);

    res.json({
      success: true,
      transaction: formattedTx,
      deal: dealInfo,
      raw: {
        mongoId: transaction._id.toString(),
        blockchainTxId: transaction.blockTxID,
        fullMetadata: transaction.metadata,
      },
    });

  } catch (error) {
    console.error('[blockchainExplorerController] getTransactionDetails error:', {
      txId: req.params.txId,
      error: error.message,
    });
    
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch transaction details',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Get token holder balances for a deal
 * GET /api/blockchain/explorer/deals/:dealId/holders
 */
export const getDealTokenHolders = async (req, res) => {
  try {
    const { dealId } = req.params;

    if (!req.user || !req.user._id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
        code: 'AUTH_REQUIRED',
      });
    }

    const deal = await Deal.findById(dealId)
      .populate('issuerId', 'name companyName')
      .populate('allocatorId', 'name companyName')
      .lean();

    if (!deal) {
      return res.status(404).json({
        success: false,
        error: `Deal not found: ${dealId}`,
        code: 'NOT_FOUND',
      });
    }

    if (!deal.isTokenized || !deal.dealTokenID) {
      return res.status(400).json({
        success: false,
        error: 'Deal is not tokenized',
        code: 'NOT_TOKENIZED',
      });
    }

    const userId = req.user._id.toString();
    const holders = [];

    // Get issuer balance
    if (deal.issuerId) {
      try {
        const issuerBalance = await tokenizationService.getBalanceForDeal(
          deal.issuerId._id?.toString() || deal.issuerId.toString(),
          dealId
        );
        holders.push({
          id: deal.issuerId._id?.toString() || deal.issuerId.toString(),
          name: deal.issuerId.companyName || deal.issuerId.name || 'Issuer',
          type: 'issuer',
          balance: issuerBalance,
          balanceFormatted: issuerBalance.toLocaleString(),
          percentage: deal.totalTokens ? ((issuerBalance / deal.totalTokens) * 100).toFixed(2) : 0,
        });
      } catch (err) {
        console.warn(`Could not get issuer balance: ${err.message}`);
      }
    }

    // Get allocator balance
    if (deal.allocatorId) {
      try {
        const allocatorBalance = await tokenizationService.getBalanceForDeal(
          deal.allocatorId._id?.toString() || deal.allocatorId.toString(),
          dealId
        );
        holders.push({
          id: deal.allocatorId._id?.toString() || deal.allocatorId.toString(),
          name: deal.allocatorId.companyName || deal.allocatorId.name || 'Allocator',
          type: 'allocator',
          balance: allocatorBalance,
          balanceFormatted: allocatorBalance.toLocaleString(),
          percentage: deal.totalTokens ? ((allocatorBalance / deal.totalTokens) * 100).toFixed(2) : 0,
        });
      } catch (err) {
        console.warn(`Could not get allocator balance: ${err.message}`);
      }
    }

    res.json({
      success: true,
      dealId,
      dealTokenID: deal.dealTokenID,
      tokenSymbol: deal.tokenSymbol,
      totalSupply: deal.totalTokens,
      holders,
      holderCount: holders.length,
    });

  } catch (error) {
    console.error('[blockchainExplorerController] getDealTokenHolders error:', {
      dealId: req.params.dealId,
      error: error.message,
    });
    
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch token holders',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Get recent transactions across all deals (admin/overview)
 * GET /api/blockchain/explorer/transactions/recent
 */
export const getRecentTransactions = async (req, res) => {
  try {
    const { limit = 20, type = null } = req.query;
    const parsedLimit = Math.min(Math.max(1, parseInt(limit) || 20), 100);

    const query = {};
    if (type) {
      query.txType = type.toUpperCase();
    }

    const transactions = await Transaction.find(query)
      .sort({ timestamp: -1, createdAt: -1 })
      .limit(parsedLimit)
      .lean();

    // Collect deal IDs and user IDs
    const dealIds = new Set();
    const userIds = new Set();
    
    transactions.forEach(tx => {
      if (tx.dealId) dealIds.add(tx.dealId.toString());
      if (tx.from) userIds.add(tx.from.toString());
      if (tx.to) userIds.add(tx.to.toString());
    });

    // Fetch deals
    const deals = await Deal.find({ _id: { $in: Array.from(dealIds) } })
      .select('dealTokenID tokenSymbol status')
      .lean();
    
    const dealMap = {};
    deals.forEach(deal => {
      dealMap[deal._id.toString()] = deal;
    });

    // Fetch users
    const users = await User.find({ _id: { $in: Array.from(userIds) } })
      .select('name companyName userType')
      .lean();
    
    const userMap = {};
    users.forEach(user => {
      userMap[user._id.toString()] = user;
    });

    // Format transactions
    const formattedTransactions = transactions.map(tx => {
      const dealInfo = tx.dealId ? dealMap[tx.dealId.toString()] : null;
      return formatTransaction(tx, dealInfo, userMap);
    });

    res.json({
      success: true,
      transactions: formattedTransactions,
      count: formattedTransactions.length,
    });

  } catch (error) {
    console.error('[blockchainExplorerController] getRecentTransactions error:', error.message);
    
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch recent transactions',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * List all tokenized deals (for finding test data)
 * GET /api/blockchain/explorer/tokenized-deals
 * 
 * Query params:
 *   - limit: max results (default: 20, max: 100)
 */
export const getTokenizedDeals = async (req, res) => {
  try {
    const { limit = 20 } = req.query;
    const parsedLimit = Math.min(Math.max(1, parseInt(limit) || 20), 100);

    // Find deals that are tokenized
    const deals = await Deal.find({
      isTokenized: true,
    })
      .select('dealTokenID tokenSymbol totalTokens tokensReserved pricePerToken status isTokenized blockchainTxID distributionTxID tokenizedAt issuerId allocatorId')
      .populate('issuerId', 'companyName name')
      .populate('allocatorId', 'companyName name')
      .sort({ tokenizedAt: -1 })
      .limit(parsedLimit)
      .lean();

    // Get transaction counts for each deal
    const dealsWithCounts = await Promise.all(
      deals.map(async (deal) => {
        const txCount = await Transaction.countDocuments({ dealId: deal._id });
        return {
          id: deal._id.toString(),
          dealTokenID: deal.dealTokenID,
          tokenSymbol: deal.tokenSymbol,
          totalTokens: deal.totalTokens,
          pricePerToken: deal.pricePerToken,
          status: deal.status,
          isTokenized: deal.isTokenized,
          hasBlockchainTx: !!deal.blockchainTxID,
          hasDistribution: !!deal.distributionTxID,
          tokenizedAt: deal.tokenizedAt,
          transactionCount: txCount,
          issuer: deal.issuerId ? {
            id: deal.issuerId._id?.toString(),
            name: deal.issuerId.companyName || deal.issuerId.name,
          } : null,
          allocator: deal.allocatorId ? {
            id: deal.allocatorId._id?.toString(),
            name: deal.allocatorId.companyName || deal.allocatorId.name,
          } : null,
        };
      })
    );

    // Get total count
    const totalCount = await Deal.countDocuments({ isTokenized: true });

    // Get overall transaction stats
    const txStats = await Transaction.aggregate([
      { $group: { _id: '$txType', count: { $sum: 1 } } },
    ]);

    res.json({
      success: true,
      deals: dealsWithCounts,
      count: dealsWithCounts.length,
      totalTokenizedDeals: totalCount,
      transactionStats: txStats.reduce((acc, curr) => {
        acc[curr._id] = curr.count;
        return acc;
      }, {}),
    });

  } catch (error) {
    console.error('[blockchainExplorerController] getTokenizedDeals error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch tokenized deals',
      code: 'INTERNAL_ERROR',
    });
  }
};

export default {
  getDealExplorer,
  getTransactionDetails,
  getDealTokenHolders,
  getRecentTransactions,
  getTokenizedDeals,
};
