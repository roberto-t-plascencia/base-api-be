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
      console.log('✅ Allocator model: ES sync service loaded');
      return esSync;
    } catch (err) {
      console.warn('⚠️ Allocator model: ES sync service not available:', err.message);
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
  
  // ES sync tracking fields (both casing variants)
  const syncTrackingFields = ['esIndexed', 'lastSyncedToES', 'lastSyncedToEs'];
  
  // Return true if ALL keys are sync tracking fields
  return keysToCheck.length > 0 && keysToCheck.every(key => syncTrackingFields.includes(key));
}

const allocatorSchema = new mongoose.Schema({
  // ==========================================
  // CORE IDENTIFIERS
  // ==========================================
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User'}, //, required: true },  -- offline allocator/issuers don't have userId, this change crashed ETL mongo load
  allocatorId: { type: String, required: true },
  
  // ==========================================
  // GENERAL INFO & METADATA
  // ==========================================
  profilePicture: { type: String, trim: true },
  contactEmail: { type: String, trim: true},
  phoneNumber: { type: String, trim: true },
  logo: { type: String, trim: true },
  digitalPresence: {
    linkedin: { type: String, trim: true, lowercase: true },
    website: { type: String, trim: true, lowercase: true },
    socialMedia: [{ type: String, trim: true }]
  },
  activelyInvesting: { type: Boolean, default: true},
  
  dataRoomUrls: { type: [String], default: [] },
  
  // ==========================================
  // STATUS & TRACKING
  // ==========================================
  offlineStatus: { type: Boolean, default: true },
  progProfileStatus: { type: Number, default: 0 },
  isVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  lastActive: { type: Date, default: Date.now },
  registrationStep: { type: Number, default: 1 },
  // Elasticsearch Sync
  lastSyncedToES: { type: Date },
  esIndexed: { type: Boolean, default: false, index: true },
  
  // ==========================================
  // IDENTITY DETAILS
  // ==========================================
  companyName: { type: String, required: false, trim: true },
  designation: { type: String, trim: true },
  
  // ==========================================
  // LEGAL ENTITY DETAILS
  // ==========================================
  legalEntity: { type: String, trim: true },
  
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
  
  yearOfIncorporation: {
    type: Number,
    min: 1800,
    validate: {
      validator: function (v) {
        // Allow empty/null values, and reject future years
        return v == null || v <= new Date().getFullYear();
      },
      message: props => 
        `Year of incorporation (${props.value}) cannot be in the future (>${new Date().getFullYear()}).`
    }
  },
  
  countryOfIncorporation: { type: String, trim: true, index: true },
  stateOfIncorporation: { type: String, trim: true },

  headquarters: {
    city: { type: String, trim: true, index: true },
    country: { type: String, trim: true, index: true }
  },
  
  // Financial Metrics
  netAssetValue: { type: String },
  aum: { type: Number, min: 0 },
  dryPowder: { type: Number, min: 0 },
  teamSize: { type: String, enum: ['1-10', '11-50', '51-200', '201-500', '>500', null] },
  
  // ==========================================
  // COMPANY OVERVIEW
  // ==========================================
  aboutUs: { type: String, maxlength: 5000 },
  mission: { type: String, maxlength: 2000 },
  vision: { type: String, maxlength: 2000 },
  
  // ==========================================
  // ROLE AND ENGAGEMENT
  // ==========================================
  userCategory: {
    type: String,
    index: true
  },
  
  userSubCategory: { type: String, trim: true, index: true },
  investmentType: { type: String, trim: true, index: true },
  
  investmentHorizon: {
    type: String,
    enum: ['Short-term (<3 yrs)', 'Medium (3-7 yrs)', 'Long (>7 yrs)', 'Evergreen', null]
  },
  
  // ==========================================
  // INVESTMENT CRITERIA
  // ==========================================
  investmentTicketSize: {
    min: { type: Number, min: 0 },
    max: { type: Number, min: 0 }
  },
  
  dealStage: {
    type: [String],
    default: [],
  },
  
  investmentInstrument: { type: [String], default: [] },
  targetAssetClass: { type: [String], default: [], index: true },
  targetAssetClassSubClass: { type: [String], default: [] },
  
  // ==========================================
  // GEOGRAPHIC PREFERENCES
  // ==========================================
  regions: {
    type: [String],
    default: [],
    enum: { values: ['USA', 'Europe', 'GCC', 'Asia', 'LATAM', 'MENA', 'Africa', 'Global', ''] }
  },
  
  issuerGeographyPreference: { type: [String], default: [] },
  geographicFocusContinent: { type: [String], default: [], index: true },
  geographicFocusCountry: { type: [String], default: [] },
  geographicExclusionContinent: { type: [String], default: [] },
  geographicExclusionCountry: { type: [String], default: [] },
  
  // ==========================================
  // INDUSTRY & SECTOR PREFERENCES (4-LEVEL HIERARCHY)
  // ==========================================
  sectors: {
    type: [String],
    default: [],
    enum: {
      values: ['Communication Services', 'Consumer Discretionary', 'Consumer Staples', 'Financials', 'Healthcare', 
               'Industrials', 'Information Technology', 'Materials', 'Real Estate', 'Utilities', ''],
      message: '{VALUE} is not a valid sector'
    },
    index: true
  },
  
  industries: {
    type: [String],
    default: [],
    index: true
  },
  
  targetIndustry: { type: [String], default: [], index: true },
  targetSubIndustry: { type: [String], default: [] },
  
  // ==========================================
  // STRATEGIC PREFERENCES
  // ==========================================
  strategicValueAdd: { type: [String], default: [] },
  valueAddCapabilities: { type: String, maxlength: 2000 },
  investorGeography: { type: String, trim: true },
  reportingFrequency: { type: [String], trim: true },
  preferredAllocatorCategories: { type: [String], default: [] },
  preferredIssuerCategories: { type: [String], default: [] },
  numberOfCofounders: { type: Number, min: 0 },
  esgPriorities: { type: [String], default: [] },
  growthStrategy: { type: String, maxlength: 2000 },
  investmentRationale: { type: String },
  investmentPhilosophy: { type: String, maxlength: 2000 },
  preferredOwnershipTarget: { type: [String], trim: true },
  riskAppetite: { type: String, trim: true },
  exitStrategy: { type: String, maxlength: 2000 },
  decisionMakingTimeframe: { type: String, trim: true },
  decisionMakingStructure: { type: String, maxlength: 2000 },
  minimumGovernanceRequirements: { type: [String]},
  strategicPriorities: { type: [String], default: [] },
  coinvestmentPreferences: { type: [String]},
  targetReturn: { type: String, maxlength: 500 },
  
  // ==========================================
  // COMMUNICATION PREFERENCES
  // ==========================================
  preferredContactMethod: { type: String, enum: ['email', 'phone', 'video_call', 'in_person', null] },
  introMessageTone: { type: String, enum: ['formal', 'casual', 'professional', null] },
  infoSharingLevel: { type: String, enum: ['minimal', 'standard', 'detailed', null] },
  responseHandling: { type: String, maxlength: 1000 },
  
  // ==========================================
  // PORTFOLIO & TRACK RECORD
  // ==========================================
  trackRecord: { type: [String], maxlength: 5000 },
  recentExits: { type: [String], maxlength: 5000 },
  
  portfolioComposition: [{
    assetClass: { type: String, trim: true },
    allocation: { type: Number, min: 0, max: 100 }
  }],
  
  // ==========================================
  // PROFILE BUILD-UP: MILESTONES & TEAM
  // ==========================================
  goToMarketMilestones: [{
    date: { type: String, trim: true },
    milestone: { type: String, trim: true },
    description: { type: String, maxlength: 1000 }
  }],
  
  operationalMilestones: [{
    date: { type: String, trim: true },
    milestone: { type: String, trim: true },
    description: { type: String, maxlength: 1000 }
  }],
  
  teamBackground: [{
    name: { type: String, trim: true },
    role: { type: String, trim: true },
    bio: { type: String, maxlength: 2000 }
  }],
  
  existingInvestors: [{
    name: { type: String, trim: true },
    role: { type: String, trim: true },
    bio: { type: String, maxlength: 2000 }
  }],
  
  // ==========================================
  // FINANCIAL METRICS
  // ==========================================
  revenueMetrics: [{
    year: { type: Number, min: 1900 },
    arr: { type: Number, min: 0 },
    grossMargin: { type: Number, min: -100, max: 100 },
    ebitda: { type: Number },
    netIncome: { type: Number }
  }],
  
  // ==========================================
  // DOCUMENTS
  // ==========================================
  documents: [{
    name: { type: String, required: true, trim: true },
    type: { type: String, trim: true },
    url: { type: String, required: true, trim: true },
    fileName: { type: String, trim: true },
    isPublic: { type: Boolean, default: false },
    uploadedAt: { type: Date, default: Date.now }
  }],
  
  // ==========================================
  // PROFILE COMPLETION
  // ==========================================
  profileCompletion: { type: Number, default: 0 },
  profileCompletionSections: {
    identityDetails: { type: Boolean, default: false },
    legalEntity: { type: Boolean, default: false },
    roleEngagement: { type: Boolean, default: false },
    additionalDetails: { type: Boolean, default: false },
    documents: { type: Boolean, default: false },
    dashboardPopup1: { type: Boolean, default: false },
    dashboardPopup2: { type: Boolean, default: false },
    dashboardPopup3: { type: Boolean, default: false },
    dashboardPopup4: { type: Boolean, default: false },
    dashboardPopup5: { type: Boolean, default: false },
    dashboardPopup6: { type: Boolean, default: false },
    dashboardPopup7: { type: Boolean, default: false },
    dashboardPopup8: { type: Boolean, default: false }
  }
}, { 
  timestamps: true,
  collection: 'allocators'
});

