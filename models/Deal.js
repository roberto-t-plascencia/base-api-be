// models/Deal.js
// UPDATED: Per new spec - asset_transfer_status is now a separate field, not a status enum

import mongoose from "mongoose";

// ==========================================
// TOKENIZATION SERVICE (LAZY LOADED)
// ==========================================
let tokenizationService = null;
const initTokenizationService = async () => {
  try {
    const module = await import('../services/tokenizationService.js');
    tokenizationService = module.tokenizationService;
    console.log('✅ Deal model: Tokenization service loaded');
  } catch (err) {
    console.warn('⚠️ Deal model: Tokenization service not available:', err.message);
  }
};
// Initialize async - don't block model loading
initTokenizationService();

// Lazy import to avoid circular dependency
const getOfferingModel = () => mongoose.model('Offering');

const DealSchema = new mongoose.Schema(
  {
    // ==========================================
    // CORE RELATIONSHIPS (ORIGINAL)
    // ==========================================
    allocatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    issuerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: "Offering", required: true },

    // ==========================================
    // PIPELINE STATUS (UPDATED - NO asset_transfer_status)
    // ==========================================
    status: {
      type: String,
      enum: [
        // Pipeline stages (Kanban columns)
        "screening",              // Screening & Initial Review
        "due_diligence",          // Due Diligence
        "investment_approval",    // Investment Approval
        "term_sheet",             // Term Sheet Negotiation & Issuance
        "funding_closing",        // Funding Transfer & Closing
        "completed",              // Deal Completion (final kanban column)
        
        // Blockchain-specific statuses
        "closed",                 // For closed deals (legacy/intermediate)
        "published",              // For tokenized offers only (ready for commitments)
        "funded",                 // For completed tokenized deals only
      ],
      default: "screening",
      required: true,
      index: true
    },

    // ==========================================
    // NEW: ASSET TRANSFER STATUS (SEPARATE FIELD)
    // This is displayed in the UI but NOT a kanban column
    // ==========================================
    assetTransferStatus: {
      type: String,
      enum: [
        "regular",    // Issuer chose "Regular Certificate" 
        "digitized",  // Issuer chose "Digitize Equity"
        null
      ],
      default: null,
      index: true
    },

    // ==========================================
    // CARD METRICS (ORIGINAL - FOR KANBAN UI)
    // ==========================================
    committedAmount: { type: Number },      // This allocator's committed amount
    totalRaiseAmount: { type: Number },     // the denominator part $20M (from offering)
    alphaIqScore: { type: Number },         // "Alpha-IQ Score 85"
    matchPercent: { type: Number },         // "90% Strong Match" VERY IMPORTANT in UI
    investmentType: { type: String },       // "Common Share", etc
    roundStage: { type: String },           // "Series B" / "Series A" / etc
    grossMargin: { type: Number },          // "80%" etc
    valuationPreMoney: { type: Number },    // "$80M / $100M"
    minimumInvestment: { type: Number },    // "$2M"
    sector: { type: String, index: true },  // "HealthTech"
    hqLocation: { type: String },           // "Chicago, Illinois, USA"

    // ==========================================
    // DEAL COMPLETION INFO (ORIGINAL)
    // ==========================================
    dealDetails: {
      investmentInstrument: { type: String }, // "SAFE", "Equity", "Debt", etc
      allocatorName: { type: String },        // pull from allocator profile, can override
      investmentAmount: { type: Number },     // final invested amount for this allocator
      numberOfUnits: { type: Number },        // shares/units for this allocator
      closingDate: { type: Date },            // selected close date
    },

    // ==========================================
    // SETTLEMENT CHOICE (KEPT FOR BACKWARD COMPAT)
    // Now also syncs with assetTransferStatus
    // ==========================================
    settlementChoice: {
      type: String,
      enum: [
        "digitized_assets_transferred",       // "Digitized Assets Transferred"
        "regular_assets_transferred",         // "Regular Assets Transferred"
        null,
      ],
      default: null,
    },

    // ==========================================
    // AUDIT FIELDS (ORIGINAL)
    // ==========================================
    updateDate: { type: Date },               // when stage was last advanced
    remindersSent: {
      type: Number,
      default: 0,                             // issuer can "Remind Allocator" up to 3 total
    },
    lastReminderAt: { type: Date },
    isArchived: { type: Boolean, default: false }, // soft delete flag if allocator deletes card from board

    // ==========================================
    // BLOCKCHAIN / TOKENIZATION FIELDS
    // ==========================================
    // DEAL-LEVEL TOKENIZATION: Each deal has its own token
    
    // Company/Deal Information (for blockchain display - cached from offering)
    companyName: { type: String, index: true },
    companyLogo: { type: String },
    description: { type: String, maxlength: 5000 },
    highlights: [{ type: String }],
    
    // Financial Targets (cached from offering for display)
    targetRaiseAmount: { type: Number }, // Total amount to raise (similar to totalRaiseAmount)
    currentCommitment: { type: Number, default: 0 }, // This allocator's current commitment
    fundraisingDeadline: { type: Date },
    
    // Blockchain Tokenization Fields (DEAL-LEVEL)
    isTokenized: { type: Boolean, default: false, index: true },
    dealTokenID: { type: String, index: true },  // Blockchain token ID: DEAL_<dealId>
    tokenSymbol: { type: String },
    totalTokens: { type: Number },               // Total tokens minted for THIS deal
    pricePerToken: { type: Number },             // Price in cents
    valuation: { type: Number },                 // Company valuation
    vestingSchedule: { type: String },
    lockupPeriod: { type: Number },              // in days
    
    // Blockchain Transaction Tracking (DEAL-LEVEL)
    blockchainTxID: { type: String, index: true },  // Mint transaction ID (proof of minting)
    tokenizedAt: { type: Date },                    // When tokens were minted
    distributedAt: { type: Date },                  // When tokens were transferred to allocator
    distributionTxID: { type: String },             // Transfer transaction ID
    
    // Token amounts for this deal
    tokensReserved: { type: Number, default: 0 },   // Tokens allocated to this deal
    tokensDistributed: { type: Number, default: 0 }, // Tokens actually transferred
    
    // Legacy field (kept for backward compatibility with offering-level references)
    offerID: { type: String },
    
    // Industry/Market Info (for blockchain display)
    industry: { type: String },
    
    // Status Flags
    isActive: { type: Boolean, default: true, index: true },
    lastUpdated: { type: Date, default: Date.now },

  },
  { 
    timestamps: true,
    collection: 'deals'
  }
);

