// models/portfolio.js
import mongoose from 'mongoose';

const portfolioSchema = new mongoose.Schema(
  {
    allocator_id:          { type: String, required: true },

    investment_type:       { type: String },

    geographic_focus:      { type: [String], default: [] },
    target_industry:       { type: [String], default: [] },

    investment_min_size:   { type: Number },
    investment_max_size:   { type: Number },

    employee_min_range:    { type: Number },
    employee_max_range:    { type: Number },

    investment_thesis:     { type: String },
    preferences:           { type: String },
    deal_execution:        { type: String },
    investment_timeline:   { type: String },

    follow_on_capacity:    { type: [String], default: [] },

    year_of_incorporation: {
      type: Number,
      min: 1800,
      max: () => new Date().getFullYear()
    },

    country_of_incorporation: {
      type: String,
      trim: true,
      index: true
    },

    state_of_incorporation: {
      type: String, // Only for US
      trim: true
    },

    headquarters_city: {
      type: String,
      trim: true,
      index: true
    },

    headquarters_country: {
      type: String,
      trim: true,
      index: true
    },

    logo_url: {
      type: String, // URL or file path
      trim: true
    },

    website: {
      type: String,
      trim: true,
      lowercase: true
    },

    social_media_urls: {
      type: [String],
      default: []
    },

    data_room_urls: {
      type: [String],
      default: []
    },

    net_asset_value: {
      type: Number,
      min: 0
    },

    aum: { // Assets Under Management
      type: Number,
      min: 0
    },

    dry_powder: { // Allocator-specific: unallocated capital
      type: Number,
      min: 0
    },

    team_size_range: {
      type: String,
      enum: ['1-10', '11-50', '51-200', '201-500', '>500', null]
    },

    // ==========================================
    // SECTION 3: ROLE AND ENGAGEMENT CRITERIA
    // ==========================================
    user_category: {
      type: String,
      enum: [
        'Angel Investors & Individual Backers',
        'Venture Capital Firms',
        'Private Equity Firms',
        'Corporate Venture Capital (CVC)',
        'Family Offices',
        'Institutional Investors',
        'Sovereign Wealth Funds (SWFs)',
        'Impact & ESG Investors',
        'Debt & Credit Investors',
        'Alternative Asset Investors',
        'Fund of Funds (FoFs)',
        'Syndicates & SPVs',
        'Tokenized & Blockchain Investors',
        'Platform & Marketplace Investors',
        null
      ],
      index: true
    },

    user_sub_category: {
      type: String,
      trim: true,
      index: true
    },

    investment_horizon: {
      type: String,
      enum: [
        'Short-term (<3 yrs)',
        'Medium (3-7 yrs)',
        'Long (>7 yrs)',
        'Evergreen',
        null
      ]
    },

    deal_stage_preferences: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Pre-Seed',
          'Seed Funding',
          'Series A',
          'Series B/C',
          'Growth / Late Stage',
          'Maturity / Exit',
          'Transitional',
          // Legacy values
          'pre-seed',
          'seed',
          'series A',
          'series B',
          'series C',
          'Growth / Late Stage',
          'Maturity / Exit',
          'Hybrid / Transitional',
          ''
        ]
      }
    },

    investment_instrument: {
      type: [String],
      default: []
    },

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

    // ==========================================
    // INDUSTRY & SECTOR PREFERENCES (4-level hierarchy)
    // ==========================================
    target_sector: {
      type: [String],
      default: [],
      enum: {
        values: [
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
          ''
        ],
        message: '{VALUE} is not a valid sector'
      },
      index: true
    },

    target_industry_group: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Media & Entertainment',
          'Automobiles & Components',
          'Consumer Discretionary Distribution & Retail',
          'Retailing',
          'Consumer Products',
          'Food, Beverage & Tobacco',
          'Banks',
          'Capital Markets',
          'Diversified Financials',
          'Biotechnology',
          'Healthcare Equipment & Supplies',
          'Healthcare Providers & Services',
          'Life Sciences Tools & Services',
          'Capital Goods',
          'Commercial & Professional Services',
          'Transportation',
          'IT Services',
          'Semiconductors & Semiconductor Equipment',
          'Software',
          'Technology Hardware & Equipment',
          'Chemicals',
          'Construction Materials',
          'Metals & Mining',
          'Real Estate',
          'Utilities',
          'Software & Services',
          'Technology Hardware',
          'Paper & Forest Products',
          ''
        ],
        message: '{VALUE} is not a valid industry group'
      }
    },

    target_industry: { 
      type: [String], 
      default: [],
      index: true
    },

    target_sub_industry: {
      type: [String],
      default: []
    },

    // ==========================================
    // INVESTOR TYPE & ASSET CLASS PREFERENCES
    // ==========================================
    investment_type: { 
      type: String,
      enum: ['venture_capital', 'private_equity', 'mergers_acquisitions', null],
      index: true
    },

    target_asset_class: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Traditional Asset Classes',
          'Real Assets',
          'Alternative & Niche Asset Classes',
          'Sector-Specific Asset Classes',
          'Funds & Financial Vehicles',
          'Distressed & Special Situations',
          'Research & Consortium Projects',
          ''
        ],
        message: '{VALUE} is not a valid asset class'
      }
    },

    target_asset_class_sub_class: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Equity', 'Debt', 'Cash and Cash Equivalents', 'Derivatives',
          'Real Estate', 'Infrastructure', 'Commodities', 'Forex',
          'Blockchain & Crypto', 'Litigation Finance', 'Specialty Finance', 'Art & Collectibles',
          'Technology', 'Life Sciences', 'Media & Entertainment', 'Agriculture & Natural Resources',
          'Consumer & Retail', 'Education & Social Impact', 'Aerospace & Defense',
          'Venture Capital Funds', 'Private Equity Funds', 'Hybrid & Crossover Funds',
          'Specialized Funds', 'Single-Asset & Customized Vehicles',
          'Mutual Funds / ETFs', 'Hedge Funds',
          'Distressed Assets', 'Non-Performing Loans', 'Research Consortia',
          ''
        ],
        message: '{VALUE} is not a valid asset class sub-class'
      }
    },

    target_specific_asset_class: {
      type: [String],
      default: []
    },

    target_detailed_asset_type: {
      type: [String],
      default: []
    },

    target_instrument: {
      type: [String],
      default: []
    },

    // ==========================================
    // GEOGRAPHIC PREFERENCES
    // ==========================================
    geographic_focus_continent: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Africa',
          'Asia',
          'Caribbean',
          'Central America',
          'Europe',
          'North America',
          'Oceania',
          'South America',
          ''
        ],
        message: '{VALUE} is not a valid continent'
      },
      index: true
    },

    geographic_focus_country: {
      type: [String],
      default: []
    },

    geographic_exclusion_continent: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Africa',
          'Asia',
          'Caribbean',
          'Central America',
          'Europe',
          'North America',
          'Oceania',
          'South America',
          ''
        ],
        message: '{VALUE} is not a valid continent'
      }
    },

    geographic_exclusion_country: {
      type: [String],
      default: []
    },

    // ==========================================
    // INVESTMENT SIZE CRITERIA
    // ==========================================
    investment_min_size: { 
      type: Number,
      min: 0
    },

    investment_max_size: { 
      type: Number,
      min: 0
    },

    // ==========================================
    // COMPANY SIZE CRITERIA
    // ==========================================
    employee_min_range: { 
      type: Number,
      min: 0
    },

    employee_max_range: { 
      type: Number,
      min: 0
    },

    revenue_min_range: { 
      type: Number,
      min: 0
    },

    revenue_max_range: { 
      type: Number,
      min: 0
    },

    // ==========================================
    // DEAL CRITERIA (ES Matching)
    // ==========================================
    funding_stages: { 
      type: [String],
      default: [],
      enum: {
        values: [
          'Pre-Seed',
          'Seed Funding',
          'Series A',
          'Series B/C',
          'Growth / Late Stage',
          'Maturity / Exit',
          'Transitional',
          // Legacy
          'pre-seed',
          'seed',
          'series A',
          'series B',
          'series C',
          'Growth / Late Stage',
          'Maturity / Exit',
          'Hybrid / Transitional',
          ''
        ],
        message: '{VALUE} is not a valid funding stage'
      }
    },

    filing_types: { 
      type: [String],
      default: [],
      enum: {
        values: ['reg_d', 'reg_cf', 'reg_a_plus', ''],
        message: '{VALUE} is not a valid filing type'
      }
    },

    requires_lead_investor: { 
      type: Boolean, 
      default: false 
    },

    preferred_milestones: { 
      type: [String],
      default: [],
      enum: {
        values: [
          'has_idea', 'mvp_development', 'mvp_complete', 
          'initial_users', 'revenue_generating', 'profitable', ''
        ],
        message: '{VALUE} is not a valid milestone'
      }
    },

    // ==========================================
    // SECTION 4: ADDITIONAL DETAILS (ALLOCATOR)
    // ==========================================
    team_background: {
      type: [{
        name: { type: String, required: true },
        role: { type: String, required: true },
        experience: String,
        credentials: String
      }],
      default: []
    },

    key_operational_milestones: {
      type: String,
      maxlength: 2000
    },

    investment_philosophy: {
      type: String,
      maxlength: 3000
    },

    track_record: {
      type: String,
      maxlength: 3000
      // Should include: # investments, capital deployed, returns, sectors, geographies
    },

    recent_exits: {
      type: String,
      maxlength: 2000
    },

    portfolio_composition: {
      type: [{
        asset_class: { type: String, required: true },
        allocation_percentage: { 
          type: Number, 
          min: 0, 
          max: 100,
          required: true 
        }
      }],
      default: [],
      validate: {
        validator: function(v) {
          const total = v.reduce((sum, item) => sum + item.allocation_percentage, 0);
          return Math.abs(total - 100) < 0.01; // Allow for floating point precision
        },
        message: 'Portfolio allocation must total 100%'
      }
    },

    // ==========================================
    // INVESTMENT STRATEGY (Legacy + New)
    // ==========================================
    investment_thesis: { 
      type: String,
      maxlength: 5000
    },

    preferences: { 
      type: String,
      maxlength: 2000
    },

    deal_execution: { 
      type: String,
      maxlength: 1000
    },

    investment_timeline: { 
      type: String,
      maxlength: 500
    },

    follow_on_capacity: { 
      type: [String], 
      default: [] 
    },

    // ==========================================
    // SECTION 5: DOCUMENT UPLOADS
    // ==========================================
    documents: {
      team_bios: {
        url: String,
        is_public: { type: Boolean, default: false }
      },
      other: {
        type: [{
          name: String,
          url: String,
          is_public: { type: Boolean, default: false }
        }],
        default: []
      }
    },

    // ==========================================
    // DASHBOARD POP-UPS (Progressive Profiling)
    // ==========================================
    strategic_value_add: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Mentorship',
          'Network',
          'Advisory',
          'Strategic Partnerships',
          'Exit Strategy Support',
          'Technology Support',
          'Business Development Support',
          'Others',
          ''
        ]
      }
    },

    reporting_frequency: {
      type: String,
      enum: ['Quarterly', 'Annually', 'ESG-Aligned', null]
    },

    preferred_issuer_categories: {
      type: [String],
      default: []
      // Values from Deal user_category enum
    },

    esg_priorities: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Carbon',
          'DEI',
          'Governance',
          'Circularity',
          'Others',
          ''
        ]
      }
    },

    investment_rationale: {
      type: String,
      maxlength: 2000
    },

    preferred_ownership_target: {
      type: String,
      enum: ['Minority', 'Significant Minority', 'Control', 'Flexible', null]
    },

    risk_appetite: {
      type: String,
      enum: ['High', 'Medium', 'Low', null]
    },

    decision_making_timeframe: {
      type: String,
      enum: ['Urgent <1 month', 'Medium 1-3 months', 'Long >3 months', null]
    },

    decision_making_structure: {
      type: String,
      enum: ['IC-driven', 'Partner-led', 'Family decision', 'Algorithmic', 'DAO votes', 'Others', null]
    },

    minimum_governance_requirements: {
      type: [String],
      default: [],
      enum: {
        values: [
          'Board Seat',
          'Veto Rights',
          'Observer Seat',
          'Others',
          ''
        ]
      }
    },

    strategic_priorities: {
      type: String,
      enum: ['Impact', 'Financial Returns', 'Strategic Value', null]
    },

    coinvestment_preferences: {
      type: String,
      enum: ['Always Co-Invest', 'Selective Co-invest', 'Lead Only', null]
    },

    target_return: {
      type: String,
      maxlength: 500
      // Expected return metrics (IRR, MOIC, ROI)
    },

    // ==========================================
    // VALUE ADD & COMMUNICATION (Legacy)
    // ==========================================
    value_add_capabilities: { 
      type: String,
      maxlength: 2000
    },

    preferred_contact_method: { 
      type: String,
      enum: ['email', 'phone', 'video_call', 'in_person', null]
    },

    intro_message_tone: { 
      type: String,
      enum: ['formal', 'casual', 'professional', null]
    },

    info_sharing_level: { 
      type: String,
      enum: ['minimal', 'standard', 'detailed', null]
    },

    response_handling: { 
      type: String,
      maxlength: 1000
    },

    // ==========================================
    // ELASTICSEARCH SYNC
    // ==========================================
    last_synced_to_es: { 
      type: Date 
    },

    es_indexed: { 
      type: Boolean, 
      default: false,
      index: true
    },

    // ==========================================
    // PROFILE COMPLETION TRACKING
    // ==========================================
    profile_completion: {
      identity_details: { type: Boolean, default: false },
      legal_entity: { type: Boolean, default: false },
      role_engagement: { type: Boolean, default: false },
      additional_details: { type: Boolean, default: false },
      documents: { type: Boolean, default: false },
      dashboard_popup_1: { type: Boolean, default: false }, // Strategic Value Add
      dashboard_popup_2: { type: Boolean, default: false }, // ESG Priorities
      dashboard_popup_3: { type: Boolean, default: false }, // Investment Rationale
      dashboard_popup_4: { type: Boolean, default: false }, // Ownership & Risk
      dashboard_popup_5: { type: Boolean, default: false }, // Decision Making
      dashboard_popup_6: { type: Boolean, default: false }, // Governance
      dashboard_popup_7: { type: Boolean, default: false }, // Strategic Priorities
      dashboard_popup_8: { type: Boolean, default: false }  // Target Return
    }
  },
  { timestamps: true }
);

