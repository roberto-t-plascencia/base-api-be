// models/Offering.js
import mongoose from "mongoose";

// ==========================================
// ELASTICSEARCH SYNC SERVICE (LAZY LOADED)
// ==========================================
// FIX: Use promise-based lazy loading that ensures esSync is available when needed
let esSync = null;
let esSyncLoading = null;

async function getESSync() {
  // Already loaded
  if (esSync) return esSync;
  
  // Currently loading - wait for it
  if (esSyncLoading) return esSyncLoading;
  
  // Start loading
  esSyncLoading = (async () => {
    try {
      esSync = await import('../services/elasticsearchSync.js');
      console.log('✅ Offering model: ES sync service loaded');
      return esSync;
    } catch (err) {
      console.warn('⚠️ Offering model: ES sync service not available:', err.message);
      return null;
    }
  })();
  
  return esSyncLoading;
}

// Start loading immediately (non-blocking)
getESSync();

// ==========================================
// SYNC DEBOUNCE CACHE
// Prevents the same offering from being synced multiple times in quick succession
// ==========================================
const recentlySynced = new Map(); // offeringId -> timestamp
const SYNC_DEBOUNCE_MS = 5000; // 5 second debounce

function shouldSkipSync(offeringId) {
  const lastSync = recentlySynced.get(offeringId?.toString());
  if (lastSync && (Date.now() - lastSync) < SYNC_DEBOUNCE_MS) {
    return true; // Skip - synced too recently
  }
  return false;
}

function markAsSynced(offeringId) {
  recentlySynced.set(offeringId?.toString(), Date.now());
  // Cleanup old entries periodically
  if (recentlySynced.size > 1000) {
    const cutoff = Date.now() - SYNC_DEBOUNCE_MS * 2;
    for (const [id, time] of recentlySynced) {
      if (time < cutoff) recentlySynced.delete(id);
    }
  }
}

// ==========================================
// HELPER: Check if update is only ES sync tracking fields
// This prevents infinite loop: sync -> updateOne(esIndexed) -> sync -> ...
// ==========================================
function isESSyncTrackingUpdate(update) {
  if (!update) return false;
  
  const $set = update.$set || {};
  const setKeys = Object.keys($set);
  
  // If no $set, check top-level keys
  const keysToCheck = setKeys.length > 0 ? setKeys : Object.keys(update).filter(k => !k.startsWith('$'));
  
  // ES sync tracking fields (both casing variants) + updateDate which often accompanies them
  const syncTrackingFields = ['esIndexed', 'lastSyncedToES', 'lastSyncedToEs', 'updateDate'];
  
  // Return true if ALL keys are sync tracking fields
  return keysToCheck.length > 0 && keysToCheck.every(key => syncTrackingFields.includes(key));
}

// Lazy import to avoid circular dependency
const getIssuerModel = () => mongoose.model('Issuer');
const getDealModel = () => mongoose.model('Deal');

// ==========================================
// HELPER: UPDATE ISSUER'S activeOffer FLAG
// ==========================================
/**
 * Update issuer's activeOffer field based on whether they have any active offerings.
 * Called after offering save, update, or delete.
 * 
 * IMPORTANT: Only updates if value actually changed to prevent triggering
 * unnecessary Issuer hooks which would cascade back to offering syncs.
 * 
 * An offering is considered "active" if:
 * - isActive = true
 * - status is 'active' or 'published' (accepting interest/commitments)
 * - not archived
 * 
 * @param {ObjectId} issuerId - The User ObjectId (Offering.issuerId)
 */
