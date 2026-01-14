import mongoose from "mongoose";

const userProfileSchema = new mongoose.Schema({
  // Core user reference
  userId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true 
  },
  
  // Role selection (issuer or allocator)
  role: { 
    type: String, 
    enum: ['issuer', 'allocator'], 
    required: true 
  },
  
  // ===== COMMON FIELDS (Both Roles) =====
  dealCategories: [{
    type: String,
    enum: ['venture_capital', 'private_equity', 'mergers_acquisitions']
  }],
  agreedToTerms: { type: Boolean, default: false },
  agreedToMarketing: { type: Boolean, default: false },
  registrationStep: { type: Number, default: 1 }, // Tracks current step (1-9)
  profileCompletion: { type: Number, default: 0 }, // Percentage (0-100)
  
  // ===== ALLOCATOR SPECIFIC FIELDS =====
  allocatorCategories: [{
    type: String,
    enum: ['family_high_net_worth', 'accelerators_programs', 'angels_syndicates', 'funds_investment_vehicles', 'institutional', 'strategic_investors', 'search_platform_buyers', 'custom']
  }],
  customAllocatorCategory: { type: String },
  preferredRegions: [{
    type: String,
    enum: ['usa', 'europe', 'gcc', 'asia', 'latam', 'mena', 'africa', 'global']
  }],
  preferredMetrics: [{
    type: String,
    enum: ['tam', 'ebitda', 'revenue', 'profit', 'gross_margin', 'burn_rate']
  }],
  preferredDealStages: [{
    type: String,
    enum: ['pre_seed', 'seed_funding', 'series_a', 'series_b_c', 'growth_late_stage', 'maturity_exit', 'transitional']
  }],
  investmentInstruments: [{
    type: String,
    enum: ['common_shares', 'safes', 'warrants', 'term_loans', 'secured_loans', 'fixed_rate_loans', 'high_risk_loans', 'pk_loans', 'custom']
  }],
  customInvestmentInstrument: { type: String },
  ticketSize: {
    min: { type: Number },
    max: { type: Number }
  },
  
  // ===== ISSUER SPECIFIC FIELDS =====
  companyName: { type: String },
  industry: { 
    type: String,
    enum: ['fintech', 'healthtech', 'cleantech', 'edtech', 'ai_ml', 'custom']
  },
  customIndustry: { type: String },
  dealTypes: [{
    type: String,
    enum: ['seed', 'series_a_b_c_plus', 'growth_capital', 'buyouts', 'late_stage', 'spac_de_spac', 'debt_instruments', 'secondary_market_deals', 'strategic_acquisitions', 'custom']
  }],
  customDealType: { type: String },
  issuerCategory: [{
    type: String,
    enum: ['startup_early_venture', 'late_stage_venture', 'emerging_convergent', 'sector_specific', 'funds_investment_vehicles', 'search_platform_buyers', 'alternative_niche_asset_buyers', 'secondary_market_deals', 'corporate_public', 'custom']
  }],
  customIssuerCategory: { type: String },
  regionalFocus: [{
    type: String,
    enum: ['usa', 'europe', 'gcc', 'asia', 'latam', 'mena', 'africa', 'global']
  }],
  dealStage: {
    type: String,
    enum: ['pre_seed', 'seed_funding', 'series_a', 'series_b_c', 'growth_late_stage', 'maturity_exit', 'transitional']
  },
  issuerSubCategory: [{
    type: String,
    enum: ['founders', 'angel_led_accelerator_graduates', 'deep_tech_academic_spinouts', 'web3_dao_issuers', 'micro_vcs_solo_gps_as_issuers', 'custom']
  }],
  customIssuerSubCategory: { type: String }

}, { timestamps: true });

const UserProfile = mongoose.models.UserProfile || mongoose.model('UserProfile', userProfileSchema);
export default UserProfile;