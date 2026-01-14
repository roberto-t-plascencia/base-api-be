import mongoose from "mongoose";

// ==========================================
// ELASTICSEARCH SYNC SERVICE (LAZY LOADED)
// ==========================================
// Fix: Use lazy loading pattern that ensures esSync is available when needed
let esSync = null;
let esSyncLoading = null;  // Promise to prevent multiple loads

async function getESSync() {
  // Already loaded
  if (esSync) return esSync;
  
  // Currently loading - wait for it
  if (esSyncLoading) return esSyncLoading;
  
  // Start loading
  esSyncLoading = (async () => {
    try {
      esSync = await import('../services/elasticsearchSync.js');
      console.log('✅ Issuer model: ES sync service loaded');
      return esSync;
    } catch (err) {
      console.warn('⚠️ Issuer model: ES sync service not available:', err.message);
      return null;
    }
  })();
  
  return esSyncLoading;
}

// Start loading immediately (non-blocking)
getESSync();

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
  
  // ES sync tracking fields + activeOffer (which cascades from Offering hooks)
  // Including activeOffer prevents the Offering→Issuer cascade from triggering re-sync
  const syncTrackingFields = ['esIndexed', 'lastSyncedToES', 'lastSyncedToEs', 'activeOffer'];
  
  // Return true if ALL keys are sync tracking fields
  return keysToCheck.length > 0 && keysToCheck.every(key => syncTrackingFields.includes(key));
}

// Import Offering model for fetching related offerings
// Use lazy import to avoid circular dependency
const getOfferingModel = () => mongoose.model('Offering');