async function updateIssuerActiveOffer(issuerId) {
  if (!issuerId) return;
  
  try {
    const Issuer = getIssuerModel();
    const Offering = mongoose.model('Offering');
    
    // Count active offerings for this issuer
    const activeOfferingCount = await Offering.countDocuments({
      issuerId: issuerId,
      isActive: true,
      status: { $in: ['active', 'published'] },
      isArchived: { $ne: true }
    });
    
    const hasActiveOffer = activeOfferingCount > 0;
    
    // ============================================
    // FIX: Only update if value actually changed
    // This prevents triggering Issuer hooks unnecessarily
    // which would cascade back to Offering syncs (infinite loop)
    // ============================================
    const issuer = await Issuer.findOne(
      { userId: issuerId }, 
      { activeOffer: 1 }
    ).lean();
    
    if (!issuer) {
      console.warn(`⚠️ [Offering] No issuer found with userId ${issuerId}`);
      return;
    }
    
    // Skip update if already correct value
    if (issuer.activeOffer === hasActiveOffer) {
      console.log(`⏭️ [Offering] Issuer activeOffer already ${hasActiveOffer}, skipping update`);
      return;
    }
    
    // Value is different - update it
    const result = await Issuer.updateOne(
      { userId: issuerId },
      { $set: { activeOffer: hasActiveOffer } }
    );
    
    if (result.modifiedCount > 0) {
      console.log(`✅ [Offering] Updated issuer activeOffer: ${!hasActiveOffer} → ${hasActiveOffer} (${activeOfferingCount} active offerings)`);
    }
    
  } catch (err) {
    console.error(`❌ [Offering] Failed to update issuer activeOffer:`, err.message);
  }
}