// ==========================================
// INDEXES
// ==========================================
DealSchema.index({ allocatorId: 1, issuerId: 1 });
DealSchema.index({ dealTokenID: 1 });
DealSchema.index({ status: 1, isTokenized: 1 });
DealSchema.index({ isTokenized: 1, isActive: 1 });
DealSchema.index({ sector: 1, status: 1 });
DealSchema.index({ offeringId: 1, status: 1 }); // For auto-complete queries
DealSchema.index({ blockchainTxID: 1 }); // For blockchain lookups
DealSchema.index({ assetTransferStatus: 1 }); // NEW: For asset transfer queries

// ==========================================
// VIRTUAL FIELDS
// ==========================================

// Percentage of this allocator's commitment vs minimum
DealSchema.virtual('commitmentProgress').get(function() {
  if (!this.minimumInvestment) return 0;
  const commitment = this.currentCommitment || this.committedAmount || 0;
  return Math.round((commitment / this.minimumInvestment) * 100);
});

// Check if this allocator has met minimum investment
DealSchema.virtual('meetsMinimum').get(function() {
  if (!this.minimumInvestment) return true;
  const commitment = this.currentCommitment || this.committedAmount || 0;
  return commitment >= this.minimumInvestment;
});

// Check if deal tokens have been minted
DealSchema.virtual('isMinted').get(function() {
  return !!this.blockchainTxID;
});

// Check if tokens have been distributed
DealSchema.virtual('isDistributed').get(function() {
  return !!this.distributionTxID;
});

// ==========================================
// INSTANCE METHODS
// ==========================================

// Update this allocator's commitment
DealSchema.methods.updateCommitment = async function(amount) {
  this.currentCommitment = amount;
  this.committedAmount = amount;
  return await this.save();
};

// ==========================================
// STATIC METHODS
// ==========================================

// Find tokenized deals
DealSchema.statics.findTokenizedDeals = function(filters = {}) {
  return this.find({ 
    isTokenized: true, 
    isActive: true,
    ...filters 
  });
};

// Find published offers
DealSchema.statics.findPublishedOffers = function() {
  return this.find({ 
    isTokenized: true, 
    status: 'published',
    isActive: true 
  });
};

// Find deals by issuer
DealSchema.statics.findDealsByIssuer = function(issuerId) {
  return this.find({ issuerId, isActive: true });
};