const issuerSchema = new mongoose.Schema({
  // ==========================================
  // IDS & REFERENCES
  // ==========================================
  userId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true,
    index: true
  },
  
  issuerId: { 
   type: String, 
    required: false,
    unique: true,
    index: true
  },
  
  // ==========================================
  // GENERAL INFO & METADATA
  // ==========================================
  companyName: { type: String, required: false, index: true },
  logo: { type: String, required: false, index: true },
  
  organizationNameUrl: { type: String, trim: true },
  
  profileCompletion: { type: Number, default: 0 },
  
  profileCompletionSections: {
    identityDetails: { type: Boolean, default: false },
    legalEntityDetails: { type: Boolean, default: false },
    companyOverview: { type: Boolean, default: false },
    industryClassification: { type: Boolean, default: false },
    offeringDetails: { type: Boolean, default: false },
    financialMetrics: { type: Boolean, default: false },
    teamBackground: { type: Boolean, default: false },
    documents: { type: Boolean, default: false }
  },
  
  registrationStep: { type: Number, default: 1 },
  
  progProfileStatus: { type: Number, default: 0, index: true },
  
  lastUpdated: { type: Date, default: Date.now },
  
  lastActive: { type: Date, default: Date.now },
  
  // ==========================================
  // STATUS FLAGS
  // ==========================================
  isVerified: { type: Boolean, default: false },
  
  isActive: { type: Boolean, default: true },
  
  isOnline: { type: Boolean, default: true },
  
  offlineStatus: { type: Boolean, default: true, index: true },
  
  operatingStatus: {
    type: String,
    enum: ['active', 'inactive', 'dormant', 'dissolved', null],
    default: 'active',
    index: true
  },

  // Tracks whether issuer has an active offering
  activeOffer: { type: Boolean, default: false, index: true },
  
  // ==========================================
  // IDENTITY DETAILS
  // ==========================================
  profilePicture: { type: String, trim: true },
  
  phoneNumber: { type: String, trim: true },
  
  contactEmail: { type: String, trim: true, lowercase: true },
  
  designation: { type: String, trim: true },
  
  digitalPresence: {
    linkedin: { type: String, trim: true, lowercase: true },
    website: { type: String, trim: true, lowercase: true },
    socialMedia: { type: String }
  },
  
  socialMediaUrls: { type: [String], default: [] },
  
  // ==========================================
  // LEGAL ENTITY DETAILS
  // ==========================================
  companyType: {
    type: String,
    enum: [
      'Benefit Corporation (B Corp)',
      'C Corporation',
      'Cooperative (Co-op)',
      'Cooperative Joint Venture (CJV)',
      'Equity Joint Venture (EJV)',
      'European Economic Interest Grouping (EEIG)',
      'Free Zone Company',
      'Joint Venture',
      'Limited Liability Partnership',
      'Limited Liability Company',
      'Limited Partnership (LP)',
      'Nonprofit Corporation',
      'One Person Company (OPC)',
      'Partnership',
      'Private Company',
      'Professional Corporation (PC)',
      'Public Company (Ltd)',
      'S Corporation',
      'Sole Proprietorship',
      'Trust',
      'Wholly Foreign-Owned Enterprise (WFOE)',
      'Others',
      null
    ],
    index: true
  },
  
  legalEntity: { type: String },
  
  yearOfIncorporation: {
    type: Number,
    min: 1800,
    validate: {
      validator: (v) => v <= new Date().getFullYear(),
      message: (props) => `${props.value} exceeds the current year (${new Date().getFullYear()})`
    }
  },
  
  foundedDate: { type: Date, index: true },
  
  countryOfIncorporation: { type: String, trim: true, index: true },
  
  stateOfIncorporation: { type: String, trim: true },
  
  headquarters: {
    city: { type: String, trim: true, index: true },
    state: { type: String, trim: true, index: true },
    country: { type: String, trim: true, index: true },
    continent: {
      type: String,
      index: true
    }
  },
  
  netAssetValue: { type: String },
  
  aum: { type: Number, min: 0 },
  
  teamSize: {
    type: String,
    enum: ['1-10', '11-50', '51-200', '201-500', '>500', null]
  },
  
  numberOfEmployees: { type: Number, min: 0},
  
  numberOfCofounders: { type: Number },
  
  // ==========================================
  // COMPANY OVERVIEW
  // ==========================================
  aboutUs: { type: String, maxlength: 2000 },
  
  mission: { type: String },
  
  vision: { type: String },
  
  // ==========================================
  // USER CATEGORIZATION
  // ==========================================
  userCategory: {
    type: String,
   
    index: true
  },
  
  userSubCategory: { type: String, trim: true, index: true },
  
  // ==========================================
  // INDUSTRY CLASSIFICATION (GICS HIERARCHY)
  // ==========================================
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
  
  industryGroup: {
    type: String,
    enum: [
      'Media & Entertainment',
      'Automobiles & Components',
      'Consumer Durables & Apparel',
      'Consumer Services',
      'Retailing',
      'Food & Staples Retailing',
      'Food, Beverage & Tobacco',
      'Household & Personal Products',
      'Banks',
      'Diversified Financials',
      'Insurance',
      'Software & Services',
      'Technology Hardware & Equipment',
      'Semiconductors & Semiconductor Equipment',
      'Telecommunication Services',
      'Healthcare Equipment & Services',
      'Pharmaceuticals, Biotechnology & Life Sciences',
      'Capital Goods',
      'Commercial & Professional Services',
      'Transportation',
      'Energy',
      'Materials',
      'Real Estate',
      'Utilities',
      null
    ],
    index: true
  },
  
  industry: { type: [String], index: true },
  
  industries: { type: [String], default: [] },
  
  subIndustry: { type: String, index: true },
  
  // ==========================================
  // ASSET CLASSIFICATION
  // ==========================================
  assetClass: {
    type: String,
    enum: [
      'Public Equity',
      'Private Equity',
      'Real Estate',
      'Infrastructure',
      'Natural Resources',
      'Hedge Funds',
      'Private Debt',
      'Cash',
      null
    ],
    index: true
  },
  
  assetClassSubClass: { type: String, index: true },
  
  specificAssetClass: { type: String, index: true },
  
  // ==========================================
  // OFFERING DETAILS
  // ==========================================
  offeringType: { type: String },
  
  investmentType: {
    type: String,
    enum: [
      'Equity',
      'Debt',
      'Convertible',
      'SAFE',
      'Revenue Share',
      'Hybrid',
      null
    ],
    index: true
  },
  
  targetRaiseAmount: { type: Number, min: 0 },
  
  minimumInvestment: { type: Number, min: 0 },
  
  currentCommitment: { type: Number, min: 0 },
  
  commitmentProgress: { type: Number, min: 0, max: 100 },
  
  // ==========================================
  // DEAL STAGE & FUNDING
  // ==========================================
  dealStage: {
    type: String,
    enum: ['Pre-Seed', 'Seed Funding', 'Series A', 'Series B/C', 'Growth / Late Stage', 'Maturity / Exit', 'Transitional', null],
    index: true
  },
  
  roundStage: { type: String, index: true },
  
  lastFundingDate: { type: Date, index: true },
  
  lastFundingType: { type: String, index: true },
  
  dealStatus: {
    type: String,
    enum: ['active', 'closed', 'pending', 'paused', null],
    default: 'active',
    index: true
  },
  
  // ==========================================
  // INVESTMENT INSTRUMENT
  // ==========================================
  investmentInstrument: { type: [String], default: [] },
  
  investmentHorizon: {
    type: String,
    enum: ['Short-term (<3 yrs)', 'Medium (3-7 yrs)', 'Long (>7 yrs)', 'Evergreen', null]
  },
  
  // ==========================================
  // GEOGRAPHIC PREFERENCES
  // ==========================================
  regions: {
    type: [String],
    default: [],
    enum: {
      values: [
        'USA',
        'Europe',
        'GCC',
        'Asia',
        'LATAM',
        'MENA',
        'Africa',
        'Global',
        ''
      ]
    }
  },

  investorGeography: { type: String },
  
  // ==========================================
  // FINANCIAL METRICS
  // ==========================================
  revenueMetrics: [{
    year: { type: Number },
    arr: { type: Number },
    grossMargin: { type: Number },
    ebitda: { type: Number },
    netIncome: { type: Number }
  }],
  
  revenueFilterBucket: {
    type: String,
    enum: [
      'pre_revenue',
      '0_1m',
      '1m_5m',
      '5m_10m',
      '10m_25m',
      '25m_50m',
      '50m_100m',
      '100m_plus',
      null
    ],
    index: true
  },
  
  revenueStage: {
    type: String,
    enum: ['pre_revenue', 'post_revenue', null],
    index: true
  },
  
  valuationFilterBucket: {
    type: String,
    enum: [
      'under_5m',
      '5m_10m',
      '10m_25m',
      '25m_50m',
      '50m_100m',
      '100m_250m',
      '250m_500m',
      '500m_1b',
      '1b_plus',
      null
    ],
    index: true
  },
  
  valuation: { type: Number, min: 0 },
  revenue: { type: Number },
  annualRecurringRevenue: { type: Number },
  revenueGrowth: { type: Number },
  grossMargin: { type: Number },
  ebitda: { type: Number },
  netIncome: { type: Number },
  cashFlow: { type: Number },
  cashBurn: { type: Number },
  runway: { type: Number },
  debt: { type: Number },
  
  // ==========================================
  // MATCH SCORING
  // ==========================================
  matchScore: { type: Number, default: 0 },
  
  // ==========================================
  // TEAM & MILESTONES
  // ==========================================
  teamBackground: [{
    name: { type: String },
    role: { type: String },
    bio: { type: String }
  }],
  
  goToMarketMilestones: [{
    date: { type: String },
    milestone: { type: String },
    description: { type: String }
  }],
  
  operationalMilestones: [{
    date: { type: String },
    milestone: { type: String },
    description: { type: String }
  }],
  
  existingInvestors: [{
    name: { type: String, trim: true },
    role: { type: String, trim: true },
    bio: { type: String, maxlength: 2000 }
  }],
  
  // ==========================================
  // TARGET ALLOCATOR CRITERIA
  // ==========================================
  targetAllocatorCriteria: {
    preferredCategories: [{ type: String }],
    preferredGeography: [{ type: String }],
    preferredSectors: [{ type: String }],
    preferredIndustries: [{ type: String }],
    investmentHorizon: { type: String }
  },
  
  preferredAllocatorCategories: [{ type: String }],
  
  // ==========================================
  // STRATEGIES & ESG
  // ==========================================
  strategies: {
    reportingFrequency: { type: String },
    strategicValueAdd: [{ type: String }]
  },
  
  strategicValueAdd: [{ type: String }],
  
  reportingFrequency: { type: String },
  
  esgPriorities: [{ type: String }],
  
  growthStrategy: { type: [String] },
  
  exitStrategy: { type: [String] },
  
  // ==========================================
  // DOCUMENTS & DATA ROOMS
  // ==========================================
  documents: [{
    name: { type: String },
    type: { type: String },
    url: { type: String },
    fileName: { type: String },
    isPublic: { type: Boolean, default: false },
    uploadedAt: { type: Date, default: Date.now }
  }],
  
  dataRoomUrls: { type: [String], default: [] },
  
  // ==========================================
  // ELASTICSEARCH SYNC
  // ==========================================
  esIndexed: { type: Boolean, default: false, index: true },
  
  lastSyncedToEs: { type: Date, index: true }
  
}, { timestamps: true });