const OfferingSchema = new mongoose.Schema(
  {
    issuerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },

    // Status tracking
    status: {
      type: String,
      enum: ['draft', 'active', 'published', 'funded', 'closed', 'cancelled', 'completed'],
      default: "active",
      index: true
    },

    // ==========================================
    // BASIC OFFERING INFO
    // ==========================================
    dealStage: { type: String },
    hqLocation: { type: String },
    sector: {
      type: [String],
      enum: [
        'Communication Services',
        'Consumer Discretionary',
        'Consumer Staples',
        'Financials',
        'Healthcare',
        'Industrials',
        'Information Technology',
        'Materials',
        'Real Estate',
        'Utilities',
        null
      ],
      index: true
    },
    industry: { type: [String], index: true },
    roundStage: { type: String },
    investmentType: { type: String },
    issuerName : {type: String},
    totalRaiseAmount: { type: String },
    minimumInvestment: { type: String },
    geo:{type:[String]},
    instrumentType: {
      type: String,
      enum: [
        "common_shares",
        "convertible_notes",
        "safe",
        "preference_shares",
        "spvs",
        "club_interest",
        "impact_equity",
        "sukuuk",
        "cop-invest_interests",
        "equity_grants",
        "annuity_contracts",
      ],
      required: true,
    },

    // ==========================================
    // COMMON SHARES
    // ==========================================
    valuation: { type: Number },
    valuationPostMoney: { type: Number },
    round_size: { type: Number },
    min_investment: { type: Number },
    close_date: { type: Date },
    description: { type: String, maxlength: 5000 },
    annual_recurring_revenue: { type: Number },
    revenue_growth: { type: Number },
    gross_margin: { type: Number },
    ebitda: { type: Number },
    net_income: { type: Number },
    cash_flow: { type: Number },
    cash_burn: { type: Number },
    runway: { type: Number },
    debt: { type: Number },

    attachment: [
      {
        name: { type: String },
        type: { type: String },
        url: { type: String },
        isPublic: { type: Boolean, default: false },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],

    // ==========================================
    // CONVERTIBLE NOTES
    // ==========================================
    discount_rate: { type: Number },
    interest_rate: { type: Number },
    maturity_date: { type: Date },
    interest_coverage_rate: { type: Number },
    target_irr: { type: Number },

    // ==========================================
    // SAFE
    // ==========================================
    pro_rata: { type: String },
    ebitda_margin: { type: Number },

    // ==========================================
    // PREFERRED SHARES
    // ==========================================
    liquidation_preference: { type: String },
    dividend_rate: { type: Number },

    // ==========================================
    // SPVs
    // ==========================================
    spv_size: { type: Number },
    target_assets: { type: String },
    structure: { type: String },
    purpose: { type: String },
    investors: { type: String },
    number_investors: { type: Number },
    horizon: { type: Number },

    // ==========================================
    // CLUB INTEREST
    // ==========================================
    pool_size: { type: Number },
    target_sector: { type: String },

    // ==========================================
    // IMPACT EQUITY
    // ==========================================
    investment_size: { type: Number },
    equity_stake: { type: Number },
    impact_focus: { type: String },
    impact_metrics: { type: String },

    // ==========================================
    // SUKUUK
    // ==========================================
    issue_size: { type: Number },
    profit_rate: { type: Number },
    tenor: { type: Number },
    underlying_asset: { type: String },
    payment_frequency: { type: String },
    credit_rating: { type: String },
    use_of_proceeds: { type: String },
    sharia_supervisory_board: { type: String },

    // ==========================================
    // EQUITY GRANTS
    // ==========================================
    grant_type: { type: String, enum: ["RSU", "Restricted Stock", "Performance"] },
    cliff: { type: String },
    vesting: { type: String },

    // ==========================================
    // CO-INVEST INTERESTS
    // ==========================================
    ticket_size: { type: Number },
    target_stage: { type: String },
    expected_irr: { type: Number },
    partner_details: { type: String },

    // ==========================================
    // BLOCKCHAIN / TOKENIZATION FIELDS
    // ==========================================
    isTokenized: { type: Boolean, default: false, index: true },
    offerID: { type: String }, // Blockchain offer ID
    tokenSymbol: { type: String, sparse: true },
    totalTokens: { type: Number },           // Total tokens minted
    tokensAvailable: { type: Number },       // Tokens still available for sale
    tokensSold: { type: Number, default: 0 }, // Tokens already sold/committed
    pricePerToken: { type: Number },         // Price in cents
    blockchainTxID: { type: String },        // Blockchain transaction ID from minting
    tokenizedAt: { type: Date },
    vestingSchedule: { type: String },
    lockupPeriod: { type: Number },          // in days
    fundraisingDeadline: { type: Date },

    // ==========================================
    // TOKEN COMMITMENTS (EMBEDDED SUBDOCUMENTS)
    // ==========================================
    tokenCommitments: [{
      commitmentID: { type: String, required: true },
      allocatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Allocator", required: true },
      userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      dealId: { type: mongoose.Schema.Types.ObjectId, ref: "Deal" }, // Link back to the deal
      amount: { type: Number, required: true },        // Capital amount in cents
      tokensReserved: { type: Number, required: true },
      status: {
        type: String,
        enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'],
        default: 'CONFIRMED'
      },
      notes: { type: String, maxlength: 500 },
      createdAt: { type: Date, default: Date.now },
      completedAt: { type: Date }
    }],

    // ==========================================
    // INTERESTED ALLOCATORS (TRACKING INTEREST)
    // ==========================================
    interestedAllocators: [{
      allocatorId: { type: mongoose.Schema.Types.ObjectId, ref: "Allocator", required: true },
      userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      dealId: { type: mongoose.Schema.Types.ObjectId, ref: "Deal" }, // Link back to the deal
      interestLevel: {
        type: String,
        enum: ['interested', 'committed', 'watching'],
        default: 'interested'
      },
      timestamp: { type: Date, default: Date.now }
    }],

    // ==========================================
    // AUDIT FIELDS
    // ==========================================
    updateDate: { type: Date },
    isArchived: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },

    // ==========================================
    // ELASTICSEARCH SYNC TRACKING
    // ==========================================
    esIndexed: { type: Boolean, default: false, index: true },
    lastSyncedToEs: { type: Date },
    
    // ==========================================
    // HOOK TRACKING (to detect status changes)
    // ==========================================
    _previousStatus: { type: String, select: false } // Internal field for hook tracking
  },
  { 
    timestamps: true,
    collection: 'offerings'
  }
);

