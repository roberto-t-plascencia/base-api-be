// services/tokenizationService.js
// Bridges AlphaHub Deal workflow with Hyperledger Fabric
// UPDATED: Deal-level tokenization (each deal has its own token)

import { blockchainClient } from './blockchainClient.js';
import User from '../models/User.js';
import Offering from '../models/Offering.js';
import Deal from '../models/Deal.js';
import Transaction from '../models/blockchain/Transaction.js';
import { v4 as uuidv4 } from 'uuid';

class TokenizationService {
  
  // ============================================
  // USER ENROLLMENT (delegates to User model)
  // ============================================
  
  /**
   * Ensure user has blockchain identity
   */
  async ensureUserIdentity(userId, role) {
    const user = await User.findById(userId);
    if (!user) throw new Error(`User not found: ${userId}`);

    // Already enrolled in our system
    if (user.blockchainEnrolled && user.blockchainEnrollmentId) {
      return { enrolled: true, created: false };
    }

    let enrollmentSecret;
    
    // Step 1: Register with CA (may already be registered)
    try {
      // Mark enrollment started (concurrency lock)
      await User.findByIdAndUpdate(userId, {
        blockchainEnrollmentStarted: new Date(),
        blockchainRole: role,
      });
      
      const registerResult = await blockchainClient.registerUser(userId, role);
      enrollmentSecret = registerResult.enrollmentSecret;
      
      // Store secret in case we need to retry enrollment
      await User.findByIdAndUpdate(userId, {
        blockchainEnrollmentSecret: enrollmentSecret,
      });
      
    } catch (err) {
      // Check if already registered (code 74 from Fabric CA)
      if (err.message && err.message.includes('already registered')) {
        console.log(`[tokenizationService] User ${userId} already registered in CA, checking wallet...`);
        
        // User is registered but we don't have blockchainEnrollmentId
        // Try to check if they have an identity in the wallet
        const hasIdentity = await blockchainClient.hasIdentity(userId);
        
        if (hasIdentity) {
          // Already fully enrolled, just update our record
          await User.findByIdAndUpdate(userId, {
            blockchainEnrolled: true,
            blockchainEnrollmentId: `acct:${userId}_CLOUD`,
            blockchainRole: role,
            blockchainEnrolledAt: new Date(),
          });
          return { enrolled: true, created: false, recoveredFromCA: true };
        }
        
        // Check if we have a stored secret from a previous attempt
        const userWithSecret = await User.findById(userId);
        if (userWithSecret.blockchainEnrollmentSecret) {
          enrollmentSecret = userWithSecret.blockchainEnrollmentSecret;
          console.log(`[tokenizationService] Found stored enrollment secret, attempting enroll...`);
        } else {
          // Registered but not enrolled and no secret - stuck state
          throw new Error(`User ${userId} is registered in CA but not enrolled. Contact admin to reset CA identity.`);
        }
      } else {
        throw err;
      }
    }
    
    // Step 2: Enroll to get certificate
    const enrollResult = await blockchainClient.enrollUser(
      userId,
      enrollmentSecret,
      role
    );

    // Update user record with successful enrollment
    await User.findByIdAndUpdate(userId, {
      blockchainEnrolled: true,
      blockchainEnrollmentId: `acct:${userId}_CLOUD`,
      blockchainRole: role,
      blockchainEnrolledAt: new Date(),
      blockchainEnrollmentSecret: null, // Clear secret after successful enrollment
    });

    return { enrolled: true, created: true, enrollmentId: `acct:${userId}_CLOUD` };
  }

  // ============================================
  // DEAL-LEVEL TOKENIZATION (MINT)
  // ============================================
  