// ==========================================
// INDEXES FOR PERFORMANCE
// ==========================================
allocatorSchema.index({ allocatorId: 1 });
allocatorSchema.index({ userId: 1 });
allocatorSchema.index({ offlineStatus: 1 });
allocatorSchema.index({ progProfileStatus: 1 });
allocatorSchema.index({ investmentType: 1, geographicFocusContinent: 1 });
allocatorSchema.index({ sectors: 1, industries: 1, targetIndustry: 1 });
allocatorSchema.index({ esIndexed: 1, lastSyncedToES: 1 });
allocatorSchema.index({ 
  'investmentTicketSize.min': 1, 
  'investmentTicketSize.max': 1 
});
allocatorSchema.index({ geographicFocusCountry: 1 });
allocatorSchema.index({ targetAssetClass: 1, targetAssetClassSubClass: 1 });
allocatorSchema.index({ userCategory: 1, userSubCategory: 1 });
allocatorSchema.index({ regions: 1 });
allocatorSchema.index({ dealStage: 1 });
allocatorSchema.index({ 'headquarters.country': 1, 'headquarters.city': 1 });

// ==========================================
// VIRTUAL FIELDS
// ==========================================
allocatorSchema.virtual('investmentRange').get(function() {
  if (this.investmentTicketSize?.min && this.investmentTicketSize?.max) {
    return `$${this.investmentTicketSize.min.toLocaleString()} - $${this.investmentTicketSize.max.toLocaleString()}`;
  }
  return null;
});
/*
allocatorSchema.virtual('profileCompletionPercentage').get(function() {
  const sections = this.profileCompletionSections;
  const booleanFields = Object.keys(sections).filter(key => key !== 'percentage');
  const completed = booleanFields.filter(key => sections[key]).length;
  const total = booleanFields.length;
  return Math.round((completed / total) * 100);
});*/