// Find deals by allocator
DealSchema.statics.findDealsByAllocator = function(allocatorId) {
  return this.find({ allocatorId, isActive: true });
};

// Find deals for a specific offering
DealSchema.statics.findDealsByOffering = function(offeringId) {
  return this.find({ offeringId, isActive: true });
};

// Find deal by blockchain token ID
DealSchema.statics.findByDealTokenID = function(dealTokenID) {
  return this.findOne({ dealTokenID });
};

// NEW: Find deals by asset transfer status
DealSchema.statics.findByAssetTransferStatus = function(assetTransferStatus) {
  return this.find({ assetTransferStatus, isActive: true });
};

// ==========================================
// PRE-SAVE MIDDLEWARE
// ==========================================
DealSchema.pre('save', function(next) {
  // Update lastUpdated timestamp
  if (this.isModified()) {
    this.lastUpdated = new Date();
    
    // Also update updateDate for compatibility
    this.updateDate = this.lastUpdated;
  }
  
  // Track status change for post-save hook
  if (this.isModified('status')) {
    this._statusChanged = true;
    this._previousStatus = this._original?.status;
  }
  
  // Generate dealTokenID if tokenized and not set
  if (this.isTokenized && !this.dealTokenID) {
    this.dealTokenID = `DEAL_${this._id.toString()}`;
  }
  
  // ==========================================
  // SYNC assetTransferStatus with settlementChoice
  // Only set assetTransferStatus when deal is completed
  // ==========================================
  const terminalStatuses = ['completed', 'funded', 'closed'];
  const isTerminal = terminalStatuses.includes(this.status);
  
  if (this.isModified('settlementChoice') && isTerminal) {
    if (this.settlementChoice === 'digitized_assets_transferred') {
      this.assetTransferStatus = 'digitized';
    } else if (this.settlementChoice === 'regular_assets_transferred') {
      this.assetTransferStatus = 'regular';
    }
  }
  
  // Reverse sync: if assetTransferStatus is set, sync settlementChoice
  if (this.isModified('assetTransferStatus') && !this.isModified('settlementChoice') && isTerminal) {
    if (this.assetTransferStatus === 'digitized') {
      this.settlementChoice = 'digitized_assets_transferred';
    } else if (this.assetTransferStatus === 'regular') {
      this.settlementChoice = 'regular_assets_transferred';
    }
  }
  
  // Sync legacy and new raise amount fields
  if (this.isModified('targetRaiseAmount') && !this.totalRaiseAmount) {
    this.totalRaiseAmount = this.targetRaiseAmount;
  }
  if (this.isModified('totalRaiseAmount') && !this.targetRaiseAmount) {
    this.targetRaiseAmount = this.totalRaiseAmount;
  }
  
  // Sync legacy and new committed amount fields
  if (this.isModified('currentCommitment') && !this.committedAmount) {
    this.committedAmount = this.currentCommitment;
  }
  if (this.isModified('committedAmount') && !this.currentCommitment) {
    this.currentCommitment = this.committedAmount;
  }
  
  next();
});

// ==========================================
// POST-INIT MIDDLEWARE (track original values)
// ==========================================
DealSchema.post('init', function(doc) {
  doc._original = doc.toObject();
});