  /**
   * Tokenize a deal - mints tokens on blockchain for THIS SPECIFIC DEAL
   * Each deal has its own unique token (deal-level tokenization)
   * 
   * @param {string} dealId - MongoDB Deal._id
   * @param {string} issuerId - Issuer's User._id
   * @param {Object} tokenParams - { symbol, totalTokens, pricePerToken }
   */
  async tokenizeDeal(dealId, issuerId, tokenParams) {
    // Ensure issuer has blockchain identity
    await this.ensureUserIdentity(issuerId, 'issuer');

    const deal = await Deal.findById(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);
    
    if (deal.issuerId.toString() !== issuerId.toString()) {
      throw new Error('Not authorized to tokenize this deal');
    }
    
    // Check if already minted on blockchain (deal-level check)
    if (deal.blockchainTxID) {
      throw new Error(`Deal already tokenized (txID: ${deal.blockchainTxID})`);
    }

    // Generate unique token ID for this deal
    const dealTokenID = `DEAL_${dealId}`;
    const { symbol, totalTokens, pricePerToken } = tokenParams;

    console.log(`[tokenizationService] Minting tokens for deal ${dealId}:`);
    console.log(`  - dealTokenID: ${dealTokenID}`);
    console.log(`  - symbol: ${symbol}`);
    console.log(`  - totalTokens: ${totalTokens}`);
    console.log(`  - pricePerToken: ${pricePerToken}`);

    // Mint tokens to issuer
    // FungibleToken:mint(tokenId, recipientUserId, amount)
    const recipientUserId = blockchainClient.formatBlockchainUserId(issuerId);
    
    const { txId, result } = await blockchainClient.submit(
      issuerId,
      'FungibleToken:mint',
      [dealTokenID, recipientUserId, totalTokens]
    );

    // Update Deal with mint info
    await Deal.findByIdAndUpdate(dealId, {
      isTokenized: true,  // Mark as tokenized AFTER successful mint
      dealTokenID,
      tokenSymbol: symbol,
      totalTokens,
      tokensReserved: totalTokens,  // All tokens belong to this deal
      pricePerToken,
      blockchainTxID: txId,
      tokenizedAt: new Date(),
    });

    // Create MINT transaction record
    const transaction = await Transaction.create({
      txID: uuidv4(),
      offerID: dealTokenID,  // Using dealTokenID as the offer identifier
      dealId: dealId,
      from: issuerId,
      to: issuerId,
      amount: totalTokens,
      txType: 'MINT',
      blockTxID: txId,
      metadata: { 
        symbol, 
        pricePerToken,
        tokenType: 'deal-level',
        dealId: dealId.toString(),
      },
    });

    console.log(`[tokenizationService] ✅ Tokens minted for deal ${dealId} (txID: ${txId})`);

    return { 
      dealTokenID, 
      txId, 
      transactionId: transaction.txID,
      totalTokens,
      symbol,
    };
  }

  // ============================================
  // DEAL-LEVEL TOKEN DISTRIBUTION (TRANSFER)
  // ============================================
  