allocatorSchema.virtual('availableCapital').get(function() {
  return this.dryPowder || 0;
});

// ==========================================
// INSTANCE METHODS
// ==========================================
allocatorSchema.methods.needsESSync = function() {
  if (!this.esIndexed) return true;
  if (!this.lastSyncedToES) return true;
  
  // Check if updated after last sync
  return this.updatedAt > this.lastSyncedToES;
};

allocatorSchema.methods.markAsSynced = function() {
  this.lastSyncedToES = new Date();
  this.esIndexed = true;
  return this.save();
};

allocatorSchema.methods.updateProfileSection = function(section, isComplete = true) {
  if (this.profileCompletionSections[section] !== undefined) {
    this.profileCompletionSections[section] = isComplete;
    
  }
  return this.save();
};

/**
 * Force sync this allocator to Elasticsearch
 * Can be called manually when needed
 */
allocatorSchema.methods.syncToES = async function() {
  const sync = await getESSync();
  if (!sync) {
    console.warn('⚠️ ES sync not available');
    return { success: false, error: 'ES sync not configured' };
  }
  
  const result = await sync.syncAllocatorToES(this, { skipIfDisabled: false });
  
  if (result.success) {
    // Update sync tracking fields without triggering another save hook
    await this.constructor.updateOne(
      { _id: this._id },
      { $set: { esIndexed: true, lastSyncedToES: new Date() } }
    );
  }
  
  return result;
};