// ==========================================
// INDEXES
// ==========================================
OfferingSchema.index({ issuerId: 1, status: 1 });
OfferingSchema.index({ offerID: 1 });
OfferingSchema.index({ isTokenized: 1, isActive: 1 });
OfferingSchema.index({ tokenizedAt: -1 });
OfferingSchema.index({ sector: 1, industry: 1 });
OfferingSchema.index({ 'tokenCommitments.allocatorId': 1 });
OfferingSchema.index({ 'tokenCommitments.status': 1 });
OfferingSchema.index({ 'interestedAllocators.allocatorId': 1 });
OfferingSchema.index({ esIndexed: 1, lastSyncedToEs: 1 });

// ==========================================
// VIRTUAL FIELDS
// ==========================================

// Calculate percentage sold
OfferingSchema.virtual('percentageSold').get(function() {
  if (!this.totalTokens || this.totalTokens === 0) return 0;
  return Math.round((this.tokensSold / this.totalTokens) * 100);
});

// Calculate total value
OfferingSchema.virtual('totalValue').get(function() {
  if (!this.totalTokens || !this.pricePerToken) return 0;
  return this.totalTokens * this.pricePerToken;
});

// Calculate remaining value
OfferingSchema.virtual('remainingValue').get(function() {
  if (!this.tokensAvailable || !this.pricePerToken) return 0;
  return this.tokensAvailable * this.pricePerToken;
});

// Get confirmed commitment count
OfferingSchema.virtual('confirmedCommitmentCount').get(function() {
  if (!this.tokenCommitments) return 0;
  return this.tokenCommitments.filter(c => c.status === 'CONFIRMED' || c.status === 'COMPLETED').length;
});

// Enable virtuals in JSON
OfferingSchema.set('toJSON', { virtuals: true });
OfferingSchema.set('toObject', { virtuals: true });

// ==========================================
// INSTANCE METHODS
// ==========================================

// Check if offering can accept more commitments
OfferingSchema.methods.canAcceptCommitment = function(tokenAmount) {
  if (!this.isTokenized) return false;
  if (this.status !== 'published') return false;
  return this.tokensAvailable >= tokenAmount;
};

// Add a token commitment
OfferingSchema.methods.addTokenCommitment = function(commitmentData) {
  if (!this.canAcceptCommitment(commitmentData.tokensReserved)) {
    throw new Error('Cannot accept commitment: insufficient tokens or offering not active');
  }
  
  this.tokenCommitments.push(commitmentData);
  this.tokensAvailable -= commitmentData.tokensReserved;
  this.tokensSold += commitmentData.tokensReserved;
  
  return this.save();
};

// Update commitment status
OfferingSchema.methods.updateCommitmentStatus = function(commitmentID, newStatus) {
  const commitment = this.tokenCommitments.find(c => c.commitmentID === commitmentID);
  
  if (!commitment) {
    throw new Error('Commitment not found');
  }
  
  commitment.status = newStatus;
  if (newStatus === 'COMPLETED') {
    commitment.completedAt = new Date();
  }
  
  return this.save();
};

// Add interested allocator
OfferingSchema.methods.addInterestedAllocator = function(allocatorData) {
  const existing = this.interestedAllocators.find(
    ia => ia.allocatorId.toString() === allocatorData.allocatorId.toString()
  );
  
  if (existing) {
    // Update existing interest level
    existing.interestLevel = allocatorData.interestLevel || existing.interestLevel;
    existing.timestamp = new Date();
  } else {
    // Add new interested allocator
    this.interestedAllocators.push(allocatorData);
  }
  
  return this.save();
};

// Remove interested allocator
OfferingSchema.methods.removeInterestedAllocator = function(allocatorId) {
  this.interestedAllocators = this.interestedAllocators.filter(
    ia => ia.allocatorId.toString() !== allocatorId.toString()
  );
  return this.save();
};

// Get commitments by allocator
OfferingSchema.methods.getCommitmentsByAllocator = function(allocatorId) {
  return this.tokenCommitments.filter(
    c => c.allocatorId.toString() === allocatorId.toString()
  );
};

/**
 * Force sync this offering to Elasticsearch
 * Syncs the issuer-offering pair
 */