// ==========================================
// INDEXES FOR PERFORMANCE
// ==========================================
portfolioSchema.index({ investment_type: 1, geographic_focus_continent: 1 });
portfolioSchema.index({ target_sector: 1, target_industry_group: 1, target_industry: 1 });
portfolioSchema.index({ es_indexed: 1, last_synced_to_es: 1 });
portfolioSchema.index({ 
  investment_min_size: 1, 
  investment_max_size: 1 
});
portfolioSchema.index({ geographic_focus_country: 1 });
portfolioSchema.index({ target_asset_class: 1, target_asset_class_sub_class: 1 });
portfolioSchema.index({ user_category: 1, user_sub_category: 1 });
portfolioSchema.index({ regions: 1 });
portfolioSchema.index({ deal_stage_preferences: 1 });
portfolioSchema.index({ headquarters_country: 1, headquarters_city: 1 });

// ==========================================
// VIRTUAL FIELDS
// ==========================================
portfolioSchema.virtual('investment_range').get(function() {
  if (this.investment_min_size && this.investment_max_size) {
    return `$${this.investment_min_size.toLocaleString()} - $${this.investment_max_size.toLocaleString()}`;
  }
  return null;
});

portfolioSchema.virtual('profile_completion_percentage').get(function() {
  const sections = this.profile_completion;
  const completed = Object.values(sections).filter(Boolean).length;
  const total = Object.keys(sections).length;
  return Math.round((completed / total) * 100);
});