// ==========================================
// STATIC METHODS
// ==========================================
allocatorSchema.statics.findByInvestmentType = function(type) {
  return this.find({ investmentType: type });
};

allocatorSchema.statics.findUnsyncedToES = function() {
  return this.find({
    $or: [
      { esIndexed: false },
      { lastSyncedToES: { $exists: false } },
      { $expr: { $gt: ['$updatedAt', '$lastSyncedToES'] } }
    ]
  });
};

allocatorSchema.statics.findActiveInvestors = function(minDryPowder = 0) {
  return this.find({
    dryPowder: { $gte: minDryPowder },
    esIndexed: true,
    isActive: true
  });
};
/*
allocatorSchema.statics.findIncompleteProfiles = function(minCompletion = 0) {
  return this.find({
    'profileCompletion.percentage': { $lt: minCompletion }
  });
};*/

allocatorSchema.statics.findOnlineAllocators = function() {
  return this.find({ offlineStatus: false });
};

allocatorSchema.statics.findOfflineAllocators = function() {
  return this.find({ offlineStatus: true });
};

allocatorSchema.statics.findByProgProfileStatus = function(status) {
  return this.find({ progProfileStatus: status });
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
  "dryPowder",
  "netAssetValue",
  "teamSize",
  "userCategory",
  "userSubCategory",
  "investmentHorizon",
  "dealStage",
  "investmentInstrument",
  "investmentTicketSize",
  "issuerGeographyPreference",
  "sectors",
  "industries",
  "operationalMilestones",
  "teamBackground",
  "investmentPhilosophy",
  "trackRecord",
  "recentExits",
  "portfolioComposition"
];


allocatorSchema.methods.updateProfileCompletion = function () {
  let completed = 0;
  let total = REQUIRED_FIELDS.length;
  let missingFields = [];

  REQUIRED_FIELDS.forEach(field => {
    const value = this[field];

    // For arrays → must contain at least 1 entry
    if (Array.isArray(value)) {
      if (value.length > 0) {
        completed++;
      } else {
        missingFields.push(field);
      }
      return;
    }

    // For numbers → must not be null/undefined
    if (typeof value === 'number') {
      if (value !== null && value !== undefined) {
        completed++;
      } else {
        missingFields.push(field);
      }
      return;
    }

    // For string or any → must be truthy
    if (value) {
      completed++;
    } else {
      missingFields.push(field);
    }
  });

  this.profileCompletion = Math.round((completed / total) * 100);

  console.log("Profile Completion:", this.profileCompletion + "%");
  console.log("Missing Fields:", missingFields);

  return missingFields; // optional, if you want to use it elsewhere
};

