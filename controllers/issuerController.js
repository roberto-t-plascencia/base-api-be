import Issuer from "../models/Issuer.js";
import Deal from "../models/Deal.js";
import User from "../models/User.js";

export const getIssuerProfile = async (req, res) => {
  try {
    /*const issuer = await Issuer.findOne({ userId: req.user.id }).populate(
      "userId",
      "firstName lastName email phone"
    );*/
    const userId = req.user.id;
    let issuer = await Issuer.findOne({ userId });

    if (!issuer) {
      return res.json({
        issuer: null,
        message: "Complete profile setup",
      });
    }

    res.json({ issuer });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const updateIssuerProfile = async (req, res) => {
  try {
    const updateData = req.body;
    const userId = req.user.id;

    let issuer = await Issuer.findOne({ userId });
    const isNew = !issuer;

    if (isNew) {
      issuer = new Issuer({ userId });
    }

    // auto-generate required unique fields if missing (same as onboarding)
    if (!issuer.issuerId) {
      issuer.issuerId = userId;
    }
    if (!issuer.companyId) {
      issuer.companyId = `CMP-${Date.now()}`;
    }

    // Normalize incoming data before applying it to issuer
    if (typeof updateData.headquarters === "string") {
      // Convert "New York, NY" -> { city: "New York", state: "NY" }
      const [city, state] = updateData.headquarters
        .split(",")
        .map((s) => s.trim());
      updateData.headquarters = { city, state };
    }

    if (typeof updateData.teamBackground === "string") {
      updateData.teamBackground = [{ bio: updateData.teamBackground }];
    }

    if (!updateData.companyId) {
      // Auto-generate if missing
      updateData.companyId = `CMP-${Date.now()}`;
    }

    if (updateData.companyType === "C-Corp") {
      // Map to valid enum value
      updateData.companyType = "C Corporation";
    }

    // Ensure yearOfIncorporation doesn’t exceed current year
    const currentYear = new Date().getFullYear();
    if (updateData.yearOfIncorporation > currentYear) {
      updateData.yearOfIncorporation = currentYear;
    }
    Object.assign(issuer, updateData);

    issuer.profileCompletion = calculateProfileCompletion(issuer);
    issuer.lastActive = new Date();
    issuer.lastUpdated = new Date();

    await issuer.save();

    res.json({
      message: isNew ? "Profile created" : "Profile updated",
      issuer,
      completion: issuer.profileCompletion,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const updateOnboardingProgress = async (req, res) => {
  try {
    const { step, data } = req.body;
    const userId = req.user.id;
    let issuer = await Issuer.findOne({ userId });
    if (!issuer) {
      issuer = new Issuer({ userId });
    }
    console.log(issuer);
    if (!issuer.companyId) {
      // Auto-generate if missing
      issuer.companyId = `CMP-${Date.now()}`;
    }
    if (!issuer.issuerId) {
      issuer.issuerId = userId;
    }
    if (!issuer.companyId) {
      issuer.companyId = `CMP-${Date.now()}`;
    }
    console.log(issuer);
    switch (step) {
      case 1: // Identity Details
        if (data.profilePicture !== undefined)
          issuer.profilePicture = data.profilePicture;
        if (data.phoneNumber !== undefined)
          issuer.phoneNumber = data.phoneNumber;
        if (data.digitalPresence !== undefined)
          issuer.digitalPresence = data.digitalPresence;
        if (data.companyType !== undefined)
          issuer.companyType = data.companyType;
        if (data.designation !== undefined)
          issuer.designation = data.designation;
        issuer.registrationStep = 2;
        break;

      case 2: // Legal Entity Details
        if (data.yearOfIncorporation !== undefined)
          issuer.yearOfIncorporation = data.yearOfIncorporation;
        if (data.countryOfIncorporation !== undefined)
          issuer.countryOfIncorporation = data.countryOfIncorporation;
        if (data.stateOfIncorporation !== undefined)
          issuer.stateOfIncorporation = data.stateOfIncorporation;
        if (data.headquarterCity !== undefined) {
          if (!issuer.headquarters) issuer.headquarters = {};
          issuer.headquarters.city = data.headquarterCity;
        }
        if (data.headquarterCountry !== undefined) {
          if (!issuer.headquarters) issuer.headquarters = {};
          issuer.headquarters.country = data.headquarterCountry;
        }
        if (data.companyLogo !== undefined) issuer.logo = data.companyLogo;
        if (data.navAum !== undefined) issuer.netAssetValue = data.navAum;
        if (data.teamSize !== undefined) issuer.teamSize = data.teamSize;
        if (data.aboutUs !== undefined) issuer.aboutUs = data.aboutUs;
        issuer.registrationStep = 3;
        break;

      case 3: // Role and Engagement Criteria
        if (data.userCategory !== undefined)
          issuer.userCategory = data.userCategory;
        if (data.userSubCategory !== undefined)
          issuer.userSubCategory = data.userSubCategory;
        if (data.investmentHorizon !== undefined)
          issuer.investmentHorizon = data.investmentHorizon;
        if (data.regions !== undefined) issuer.regions = data.regions;
        if (data.issuerGeographyPreference !== undefined)
          issuer.issuerGeographyPreference = data.issuerGeographyPreference;
        if (data.sector !== undefined) issuer.sector = data.sector;
        if (data.industry !== undefined) issuer.industry = data.industry;
        if (data.industries !== undefined) issuer.industries = data.industries;
        //if (data.dealStage !== undefined) issuer.dealStage = data.dealStage;
        //if (data.investmentInstrument !== undefined) issuer.investmentInstrument = data.investmentInstrument;
        // if (data.investmentTicketSize !== undefined) issuer.investmentTicketSize = data.investmentTicketSize;
        issuer.registrationStep = 4;
        break;

      case 4: // Additional Details (Profile Build-up)
        if (data.goToMarketMilestones !== undefined)
          issuer.goToMarketMilestones = data.goToMarketMilestones;
        if (typeof data.teamBackground === "string") {
          issuer.teamBackground = [{ bio: data.teamBackground }];
        } else {
          issuer.teamBackground = data.teamBackground;
        }
        if (data.operationalMilestones !== undefined)
          issuer.operationalMilestones = data.operationalMilestones;
        if (data.revenueMetrics !== undefined)
          issuer.revenueMetrics = data.revenueMetrics;
        if (data.existingInvestors !== undefined)
          issuer.existingInvestors = data.existingInvestors;
        issuer.registrationStep = 5;
        break;

      case 5: // Document Uploads
        if (data.documents !== undefined) issuer.documents = data.documents;
        issuer.registrationStep = 6;
        break;
    }

    issuer.profileCompletion = calculateProfileCompletion(issuer);
    await issuer.save();

    res.json({
      message: "Onboarding updated",
      currentStep: issuer.registrationStep,
      completion: issuer.profileCompletion,
    });
  } catch (error) {
    console.error("Onboarding error:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

/*
export const createDeal = async (req, res) => {
  try {
    const {
      title,
      description,
      investmentInstrument,
      targetRaiseAmount,
      dealStage,
      sector,
      industry,
      issuerRegion,
      minimumInvestment,
      fundraisingDeadline,
      highlights,
    } = req.body;

    const issuer = await Issuer.findOne({ userId: req.user.id });
    if (!issuer) {
      return res.status(403).json({ message: "Complete profile first" });
    }

    const deal = new Deal({
      issuerId: issuer._id,
      companyName: issuer.companyName,
      companyLogo: issuer.logo,
      title,
      description,
      investmentInstrument,
      targetRaiseAmount,
      dealStage,
      sector,
      industry,
      issuerRegion,
      minimumInvestment,
      fundraisingDeadline,
      highlights: highlights || [],
    });

    await deal.save();

    res.status(201).json({
      message: "Deal created successfully",
      deal,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};
*/
/*
export const getIssuerDeals = async (req, res) => {
  try {
    const issuer = await Issuer.findOne({ userId: req.user.id });
    if (!issuer) {
      return res.status(403).json({ message: "Issuer profile required" });
    }

    const deals = await Deal.find({ issuerId: issuer._id }).sort({
      createdAt: -1,
    });

    res.json({ deals });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};
*/
/*
export const updateDeal = async (req, res) => {
  try {
    const { dealId } = req.params;
    const updateData = req.body;

    const issuer = await Issuer.findOne({ userId: req.user.id });
    if (!issuer) {
      return res.status(403).json({ message: "Issuer profile required" });
    }

    const deal = await Deal.findOne({ _id: dealId, issuerId: issuer._id });
    if (!deal) {
      return res.status(404).json({ message: "Deal not found" });
    }

    Object.assign(deal, updateData);
    deal.lastUpdated = new Date();

    await deal.save();

    res.json({
      message: "Deal updated successfully",
      deal,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const getDealInterests = async (req, res) => {
  try {
    const { dealId } = req.params;

    const issuer = await Issuer.findOne({ userId: req.user.id });
    if (!issuer) {
      return res.status(403).json({ message: "Issuer profile required" });
    }

    const deal = await Deal.findOne({ _id: dealId, issuerId: issuer._id })
      .populate(
        "interestedAllocators.allocatorId",
        "companyName logo allocatorType"
      )
      .populate("interestedAllocators.userId", "firstName lastName email");

    if (!deal) {
      return res.status(404).json({ message: "Deal not found" });
    }

    res.json({
      interests: deal.interestedAllocators,
      totalInterests: deal.interestedAllocators.length,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const getIssuerDashboard = async (req, res) => {
  try {
    const issuer = await Issuer.findOne({ userId: req.user.id });
    if (!issuer) {
      return res.status(403).json({ message: "Issuer profile required" });
    }

    const deals = await Deal.find({ issuerId: issuer._id });
    const totalDeals = deals.length;
    const activeDeals = deals.filter(
      (deal) => deal.status === "published"
    ).length;
    const totalViews = deals.reduce((sum, deal) => sum + deal.views, 0);
    const totalInterested = deals.reduce(
      (sum, deal) => sum + deal.interestedAllocators.length,
      0
    );

    const recentInterests = await Deal.find({
      issuerId: issuer._id,
      "interestedAllocators.0": { $exists: true },
    })
      .populate("interestedAllocators.allocatorId", "companyName allocatorType")
      .sort({ updatedAt: -1 })
      .limit(5);

    res.json({
      profileStatus: {
        isComplete: issuer.profileCompletion === 100,
        completionPercentage: issuer.profileCompletion,
      },
      dealMetrics: {
        totalDeals,
        activeDeals,
        totalViews,
        totalInterested,
        fundingProgress: calculateFundingProgress(deals),
      },
      recentInterests: recentInterests.map((deal) => ({
        dealId: deal._id,
        title: deal.title,
        allocators: deal.interestedAllocators.map((interest) => ({
          companyName: interest.allocatorId?.companyName,
          interestLevel: interest.interestLevel,
          contactedAt: interest.contactedAt,
        })),
      })),
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};
*/
export const uploadDocuments = async (req, res) => {
  try {
    const { documents } = req.body;
    const userId = req.user.id;

    const issuer = await Issuer.findOne({ userId });
    if (!issuer) {
      return res.status(403).json({ message: "Issuer profile required" });
    }

    if (documents && Array.isArray(documents)) {
      issuer.documents = [...issuer.documents, ...documents];
      await issuer.save();
    }

    res.json({
      message: "Documents uploaded successfully",
      documents: issuer.documents,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const updateDocumentVisibility = async (req, res) => {
  try {
    const { documentId, isPublic } = req.body;
    const userId = req.user.id;

    const issuer = await Issuer.findOne({ userId });
    if (!issuer) {
      return res.status(403).json({ message: "Issuer profile required" });
    }

    const document = issuer.documents.id(documentId);
    if (document) {
      document.isPublic = isPublic;
      await issuer.save();
    }

    res.json({
      message: "Document visibility updated",
      document,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

// Helper functions

const calculateProfileCompletion = (issuer) => {
  const stringFields = [
    issuer.profilePicture,
    issuer.phoneNumber,
    issuer.digitalPresence?.website ||
      issuer.digitalPresence?.linkedin ||
      issuer.digitalPresence?.socialMedia,
    issuer.companyType,
    issuer.designation,
    issuer.logo,
    issuer.yearOfIncorporation,
    issuer.countryOfIncorporation,
    issuer.stateOfIncorporation,
    issuer.headquarters?.state,
    issuer.headquarters?.city,
    issuer.navAum,
    issuer.teamSize,
    issuer.aboutUs,
    issuer.userCategory,
    issuer.userSubCategory,
    issuer.investmentHorizon,
  ];

  const arrayFields = [
    issuer.regions,
    issuer.sector ? [issuer.sector] : [],
    issuer.industries,
    issuer.goToMarketMilestones,
    issuer.teamBackground,
    issuer.operationalMilestones,
    issuer.revenueMetrics,
    issuer.existingInvestors,
  ];

  const hasDocuments = issuer.documents && issuer.documents.length > 0 ? 1 : 0;

  const filledStringFields = stringFields.filter(
    (field) => field && field.toString().trim() !== ""
  ).length;

  const filledArrayFields = arrayFields.filter(
    (field) => field && field.length > 0
  ).length;

  const totalFilledFields =
    filledStringFields + filledArrayFields + hasDocuments;
  const totalFields = stringFields.length + arrayFields.length + 1;

  return Math.round((totalFilledFields / totalFields) * 100);
};

const calculateFundingProgress = (deals) => {
  if (deals.length === 0) return 0;

  const totalTarget = deals.reduce(
    (sum, deal) => sum + deal.targetRaiseAmount,
    0
  );
  const totalCurrent = deals.reduce(
    (sum, deal) => sum + deal.currentCommitment,
    0
  );

  return totalTarget > 0 ? (totalCurrent / totalTarget) * 100 : 0;
};

// ==========================================
// PUBLIC/ADMIN ENDPOINTS - Add these to issuerController.js
// ==========================================

/**
 * Get all issuers with filtering, pagination, and sorting
 * GET /api/issuers?limit=10&page=1&operatingStatus=active&sector=Technology
 */
/*
export const getAllIssuers = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      sort = '-createdAt',
      fields,
      ...filters
    } = req.query;

    // Build query
    const query = {};
    
    // Apply filters
    Object.keys(filters).forEach(key => {
      if (filters[key]) {
        // Handle nested fields like headquarters.country
        if (key.includes('.')) {
          query[key] = filters[key];
        } else {
          query[key] = filters[key];
        }
      }
    });

    // Execute query with pagination
    const skip = (page - 1) * limit;
    
    let queryBuilder = Issuer.find(query)
      .limit(parseInt(limit))
      .skip(skip)
      .sort(sort);
    
    // Select specific fields if requested
    if (fields) {
      queryBuilder = queryBuilder.select(fields.split(',').join(' '));
    }
    
    const issuers = await queryBuilder;
    const total = await Issuer.countDocuments(query);

    res.json({
      success: true,
      data: issuers,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get all issuers error:', error);
    res.status(500).json({ 
      success: false,
      message: 'Server error', 
      error: error.message 
    });
  }
};
*/
/**
 * Get single issuer by ID
 * GET /api/issuers/:id
 */
export const getIssuerById = async (req, res) => {
  try {
    const { id } = req.params;

    const issuer = await Issuer.findById(id).populate(
      "userId",
      "firstName lastName email"
    );

    if (!issuer) {
      return res.status(404).json({
        success: false,
        message: "Issuer not found",
      });
    }

    res.json({
      success: true,
      data: issuer,
    });
  } catch (error) {
    console.error("Get issuer by ID error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};

/**
 * Get issuer by companyId
 * GET /api/issuers/company/:companyId
 */
/*
export const getIssuerByCompanyId = async (req, res) => {
  try {
    const { companyId } = req.params;
    
    const issuer = await Issuer.findOne({ companyId })
      .populate('userId', 'firstName lastName email');
    
    if (!issuer) {
      return res.status(404).json({ 
        success: false,
        message: 'Issuer not found' 
      });
    }

    res.json({
      success: true,
      data: issuer
    });
  } catch (error) {
    console.error('Get issuer by companyId error:', error);
    res.status(500).json({ 
      success: false,
      message: 'Server error', 
      error: error.message 
    });
  }
};
*/
/**
 * Search issuers by name
 * GET /api/issuers/search?q=capital
 */
/*
export const searchIssuers = async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;
    
    if (!q) {
      return res.status(400).json({ 
        success: false,
        message: 'Search query required' 
      });
    }

    const issuers = await Issuer.find({
      $or: [
        { companyName: { $regex: q, $options: 'i' } },
        { aboutUs: { $regex: q, $options: 'i' } }
      ]
    })
    .limit(parseInt(limit))
    .select('companyName companyId operatingStatus dealStatus industries headquarters');

    res.json({
      success: true,
      data: issuers,
      count: issuers.length
    });
  } catch (error) {
    console.error('Search issuers error:', error);
    res.status(500).json({ 
      success: false,
      message: 'Server error', 
      error: error.message 
    });
  }
};
*/
/**
 * Get issuer count with optional filters
 * GET /api/issuers/count?operatingStatus=active
 */
/*
export const getIssuerCount = async (req, res) => {
  try {
    const filters = req.query;
    const query = {};
    
    Object.keys(filters).forEach(key => {
      if (filters[key]) {
        query[key] = filters[key];
      }
    });

    const count = await Issuer.countDocuments(query);

    res.json({
      success: true,
      count
    });
  } catch (error) {
    console.error('Get issuer count error:', error);
    res.status(500).json({ 
      success: false,
      message: 'Server error', 
      error: error.message 
    });
  }
};
*/
/**
 * Get unique values for a field (for filters)
 * GET /api/issuers/distinct/:field
 */
/** 
export const getDistinctValues = async (req, res) => {
  try {
    const { field } = req.params;
    
    const values = await Issuer.distinct(field);

    res.json({
      success: true,
      field,
      values
    });
  } catch (error) {
    console.error('Get distinct values error:', error);
    res.status(500).json({ 
      success: false,
      message: 'Server error', 
      error: error.message 
    });
  }
};
*/