// ==========================================
// INDEXES
// ==========================================
issuerSchema.index({ companyName: 'text', aboutUs: 'text' });
issuerSchema.index({ dealStatus: 1, operatingStatus: 1 });
issuerSchema.index({ investmentType: 1, dealStage: 1 });
issuerSchema.index({ foundedDate: -1 });
issuerSchema.index({ 'headquarters.country': 1, 'headquarters.continent': 1, 'headquarters.city': 1 });
issuerSchema.index({ numberOfEmployees: 1 });
issuerSchema.index({ lastFundingDate: -1 });
issuerSchema.index({ esIndexed: 1, lastSyncedToEs: 1 });
issuerSchema.index({ issuerCategory: 1, issuerSubCategory: 1 });
issuerSchema.index({ regions: 1 });
issuerSchema.index({ 
  sector: 1, 
  industryGroup: 1, 
  industry: 1,
  subIndustry: 1
});
issuerSchema.index({
  assetClass: 1,
  assetClassSubClass: 1,
  specificAssetClass: 1
});
issuerSchema.index({
  dealStatus: 1,
  investmentType: 1,
  revenueFilterBucket: 1,
  valuationFilterBucket: 1
});

// ==========================================
// VIRTUAL FIELDS
// ==========================================
issuerSchema.virtual('companyAge').get(function() {
  if (!this.foundedDate) return null;
  const now = new Date();
  const ageMs = now - this.foundedDate;
  return Math.floor(ageMs / (1000 * 60 * 60 * 24 * 365));
});