OfferingSchema.methods.syncToES = async function() {
  if (!esSync) {
    console.warn('⚠️ ES sync not available');
    return { success: false, error: 'ES sync not configured' };
  }
  
  try {
    const Issuer = getIssuerModel();
    const issuer = await Issuer.findOne({ userId: this.issuerId }).lean();
    
    if (!issuer) {
      return { success: false, error: 'Associated issuer not found' };
    }
    
    const result = await esSync.syncOfferingToES(this, issuer, { skipIfDisabled: false });
    
    if (result.success) {
      await this.constructor.updateOne(
        { _id: this._id },
        { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
      );
    }
    
    return result;
  } catch (err) {
    return { success: false, error: err.message };
  }
};

// ==========================================
// STATIC METHODS
// ==========================================

// Find tokenized offerings
OfferingSchema.statics.findTokenizedOfferings = function(filters = {}) {
  return this.find({ 
    isTokenized: true, 
    isActive: true,
    ...filters 
  });
};

// Find published offerings
OfferingSchema.statics.findPublishedOfferings = function() {
  return this.find({ 
    isTokenized: true, 
    status: 'published',
    isActive: true 
  });
};

// Find offerings by issuer
OfferingSchema.statics.findOfferingsByIssuer = function(issuerId) {
  return this.find({ issuerId, isActive: true });
};

// Find offerings with available tokens
OfferingSchema.statics.findAvailableTokenizedOfferings = function() {
  return this.find({ 
    isTokenized: true,
    isActive: true,
    status: 'published',
    tokensAvailable: { $gt: 0 }
  });
};

// Find offerings needing ES sync
OfferingSchema.statics.findUnsyncedToES = function() {
  return this.find({
    $or: [
      { esIndexed: false },
      { lastSyncedToEs: { $exists: false } },
      { $expr: { $gt: ['$updatedAt', '$lastSyncedToEs'] } }
    ]
  });
};

/**
 * Check if an offering should be auto-completed
 * Called by Deal model when deals complete
 */
OfferingSchema.statics.checkAndAutoComplete = async function(offeringId) {
  try {
    const Deal = getDealModel();
    const offering = await this.findById(offeringId);
    
    if (!offering) {
      console.warn(`[Offering] checkAndAutoComplete: Offering ${offeringId} not found`);
      return { completed: false, reason: 'Offering not found' };
    }
    
    // Only auto-complete if offering is closed (not accepting new deals)
    if (offering.status !== 'closed') {
      return { completed: false, reason: `Offering status is '${offering.status}', not 'closed'` };
    }
    
    // Terminal deal statuses (deals that are "done")
    const terminalStatuses = ['completed', 'funded', 'asset_transfer_status', 'closed'];
    
    // Count incomplete deals (not in terminal status and not archived)
    const incompleteDealCount = await Deal.countDocuments({
      offeringId: offeringId,
      status: { $nin: terminalStatuses },
      isArchived: { $ne: true }
    });
    
    if (incompleteDealCount > 0) {
      return { 
        completed: false, 
        reason: `${incompleteDealCount} deals still in progress` 
      };
    }
    
    // All deals are done - check if raise target met
    const dealAggregation = await Deal.aggregate([
      { 
        $match: { 
          offeringId: new mongoose.Types.ObjectId(offeringId), 
          isArchived: { $ne: true },
          status: { $in: terminalStatuses }
        } 
      },
      { 
        $group: { 
          _id: null, 
          totalRaised: { $sum: '$committedAmount' },
          dealCount: { $sum: 1 }
        } 
      }
    ]);
    
    const totalRaised = dealAggregation[0]?.totalRaised || 0;
    const dealCount = dealAggregation[0]?.dealCount || 0;
    
    // Parse target (could be string like "$5M" or number)
    let targetAmount = 0;
    if (offering.totalRaiseAmount) {
      if (typeof offering.totalRaiseAmount === 'string') {
        // Remove currency symbols and parse
        const cleaned = offering.totalRaiseAmount.replace(/[$,]/g, '');
        // Handle M/K suffixes
        if (cleaned.toLowerCase().includes('m')) {
          targetAmount = parseFloat(cleaned) * 1000000;
        } else if (cleaned.toLowerCase().includes('k')) {
          targetAmount = parseFloat(cleaned) * 1000;
        } else {
          targetAmount = parseFloat(cleaned) || 0;
        }
      } else {
        targetAmount = offering.totalRaiseAmount;
      }
    }
    
    // For tokenized offerings, also check if all tokens sold
    const tokensFulfilled = !offering.isTokenized || 
                           (offering.tokensAvailable === 0) ||
                           (offering.tokensSold >= offering.totalTokens);
    
    // Auto-complete if target reached OR tokens fulfilled
    const targetReached = targetAmount > 0 && totalRaised >= targetAmount;
    
    if (targetReached || tokensFulfilled || dealCount > 0) {
      // Mark offering as completed
      await this.findByIdAndUpdate(offeringId, {
        status: 'completed',
        updateDate: new Date()
      });
      
      console.log(`✅ [Offering] Auto-completed offering ${offeringId}`);
      console.log(`   - Deals completed: ${dealCount}`);
      console.log(`   - Total raised: $${totalRaised.toLocaleString()}`);
      console.log(`   - Target: $${targetAmount.toLocaleString()}`);
      if (offering.isTokenized) {
        console.log(`   - Tokens sold: ${offering.tokensSold}/${offering.totalTokens}`);
      }
      
      return { 
        completed: true, 
        totalRaised, 
        targetAmount, 
        dealCount,
        tokensFulfilled: offering.isTokenized ? tokensFulfilled : null
      };
    }
    
    return { 
      completed: false, 
      reason: 'Target not reached',
      totalRaised,
      targetAmount,
      dealCount
    };
    
  } catch (err) {
    console.error(`❌ [Offering] checkAndAutoComplete error:`, err.message);
    return { completed: false, error: err.message };
  }
};

// ==========================================
// PRE-SAVE MIDDLEWARE
// ==========================================
OfferingSchema.pre('save', function(next) {
  // Track previous status for post-save hook
  if (this.isModified('status')) {
    this._statusChanged = true;
    this._previousStatus = this._original?.status;
  }
  
  // Track if isActive changed (for activeOffer sync)
  if (this.isModified('isActive')) {
    this._isActiveChanged = true;
  }
  
  // Update timestamps
  if (this.isModified()) {
    this.updateDate = new Date();
  }
  
  // Auto-close if fully funded (tokenized offerings)
  if (this.isTokenized && this.tokensAvailable === 0 && this.status === 'published') {
    this.status = 'funded';
  }

  // Mark as needing ES sync if modified
  if (this.isModified() && this.esIndexed) {
    this.esIndexed = false;
  }
  
  next();
});

// ==========================================
// POST-INIT MIDDLEWARE (track original values)
// ==========================================
OfferingSchema.post('init', function(doc) {
  doc._original = doc.toObject();
});

// ==========================================
// POST-SAVE MIDDLEWARE
// ==========================================
OfferingSchema.post('save', function(doc) {
  if (doc.isTokenized) {
    console.log('[Offering] Tokenized offering saved:', doc.offerID, '-', 
                doc.tokensSold, '/', doc.totalTokens, 'tokens sold');
  }

  // ==========================================
  // STATUS CHANGE CASCADE HOOKS
  // ==========================================
  const statusChanged = doc._statusChanged;
  const isActiveChanged = doc._isActiveChanged;
  const currentStatus = doc.status;
  
  if (statusChanged) {
    setImmediate(async () => {
      try {
        const Deal = getDealModel();
        const Offering = mongoose.model('Offering');
        
        // ========================================
        // HOOK: Offering → 'closed'
        // Set isActive = false (no new deals accepted)
        // ========================================
        if (currentStatus === 'closed') {
          console.log(`[Offering] Offering ${doc._id} closed - setting isActive=false`);
          
          await Offering.findByIdAndUpdate(doc._id, { 
            isActive: false,
            updateDate: new Date()
          });
          
          console.log(`✅ [Offering] Offering ${doc._id} deactivated (closed)`);
        }
        
        // ========================================
        // HOOK: Offering → 'cancelled'
        // Cascade-cancel all in-progress deals
        // ========================================
        if (currentStatus === 'cancelled') {
          console.log(`[Offering] Offering ${doc._id} cancelled - cancelling all in-progress deals`);
          
          // Terminal deal statuses that should NOT be cancelled
          const terminalStatuses = ['completed', 'funded', 'asset_transfer_status'];
          
          // Cancel all non-terminal, non-archived deals
          const result = await Deal.updateMany(
            { 
              offeringId: doc._id, 
              status: { $nin: terminalStatuses },
              isArchived: { $ne: true }
            },
            { 
              $set: { 
                status: 'closed',
                isArchived: true,
                isActive: false,
                updateDate: new Date()
              } 
            }
          );
          
          console.log(`✅ [Offering] Cancelled ${result.modifiedCount} deals for offering ${doc._id}`);
          
          // Also set offering isActive to false
          await Offering.findByIdAndUpdate(doc._id, { 
            isActive: false,
            updateDate: new Date()
          });
          
          console.log(`✅ [Offering] Offering ${doc._id} deactivated (cancelled)`);
        }
        
        // ========================================
        // HOOK: Update issuer's activeOffer flag
        // Runs after any status change
        // ========================================
        await updateIssuerActiveOffer(doc.issuerId);
        
      } catch (err) {
        console.error(`❌ [Offering] Status cascade hook failed for ${doc._id}:`, err.message);
      }
    });
  } else if (isActiveChanged || doc.isNew) {
    // ========================================
    // HOOK: Update issuer's activeOffer flag
    // Runs when isActive changes or new offering created
    // (even without status change)
    // ========================================
    setImmediate(async () => {
      await updateIssuerActiveOffer(doc.issuerId);
    });
  }

  // Sync to Elasticsearch asynchronously
  setImmediate(async () => {
    try {
      // CRITICAL FIX: Wait for esSync to be loaded
      const sync = await getESSync();
      
      if (!sync) {
        console.warn(`⚠️ ES sync not available for offering ${doc._id}`);
        return;
      }
      
      if (!sync.isAutoSyncEnabled()) {
        console.log(`⏸️ ES auto-sync disabled, skipping offering ${doc._id}`);
        return;
      }
      
      // DEBOUNCE: Skip if this offering was synced very recently
      if (shouldSkipSync(doc._id)) {
        console.log(`⏭️ Skipping ES sync for offering ${doc._id} (debounced)`);
        return;
      }
      
      const Issuer = getIssuerModel();
      const issuer = await Issuer.findOne({ userId: doc.issuerId }).lean();
      
      if (issuer) {
        markAsSynced(doc._id); // Mark BEFORE sync to prevent re-entry
        const result = await sync.syncOfferingToES(doc, issuer);
        
        if (result.success) {
          // FIX: Using .collection.updateOne() bypasses Mongoose hooks
          // This prevents infinite loop: sync -> updateOne -> hook -> sync
          await doc.constructor.collection.updateOne(
            { _id: doc._id },
            { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
          );
        }
      }
    } catch (err) {
      console.error(`❌ Post-save ES sync failed for offering ${doc._id}:`, err.message);
    }
  });
});

// ==========================================
// POST-UPDATE MIDDLEWARE - ELASTICSEARCH SYNC & ACTIVE OFFER
// ==========================================
OfferingSchema.post(['findOneAndUpdate', 'updateOne'], async function(result) {
  // ============================================
  // FIX: Skip if this update was only for ES sync tracking fields
  // This prevents infinite loop: sync -> updateOne(esIndexed) -> sync -> ...
  // ============================================
  const update = this.getUpdate();
  if (isESSyncTrackingUpdate(update)) {
    return; // Don't trigger another sync!
  }
  
  const filter = this.getFilter();
  
  setImmediate(async () => {
    try {
      const Offering = mongoose.model('Offering');
      const doc = await Offering.findOne(filter).lean();
      
      if (!doc) return;
      
      // ========================================
      // Check if status or isActive was updated
      // If so, update issuer's activeOffer
      // ========================================
      const updatedFields = update?.$set || update || {};
      const statusOrActiveChanged = 
        'status' in updatedFields || 
        'isActive' in updatedFields;
      
      if (statusOrActiveChanged) {
        await updateIssuerActiveOffer(doc.issuerId);
      }
      
      // ========================================
      // Elasticsearch sync
      // ========================================
      // CRITICAL FIX: Wait for esSync to be loaded
      const sync = await getESSync();
      
      if (!sync || !sync.isAutoSyncEnabled()) {
        return;
      }
      
      // DEBOUNCE: Skip if this offering was synced very recently
      if (shouldSkipSync(doc._id)) {
        console.log(`⏭️ Skipping ES sync for offering ${doc._id} (debounced - post-update)`);
        return;
      }
      
      const Issuer = getIssuerModel();
      const issuer = await Issuer.findOne({ userId: doc.issuerId }).lean();
      
      if (issuer) {
        markAsSynced(doc._id); // Mark BEFORE sync to prevent re-entry
        const syncResult = await sync.syncOfferingToES(doc, issuer);
        
        if (syncResult.success) {
          // FIX: Using .collection.updateOne() bypasses Mongoose hooks
          // This prevents infinite loop: sync -> updateOne -> hook -> sync
          await Offering.collection.updateOne(
            { _id: doc._id },
            { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
          );
        }
      }
    } catch (err) {
      console.error('❌ Post-update hook failed:', err.message);
    }
  });
});

// ==========================================
// POST-DELETE MIDDLEWARE - ELASTICSEARCH REMOVAL & ACTIVE OFFER
// ==========================================
OfferingSchema.pre('deleteOne', { document: true, query: false }, async function() {
  // Store info needed for post-delete hooks before document is deleted
  try {
    const Issuer = getIssuerModel();
    const issuer = await Issuer.findOne({ userId: this.issuerId }).lean();
    this._issuerIdForRemoval = issuer?.issuerId;
    this._offeringIdForRemoval = this._id.toString();
    this._userIdForActiveOfferUpdate = this.issuerId; // Store for activeOffer update
  } catch (err) {
    console.warn('Could not get issuer for ES removal:', err.message);
  }
});

OfferingSchema.post('deleteOne', { document: true, query: false }, async function() {
  // ========================================
  // Update issuer's activeOffer after deletion
  // ========================================
  if (this._userIdForActiveOfferUpdate) {
    setImmediate(async () => {
      await updateIssuerActiveOffer(this._userIdForActiveOfferUpdate);
    });
  }
  
  // ========================================
  // Elasticsearch removal
  // ========================================
  if (!this._issuerIdForRemoval) return;
  
  setImmediate(async () => {
    try {
      const sync = await getESSync();
      if (!sync) return;
      
      await sync.removeOfferingFromES(this._issuerIdForRemoval, this._offeringIdForRemoval);
    } catch (err) {
      console.error('❌ Post-delete ES removal failed:', err.message);
    }
  });
});

OfferingSchema.post(['deleteOne', 'findOneAndDelete'], async function(doc) {
  if (!doc) return;
  
  // ========================================
  // Update issuer's activeOffer after deletion
  // ========================================
  setImmediate(async () => {
    await updateIssuerActiveOffer(doc.issuerId);
  });
  
  // ========================================
  // Elasticsearch removal
  // ========================================
  setImmediate(async () => {
    try {
      const sync = await getESSync();
      if (!sync) return;
      
      const Issuer = getIssuerModel();
      const issuer = await Issuer.findOne({ userId: doc.issuerId }).lean();
      
      if (issuer) {
        await sync.removeOfferingFromES(issuer.issuerId, doc._id.toString());
      }
    } catch (err) {
      console.error(`❌ Post-delete ES removal failed for offering ${doc._id}:`, err.message);
    }
  });
});

// ==========================================
// MODEL EXPORT
// ==========================================
const Offering = mongoose.models.Offering || mongoose.model("Offering", OfferingSchema);
export default Offering;