// ==========================================
// PRE-SAVE MIDDLEWARE
// ==========================================
allocatorSchema.pre('save', function(next) {
  // Mark as needing ES sync if modified
  if (this.isModified() && this.esIndexed) {
    this.esIndexed = false;
  }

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
// FIX: Properly await the ES sync service loading
allocatorSchema.post('save', async function(doc) {
  console.log(`✅ Allocator saved: ${doc.allocatorId} (${doc.companyName || 'unnamed'})`);
  
  // Sync to Elasticsearch asynchronously (don't block the save response)
  setImmediate(async () => {
    try {
      // CRITICAL FIX: Wait for esSync to be loaded
      const sync = await getESSync();
      
      if (!sync) {
        console.warn(`⚠️ ES sync not available for allocator ${doc.allocatorId}`);
        return;
      }
      
      if (!sync.isAutoSyncEnabled()) {
        console.log(`⏸️ ES auto-sync disabled, skipping allocator ${doc.allocatorId}`);
        return;
      }
      
      const result = await sync.syncAllocatorToES(doc);
      
      if (result.success) {
        // Update sync tracking fields using native driver to bypass Mongoose hooks
        // FIX: Using .collection.updateOne() prevents infinite sync loop
        await doc.constructor.collection.updateOne(
          { _id: doc._id },
          { $set: { esIndexed: true, lastSyncedToES: new Date() } }
        );
        console.log(`✅ ES sync completed for allocator ${doc.allocatorId}`);
      } else {
        console.error(`❌ ES sync failed for allocator ${doc.allocatorId}:`, result.error);
      }
    } catch (err) {
      console.error(`❌ Post-save ES sync failed for allocator ${doc.allocatorId}:`, err.message);
    }
  });
});

// ==========================================
// POST-UPDATE MIDDLEWARE - ELASTICSEARCH SYNC
// ==========================================
// Handle findOneAndUpdate, updateOne, updateMany
allocatorSchema.post(['findOneAndUpdate', 'updateOne'], async function(result) {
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
      
      const Allocator = mongoose.model('Allocator');
      const doc = await Allocator.findOne(filter).lean();
      
      if (doc) {
        const syncResult = await sync.syncAllocatorToES(doc);
        
        if (syncResult.success) {
          // FIX: Using .collection.updateOne() bypasses Mongoose hooks
          // This prevents infinite loop: sync -> updateOne -> hook -> sync
          await Allocator.collection.updateOne(
            { _id: doc._id },
            { $set: { esIndexed: true, lastSyncedToES: new Date() } }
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
allocatorSchema.post(['deleteOne', 'findOneAndDelete'], async function(doc) {
  if (!doc) return;
  
  setImmediate(async () => {
    try {
      const sync = await getESSync();
      if (!sync) return;
      
      await sync.removeAllocatorFromES(doc.allocatorId);
    } catch (err) {
      console.error(`❌ Post-delete ES removal failed for allocator ${doc.allocatorId}:`, err.message);
    }
  });
});

// Pre-remove middleware to capture allocatorId before deletion
allocatorSchema.pre('deleteOne', { document: true, query: false }, async function() {
  this._allocatorIdToRemove = this.allocatorId;
});

allocatorSchema.post('deleteOne', { document: true, query: false }, async function() {
  if (!this._allocatorIdToRemove) return;
  
  setImmediate(async () => {
    try {
      const sync = await getESSync();
      if (!sync) return;
      
      await sync.removeAllocatorFromES(this._allocatorIdToRemove);
    } catch (err) {
      console.error(`❌ Post-delete ES removal failed:`, err.message);
    }
  });
});

const Allocator = mongoose.models.Allocator || mongoose.model('Allocator', allocatorSchema);
export default Allocator;