issuerSchema.virtual('isEarlyStage').get(function() {
  return ['Pre-Seed', 'Seed Funding', 'Series A'].includes(this.dealStage);
});

issuerSchema.virtual('hasRevenue').get(function() {
  return this.revenueFilterBucket && this.revenueFilterBucket !== 'pre_revenue';
});

issuerSchema.virtual('profileCompletionPercentage').get(function() {
  const sections = this.profileCompletionSections;
  if (!sections) return 0;
  const completed = Object.values(sections).filter(Boolean).length;
  const total = Object.keys(sections).length;
  return Math.round((completed / total) * 100);
});

// ==========================================
// INSTANCE METHODS
// ==========================================
issuerSchema.methods.needsESSync = function() {
  if (!this.esIndexed) return true;
  if (!this.lastSyncedToEs) return true;
  return this.updatedAt > this.lastSyncedToEs;
};

issuerSchema.methods.markAsSynced = function() {
  this.lastSyncedToEs = new Date();
  this.esIndexed = true;
  return this.save();
};

issuerSchema.methods.isEligibleForInvestorType = function(investorType) {
  return this.investmentType === investorType;
};

issuerSchema.methods.updateProfileSection = function(section, isComplete = true) {
  if (this.profileCompletionSections[section] !== undefined) {
    this.profileCompletionSections[section] = isComplete;
  }
  return this.save();
};