portfolioSchema.virtual('available_capital').get(function() {
  return this.dry_powder || 0;
});

// ==========================================
// INSTANCE METHODS
// ==========================================
portfolioSchema.methods.needsESSync = function() {
  if (!this.es_indexed) return true;
  if (!this.last_synced_to_es) return true;
  
  // Check if updated after last sync
  return this.updatedAt > this.last_synced_to_es;
};

portfolioSchema.methods.markAsSynced = function() {
  this.last_synced_to_es = new Date();
  this.es_indexed = true;
  return this.save();
};

portfolioSchema.methods.updateProfileSection = function(section, isComplete = true) {
  if (this.profile_completion[section] !== undefined) {
    this.profile_completion[section] = isComplete;
  }
  return this.save();
};

portfolioSchema.methods.canInvestIn = function(deal) {
  // Check investment size compatibility
  if (this.investment_min_size && deal.funding_amount) {
    if (deal.funding_amount < this.investment_min_size) return false;
  }
  
  if (this.investment_max_size && deal.funding_amount) {
    if (deal.funding_amount > this.investment_max_size) return false;
  }

  // Check if deal stage matches preferences
  if (this.deal_stage_preferences?.length > 0 && deal.deal_stage) {
    if (!this.deal_stage_preferences.includes(deal.deal_stage)) return false;
  }

  // Check geographic exclusions
  if (this.geographic_exclusion_country?.length > 0 && deal.headquarters_country) {
    if (this.geographic_exclusion_country.includes(deal.headquarters_country)) return false;
  }

  if (this.geographic_exclusion_continent?.length > 0 && deal.headquarters_continent) {
    if (this.geographic_exclusion_continent.includes(deal.headquarters_continent)) return false;
  }

  return true;
};