// ==========================================
// POST-SAVE MIDDLEWARE
// ==========================================
DealSchema.post('save', function(doc) {
  // Terminal statuses that indicate a deal is "done"
  const terminalStatuses = ['completed', 'funded', 'closed'];
  const justCompleted = doc._statusChanged && terminalStatuses.includes(doc.status);
  
  // ==========================================
  // DEAL-LEVEL BLOCKCHAIN MINT + TRANSFER HOOK
  // ==========================================
  // When deal status becomes 'funding_closing' AND deal.isTokenized=true:
  // 1. Mint tokens for THIS DEAL (deal-level tokenization)
  // 2. Transfer tokens to allocator
  // 3. Auto-set status to 'completed'
  // 4. Set assetTransferStatus to 'digitized'
  
  if (doc.status === 'funding_closing' && doc.isTokenized) {
    setImmediate(async () => {
      try {
        // Lazy load tokenization service
        if (!tokenizationService) {
          await initTokenizationService();
        }
        if (!tokenizationService) {
          console.warn('⚠️ Tokenization service not available');
          return;
        }
        
        const Deal = mongoose.model('Deal');
        const dealId = doc._id.toString();
        const issuerId = doc.issuerId.toString();
        
        console.log(`🔗 Deal ${dealId} in funding_closing (tokenized) - processing deal-level blockchain operations...`);
        
        // Check if already minted (deal-level check)
        if (doc.blockchainTxID) {
          console.log(`ℹ️ Deal ${dealId} already minted (txID: ${doc.blockchainTxID})`);
        } else {
          // Step 1: Mint tokens for THIS DEAL
          console.log(`🪙 Minting tokens for deal ${dealId}...`);
          
          const mintResult = await tokenizationService.tokenizeDeal(dealId, issuerId, {
            symbol: doc.tokenSymbol || `TKN${dealId.slice(-6).toUpperCase()}`,
            totalTokens: doc.totalTokens || doc.tokensReserved || 100000,
            pricePerToken: doc.pricePerToken || 100,
          });
          
          console.log(`✅ Tokens minted for deal ${dealId} (txID: ${mintResult.txId})`);
        }
        
        // Step 2: Distribute tokens to allocator
        console.log(`📤 Distributing tokens for deal ${dealId}...`);
        const distributeResult = await tokenizationService.distributeTokensForDeal(dealId);
        console.log(`✅ Tokens distributed: ${distributeResult.tokensTransferred} tokens to allocator`);
        
        // Step 3: Auto-complete the deal after successful blockchain transfer
        // Step 4: Set assetTransferStatus to 'digitized'
        console.log(`✅ Blockchain transfer complete - marking deal as completed`);
        await Deal.findByIdAndUpdate(dealId, {
          status: 'completed',
          settlementChoice: 'digitized_assets_transferred',
          assetTransferStatus: 'digitized',  // NEW: Set the new field
          updateDate: new Date(),
        });
        
        console.log(`✅ Deal ${dealId} completed with digitized asset transfer`);
        
        // Step 5: Check if offering should be auto-completed
        const Offering = getOfferingModel();
        await Offering.checkAndAutoComplete(doc.offeringId);
        
      } catch (err) {
        console.error(`❌ Blockchain operations failed for deal ${doc._id}:`, err.message);
        // Deal stays in 'funding_closing' status - issuer can retry or handle manually
      }
    });
    
    return; // Don't run other hooks if we're doing blockchain processing
  }
  
  // ==========================================
  // UPDATE OFFERING TOTALS WHEN DEAL COMPLETES
  // ==========================================
  // When a deal reaches 'completed' status, add its committedAmount 
  // to the parent offering's totalCompletedAmount
  
  if (justCompleted && doc.offeringId) {
    setImmediate(async () => {
      try {
        const Offering = getOfferingModel();
        const dealAmount = doc.committedAmount || doc.currentCommitment || 0;
        
        console.log(`[Deal] Deal ${doc._id} completed - updating offering ${doc.offeringId} totals...`);
        console.log(`[Deal] Adding ${dealAmount} to offering's totalCompletedAmount`);
        
        // Update offering's totalCompletedAmount by adding this deal's amount
        const updatedOffering = await Offering.findByIdAndUpdate(
          doc.offeringId,
          {
            $inc: { totalCompletedAmount: dealAmount },
            $set: { lastUpdated: new Date() }
          },
          { new: true }
        );
        
        if (updatedOffering) {
          console.log(`✅ [Deal] Offering ${doc.offeringId} totalCompletedAmount updated to: ${updatedOffering.totalCompletedAmount}`);
          
          // Also check if offering should be auto-completed
          const result = await Offering.checkAndAutoComplete(doc.offeringId);
          
          if (result.completed) {
            console.log(`✅ [Deal] Offering ${doc.offeringId} auto-completed after deal ${doc._id} finished`);
          } else if (result.reason) {
            console.log(`ℹ️ [Deal] Offering ${doc.offeringId} not auto-completed: ${result.reason}`);
          }
        } else {
          console.warn(`⚠️ [Deal] Offering ${doc.offeringId} not found when updating totals`);
        }
        
      } catch (err) {
        console.error(`❌ [Deal] Failed to update offering totals for ${doc.offeringId}:`, err.message);
      }
    });
  }
});

// ==========================================
// MODEL EXPORT
// ==========================================
// Safely handle model registration to prevent crashes
let Deal;
try {
  Deal = mongoose.model("Deal");
} catch (error) {
  Deal = mongoose.model("Deal", DealSchema);
}

export default Deal;