/**
 * Force sync this issuer to Elasticsearch
 * Includes all associated offerings
 * Can be called manually when needed
 */
issuerSchema.methods.syncToES = async function() {
  const sync = await getESSync();
  if (!sync) {
    console.warn('⚠️ ES sync not available');
    return { success: false, error: 'ES sync not configured' };
  }
  
  // Get offerings for this issuer
  const getOfferings = async (issuerId) => {
    try {
      const Offering = getOfferingModel();
      return await Offering.find({ issuerId }).lean();
    } catch (err) {
      console.warn('⚠️ Could not fetch offerings:', err.message);
      return [];
    }
  };
  
  const result = await sync.syncIssuerToES(this, { 
    skipIfDisabled: false,
    getOfferings
  });
  
  if (result.success) {
    // Update sync tracking fields using native driver to bypass Mongoose hooks
    // FIX: Using .collection.updateOne() prevents infinite sync loop
    await this.constructor.collection.updateOne(
      { _id: this._id },
      { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
    );
  }
  
  return result;
};

// ==========================================
// STATIC METHODS
// ==========================================
issuerSchema.statics.findActiveIssuers = function() {
  return this.find({ 
    dealStatus: 'active',
    operatingStatus: 'active'
  });
};

issuerSchema.statics.findByInvestmentType = function(type) {
  return this.find({ 
    investmentType: type,
    dealStatus: 'active'
  });
};

issuerSchema.statics.findUnsyncedToES = function() {
  return this.find({
    $or: [
      { esIndexed: false },
      { lastSyncedToEs: { $exists: false } },
      { $expr: { $gt: ['$updatedAt', '$lastSyncedToEs'] } }
    ]
  });
};


const REQUIRED_FIELDS = [
  "profilePicture",
  "phoneNumber",
  "digitalPresence",
  "companyType",
  "designation",
  "yearOfIncorporation",
  "countryOfIncorporation",
  "stateOfIncorporation",
  "headquarters",
  "netAssetValue",
  "teamSize",
  "aboutUs",
  "userCategory",
  "userSubCategory",
  "investmentHorizon",
  "sector",
  "industry",
  "operationalMilestones",
  "goToMarketMilestones",
  "teamBackground",
  "existingInvestors"
];


issuerSchema.methods.updateProfileCompletion = function () {
  let completed = 0;
  let total = REQUIRED_FIELDS.length;

  REQUIRED_FIELDS.forEach(field => {
    const value = this[field];

    // For arrays → must contain at least 1 entry
    if (Array.isArray(value)) {
      if (value.length > 0) completed++;
      return;
    }

    // For numbers → must not be null/undefined
    if (typeof value === 'number') {
      if (value !== null && value !== undefined) completed++;
      return;
    }

    // For string or any → must be truthy
    if (value) completed++;
  });

  this.profileCompletion = Math.round((completed / total) * 100);
};

// ==========================================
// PRE-SAVE MIDDLEWARE
// ==========================================
issuerSchema.pre('save', function(next) {
  // Mark as needing ES sync if modified
  if (this.isModified() && this.esIndexed) {
    this.esIndexed = false;
  }

  // Auto-set revenueStage based on revenueFilterBucket
  if (this.isModified('revenueFilterBucket')) {
    this.revenueStage = this.revenueFilterBucket === 'pre_revenue' 
      ? 'pre_revenue' 
      : 'post_revenue';
  }

  // Update lastUpdated timestamp
  if (this.isModified()) {
    this.lastUpdated = new Date();
    this.lastActive = new Date();
  }

  // Update completion automatically
  this.updateProfileCompletion();

  next();
});

// ==========================================
// POST-SAVE MIDDLEWARE - ELASTICSEARCH SYNC
// ==========================================
// FIX: Single post-save hook with proper async loading
issuerSchema.post('save', async function(doc) {
  console.log(`✅ Issuer saved: ${doc.issuerId} (${doc.companyName || 'unnamed'})`);
  
  // Use setImmediate to not block the response
  setImmediate(async () => {
    try {
      // CRITICAL FIX: Wait for esSync to be loaded
      const sync = await getESSync();
      
      if (!sync) {
        console.warn(`⚠️ ES sync not available for issuer ${doc.issuerId}`);
        return;
      }
      
      if (!sync.isAutoSyncEnabled()) {
        console.log(`⏸️ ES auto-sync disabled, skipping issuer ${doc.issuerId}`);
        return;
      }
      
      // Get offerings for this issuer
      const getOfferings = async (issuerId) => {
        try {
          const Offering = getOfferingModel();
          return await Offering.find({ issuerId }).lean();
        } catch (err) {
          console.warn('⚠️ Could not fetch offerings:', err.message);
          return [];
        }
      };
      
      const result = await sync.syncIssuerToES(doc.toObject ? doc.toObject() : doc, { getOfferings });
      
      if (result.success) {
        // Update sync tracking fields using native driver to bypass Mongoose hooks
        // FIX: Using .collection.updateOne() prevents infinite sync loop
        const Issuer = mongoose.model('Issuer');
        await Issuer.collection.updateOne(
          { _id: doc._id },
          { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
        );
        console.log(`✅ ES sync completed for issuer ${doc.issuerId}`);
      } else {
        console.error(`❌ ES sync failed for issuer ${doc.issuerId}:`, result.error);
      }
    } catch (err) {
      console.error(`❌ Post-save ES sync failed for issuer ${doc.issuerId}:`, err.message);
    }
  });
});

// ==========================================
// POST-UPDATE MIDDLEWARE - ELASTICSEARCH SYNC
// ==========================================
issuerSchema.post(['findOneAndUpdate', 'updateOne'], async function(result) {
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
      // CRITICAL FIX: Wait for esSync to be loaded
      const sync = await getESSync();
      
      if (!sync || !sync.isAutoSyncEnabled()) return;
      
      const Issuer = mongoose.model('Issuer');
      const doc = await Issuer.findOne(filter).lean();
      
      if (doc) {
        const getOfferings = async (issuerId) => {
          try {
            const Offering = getOfferingModel();
            return await Offering.find({ issuerId }).lean();
          } catch (err) {
            return [];
          }
        };
        
        const syncResult = await sync.syncIssuerToES(doc, { getOfferings });
        
        if (syncResult.success) {
          // FIX: Using .collection.updateOne() bypasses Mongoose hooks
          // This prevents infinite loop: sync -> updateOne -> hook -> sync
          await Issuer.collection.updateOne(
            { _id: doc._id },
            { $set: { esIndexed: true, lastSyncedToEs: new Date() } }
          );
        }
      }
    } catch (err) {
      console.error('❌ Post-update ES sync failed:', err.message);
    }
  });
});

// ==========================================
// POST-DELETE MIDDLEWARE - ELASTICSEARCH REMOVAL
// ==========================================
issuerSchema.post(['deleteOne', 'findOneAndDelete'], async function(doc) {
  if (!doc) return;
  
  setImmediate(async () => {
    try {
      const sync = await getESSync();
      if (!sync) return;
      
      await sync.removeIssuerFromES(doc.issuerId);
    } catch (err) {
      console.error(`❌ Post-delete ES removal failed for issuer ${doc.issuerId}:`, err.message);
    }
  });
});

// Pre-remove middleware to capture issuerId before deletion
issuerSchema.pre('deleteOne', { document: true, query: false }, async function() {
  this._issuerIdToRemove = this.issuerId;
});

issuerSchema.post('deleteOne', { document: true, query: false }, async function() {
  if (!this._issuerIdToRemove) return;
  
  setImmediate(async () => {
    try {
      const sync = await getESSync();
      if (!sync) return;
      
      await sync.removeIssuerFromES(this._issuerIdToRemove);
    } catch (err) {
      console.error('❌ Post-delete ES removal failed:', err.message);
    }
  });
});

const Issuer = mongoose.models.Issuer || mongoose.model('Issuer', issuerSchema);
export default Issuer;