  /**
   * Distribute tokens to allocator for a specific deal
   * Deal-level: Transfers ALL tokens minted for this deal to the allocator
   * 
   * @param {string} dealId - MongoDB Deal._id
   */
  async distributeTokensForDeal(dealId) {
    const deal = await Deal.findById(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    if (!deal.isTokenized) {
      throw new Error('Deal is not tokenized');
    }
    
    // Check if tokens have been minted (deal-level check)
    if (!deal.blockchainTxID) {
      throw new Error('Tokens not minted yet for this deal. Mint tokens first.');
    }
    
    // Check if already distributed
    if (deal.distributionTxID) {
      throw new Error(`Tokens already distributed for this deal (txID: ${deal.distributionTxID})`);
    }
    
    const dealTokenID = deal.dealTokenID;
    if (!dealTokenID) {
      throw new Error('Deal does not have a dealTokenID');
    }

    // Ensure allocator has blockchain identity
    await this.ensureUserIdentity(deal.allocatorId.toString(), 'allocator');

    // For deal-level tokenization, transfer ALL tokens to the allocator
    const tokensToTransfer = deal.totalTokens || deal.tokensReserved;
    
    if (!tokensToTransfer || tokensToTransfer <= 0) {
      throw new Error('No tokens to transfer for this deal');
    }

    console.log(`[tokenizationService] Distributing tokens for deal ${dealId}:`);
    console.log(`  - dealTokenID: ${dealTokenID}`);
    console.log(`  - tokensToTransfer: ${tokensToTransfer}`);
    console.log(`  - from: ${deal.issuerId}`);
    console.log(`  - to: ${deal.allocatorId}`);

    // Transfer tokens from issuer to allocator
    // FungibleToken:transfer(tokenId, from, to, amount)
    const senderUserId = blockchainClient.formatBlockchainUserId(deal.issuerId.toString());
    const recipientUserId = blockchainClient.formatBlockchainUserId(deal.allocatorId.toString());
    
    const { txId, result } = await blockchainClient.submit(
      deal.issuerId.toString(),
      'FungibleToken:transfer',
      [dealTokenID, senderUserId, recipientUserId, tokensToTransfer]
    );

    // Update Deal with distribution info
    await Deal.findByIdAndUpdate(dealId, {
      tokensDistributed: tokensToTransfer,
      distributionTxID: txId,
      distributedAt: new Date(),
      updateDate: new Date(),
    });

    // Create TRANSFER transaction record
    const transaction = await Transaction.create({
      txID: uuidv4(),
      offerID: dealTokenID,
      dealId: deal._id,
      from: deal.issuerId,
      to: deal.allocatorId,
      amount: tokensToTransfer,
      txType: 'TRANSFER',
      blockTxID: txId,
      metadata: {
        committedAmount: deal.committedAmount || deal.currentCommitment,
        pricePerToken: deal.pricePerToken,
        tokenType: 'deal-level',
      },
    });

    console.log(`[tokenizationService] ✅ Tokens distributed for deal ${dealId} (txID: ${txId})`);

    return { 
      txId, 
      transactionId: transaction.txID, 
      tokensTransferred: tokensToTransfer,
      dealTokenID,
      committedAmount: deal.committedAmount || deal.currentCommitment,
      pricePerToken: deal.pricePerToken,
    };
  }

  // ============================================
  // LEGACY: OFFERING-LEVEL METHODS (DEPRECATED)
  // ============================================
  // Kept for backward compatibility but should not be used
  // for new deal-level tokenization flow
  
  /**
   * @deprecated Use tokenizeDeal() instead
   * Tokenize an offering - mints tokens on blockchain
   */
  async tokenizeOffering(offeringId, issuerId, tokenParams, options = {}) {
    console.warn('[tokenizationService] ⚠️ tokenizeOffering() is deprecated. Use tokenizeDeal() for deal-level tokenization.');
    
    // Ensure issuer has blockchain identity
    await this.ensureUserIdentity(issuerId, 'issuer');

    const offering = await Offering.findById(offeringId);
    if (!offering) throw new Error(`Offering not found: ${offeringId}`);
    if (offering.issuerId.toString() !== issuerId.toString()) {
      throw new Error('Not authorized to tokenize this offering');
    }
    
    // If dealId provided, redirect to deal-level tokenization
    if (options.dealId) {
      console.log(`[tokenizationService] Redirecting to deal-level tokenization for deal ${options.dealId}`);
      return this.tokenizeDeal(options.dealId, issuerId, tokenParams);
    }
    
    // Check if already minted on blockchain (blockchainTxID is the proof)
    if (offering.blockchainTxID) {
      throw new Error('Offering already tokenized');
    }

    // Generate unique offer ID for blockchain
    const offerID = `OFFER_${offeringId}`;
    const { symbol, totalTokens, pricePerToken } = tokenParams;

    // Mint tokens to issuer
    const recipientUserId = blockchainClient.formatBlockchainUserId(issuerId);
    
    const { txId, result } = await blockchainClient.submit(
      issuerId,
      'FungibleToken:mint',
      [offerID, recipientUserId, totalTokens]
    );

    // Update Offering
    await Offering.findByIdAndUpdate(offeringId, {
      isTokenized: true,
      offerID,
      tokenSymbol: symbol,
      totalTokens,
      tokensAvailable: totalTokens,
      tokensSold: 0,
      pricePerToken,
      blockchainTxID: txId,
      tokenizedAt: new Date(),
      status: 'published',
    });

    // Create MINT transaction record
    const transaction = await Transaction.create({
      txID: uuidv4(),
      offerID,
      dealId: null,
      from: issuerId,
      to: issuerId,
      amount: totalTokens,
      txType: 'MINT',
      blockTxID: txId,
      metadata: { symbol, pricePerToken, tokenType: 'offering-level' },
    });

    return { offerID, txId, transactionId: transaction.txID };
  }

  /**
   * @deprecated Use distributeTokensForDeal() instead
   * Distribute tokens to allocator when deal is finalized (offering-level)
   */
  async distributeTokens(dealId) {
    console.warn('[tokenizationService] ⚠️ distributeTokens() is deprecated. Use distributeTokensForDeal() for deal-level tokenization.');
    
    const deal = await Deal.findById(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    // If deal has deal-level tokenization, redirect
    if (deal.dealTokenID && deal.blockchainTxID) {
      console.log(`[tokenizationService] Redirecting to deal-level distribution for deal ${dealId}`);
      return this.distributeTokensForDeal(dealId);
    }
    
    // Legacy offering-level distribution
    const offering = await Offering.findById(deal.offeringId);
    if (!offering) {
      throw new Error('Offering not found for this deal');
    }
    
    if (!offering.blockchainTxID) {
      throw new Error('Tokens not minted yet. Mint tokens first.');
    }
    
    const pricePerToken = deal.pricePerToken || offering.pricePerToken;
    if (!pricePerToken || pricePerToken <= 0) {
      throw new Error('No price per token set on deal or offering');
    }

    await this.ensureUserIdentity(deal.allocatorId.toString(), 'allocator');

    const committedAmount = deal.committedAmount || deal.currentCommitment || 0;
    if (!committedAmount || committedAmount <= 0) {
      throw new Error('No committed amount for this deal');
    }

    const tokensToTransfer = deal.tokensReserved || Math.floor(committedAmount / (pricePerToken / 100));
    
    if (tokensToTransfer <= 0) {
      throw new Error(`Cannot calculate tokens. committedAmount: ${committedAmount}, pricePerToken: ${pricePerToken}`);
    }

    if (tokensToTransfer > (offering.tokensAvailable || offering.totalTokens)) {
      throw new Error(`Insufficient tokens. Need ${tokensToTransfer}, available: ${offering.tokensAvailable || offering.totalTokens}`);
    }

    const senderUserId = blockchainClient.formatBlockchainUserId(deal.issuerId.toString());
    const recipientUserId = blockchainClient.formatBlockchainUserId(deal.allocatorId.toString());
    
    const { txId, result } = await blockchainClient.submit(
      deal.issuerId.toString(),
      'FungibleToken:transfer',
      [offering.offerID, senderUserId, recipientUserId, tokensToTransfer]
    );

    await Deal.findByIdAndUpdate(dealId, {
      tokensReserved: tokensToTransfer,
      updateDate: new Date(),
    });

    await Offering.findByIdAndUpdate(offering._id, {
      $inc: {
        tokensAvailable: -tokensToTransfer,
        tokensSold: tokensToTransfer,
      },
    });

    const transaction = await Transaction.create({
      txID: uuidv4(),
      offerID: offering.offerID,
      dealId: deal._id,
      from: deal.issuerId,
      to: deal.allocatorId,
      amount: tokensToTransfer,
      txType: 'TRANSFER',
      blockTxID: txId,
      metadata: {
        committedAmount,
        pricePerToken,
        tokenType: 'offering-level',
      },
    });

    return { 
      txId, 
      transactionId: transaction.txID, 
      tokensTransferred: tokensToTransfer,
      committedAmount,
      pricePerToken: offering.pricePerToken
    };
  }

  // ============================================
  // RESERVE TOKENS (when allocator commits)
  // ============================================
  
  /**
   * Reserve tokens for a deal (off-chain, no blockchain tx)
   * For deal-level tokenization, this just sets up the deal for tokenization
   * 
   * @param {string} dealId - MongoDB Deal._id
   * @param {number} amount - Capital amount committed
   * @param {Object} options - { totalTokens, pricePerToken, symbol }
   */
  async reserveTokens(dealId, amount, options = {}) {
    const deal = await Deal.findById(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    // For deal-level tokenization, we prepare the deal but don't touch offering
    const totalTokens = options.totalTokens || 100000;
    const pricePerToken = options.pricePerToken || 100;
    const symbol = options.symbol || `TKN${dealId.slice(-6).toUpperCase()}`;

    await Deal.findByIdAndUpdate(dealId, {
      isTokenized: true,
      dealTokenID: `DEAL_${dealId}`,
      tokenSymbol: symbol,
      totalTokens: totalTokens,
      tokensReserved: totalTokens,
      pricePerToken: pricePerToken,
      currentCommitment: amount,
      committedAmount: amount,
    });

    console.log(`[tokenizationService] Deal ${dealId} prepared for tokenization:`);
    console.log(`  - totalTokens: ${totalTokens}`);
    console.log(`  - pricePerToken: ${pricePerToken}`);
    console.log(`  - committedAmount: ${amount}`);

    return { 
      tokensReserved: totalTokens, 
      amount,
      dealTokenID: `DEAL_${dealId}`,
      symbol,
    };
  }

  // ============================================
  // QUERIES
  // ============================================
  
  /**
   * Get token balance for a deal
   */
  async getBalanceForDeal(userId, dealId) {
    const deal = await Deal.findById(dealId);
    if (!deal || !deal.dealTokenID) {
      throw new Error('Deal not found or not tokenized');
    }
    
    const blockchainUserId = blockchainClient.formatBlockchainUserId(userId);
    const { result } = await blockchainClient.evaluate(
      userId,
      'FungibleToken:balanceOf',
      [deal.dealTokenID, blockchainUserId]
    );
    return parseInt(result || '0', 10);
  }
  
  /**
   * Get token balance (generic - works with dealTokenID or offerID)
   */
  async getBalance(userId, tokenID) {
    const blockchainUserId = blockchainClient.formatBlockchainUserId(userId);
    const { result } = await blockchainClient.evaluate(
      userId,
      'FungibleToken:balanceOf',
      [tokenID, blockchainUserId]
    );
    return parseInt(result || '0', 10);
  }

  /**
   * Get token details for a deal
   */
  async getTokenDetailsForDeal(userId, dealId) {
    const deal = await Deal.findById(dealId);
    if (!deal || !deal.dealTokenID) {
      throw new Error('Deal not found or not tokenized');
    }
    
    const { result } = await blockchainClient.evaluate(
      userId,
      'FungibleToken:getToken',
      [deal.dealTokenID]
    );
    return result ? JSON.parse(result) : null;
  }
  
  /**
   * Get token details (generic)
   */
  async getTokenDetails(userId, tokenID) {
    const { result } = await blockchainClient.evaluate(
      userId,
      'FungibleToken:getToken',
      [tokenID]
    );
    return result ? JSON.parse(result) : null;
  }

  async getTransactionsByDeal(dealId) {
    return Transaction.find({ dealId }).sort({ timestamp: -1 });
  }

  async getTransactionsByOffer(offerID) {
    return Transaction.find({ offerID }).sort({ timestamp: -1 });
  }
  
  /**
   * Get all transactions for a deal token
   */
  async getTransactionsByDealToken(dealTokenID) {
    return Transaction.find({ offerID: dealTokenID }).sort({ timestamp: -1 });
  }

  async healthCheck() {
    const [identity, tx] = await Promise.allSettled([
      blockchainClient.identityHealth(),
      blockchainClient.txHealth(),
    ]);
    return {
      identity: identity.status === 'fulfilled' ? 'ok' : identity.reason?.message,
      tx: tx.status === 'fulfilled' ? 'ok' : tx.reason?.message,
    };
  }
}

export const tokenizationService = new TokenizationService();
export default tokenizationService;