// ==========================================
// STATIC METHODS
// ==========================================
portfolioSchema.statics.findByInvestmentType = function(type) {
  return this.find({ investment_type: type });
};

portfolioSchema.statics.findUnsyncedToES = function() {
  return this.find({
    $or: [
      { es_indexed: false },
      { last_synced_to_es: { $exists: false } },
      { $expr: { $gt: ['$updatedAt', '$last_synced_to_es'] } }
    ]
  });
};

portfolioSchema.statics.findByUserCategory = function(category) {
  return this.find({ user_category: category });
};

portfolioSchema.statics.findByRegions = function(regions) {
  return this.find({
    regions: { $in: Array.isArray(regions) ? regions : [regions] }
  });
};

portfolioSchema.statics.findActiveInvestors = function(minDryPowder = 0) {
  return this.find({
    dry_powder: { $gte: minDryPowder },
    es_indexed: true
  });
};

portfolioSchema.statics.findByInvestmentSize = function(minSize, maxSize) {
  const query = {};
  
  if (minSize) {
    query.investment_max_size = { $gte: minSize };
  }
  
  if (maxSize) {
    query.investment_min_size = { $lte: maxSize };
  }
  
  return this.find(query);
};

portfolioSchema.statics.findIncompleteProfiles = function(minCompletion = 0) {
  return this.aggregate([
    {
      $addFields: {
        completion_count: {
          $size: {
            $filter: {
              input: { $objectToArray: '$profile_completion' },
              cond: { $eq: ['$$this.v', true] }
            }
          }
        },
        total_sections: { $size: { $objectToArray: '$profile_completion' } }
      }
    },
    {
      $addFields: {
        completion_percentage: {
          $multiply: [
            { $divide: ['$completion_count', '$total_sections'] },
            100
          ]
        }
      }
    },
    {
      $match: {
        completion_percentage: { $lt: minCompletion }
      }
    }
  ]);
};

// ==========================================
// PRE-SAVE MIDDLEWARE
// ==========================================
portfolioSchema.pre('save', function(next) {
  // Mark as needing ES sync if modified
  if (this.isModified() && this.es_indexed) {
    this.es_indexed = false;
  }

  // Normalize funding stage values to match new enum
  if (this.isModified('funding_stages') || this.isModified('deal_stage_preferences')) {
    const stageMapping = {
      'pre-seed': 'Pre-Seed',
      'seed': 'Seed Funding',
      'series A': 'Series A',
      'series B': 'Series B/C',
      'series C': 'Series B/C',
      'Hybrid / Transitional': 'Transitional'
    };

    if (this.funding_stages) {
      this.funding_stages = this.funding_stages.map(stage => 
        stageMapping[stage] || stage
      );
    }

    if (this.deal_stage_preferences) {
      this.deal_stage_preferences = this.deal_stage_preferences.map(stage => 
        stageMapping[stage] || stage
      );
    }
  }

  next();
});

const Portfolio = mongoose.models?.Portfolio || mongoose.model('Portfolio', portfolioSchema);
export default Portfolio;