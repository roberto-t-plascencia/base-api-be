import Allocator from "../models/Allocator.js";
import Deal from "../models/Deal.js";

const calculateProfileCompletion = (allocator) => {
  const stringFields = [
    allocator.profilePicture,
    allocator.phoneNumber,
    allocator.digitalPresence?.website ||
      allocator.digitalPresence?.linkedin ||
      allocator.digitalPresence?.socialMedia,
    allocator.companyType,
    allocator.designation,
    allocator.logo,
    allocator.yearOfIncorporation,
    allocator.countryOfIncorporation,
    allocator.stateOfIncorporation,
    allocator.headquarters?.state,
    allocator.headquarters?.city,
    allocator.navAum,
    allocator.dryPowder,
    allocator.teamSize,
    allocator.userCategory,
    allocator.userSubCategory,
    allocator.investmentHorizon,
    allocator.investmentPhilosophy,
    allocator.trackRecord,
    allocator.recentExits,
  ];

  const arrayFields = [
    allocator.regions,
    allocator.sectors,
    allocator.industries,
    allocator.teamBackground,
    allocator.operationalMilestones,
    allocator.portfolioComposition,
  ];

  const hasDocuments =
    allocator.documents && allocator.documents.length > 0 ? 1 : 0;

  const filledStringFields = stringFields.filter(
    (field) => field && typeof field === "string" && field.trim() !== ""
  ).length;

  const filledArrayFields = arrayFields.filter(
    (field) => field && field.length > 0
  ).length;

  const totalFilledFields =
    filledStringFields + filledArrayFields + hasDocuments;
  const totalFields = stringFields.length + arrayFields.length + 1;

  return Math.round((totalFilledFields / totalFields) * 100);
};

export const getAllocatorProfile = async (req, res) => {
  try {
    const allocator = await Allocator.findOne({ userId: req.user.id }).populate(
      "userId",
      "firstName lastName email phone"
    );

    if (!allocator) {
      return res.json({
        allocator: null,
        message: "Complete profile setup",
      });
    }

    res.json({ allocator });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const updateAllocatorProfile = async (req, res) => {
  try {
    const updateData = req.body;
    const userId = req.user.id;

    let allocator = await Allocator.findOne({ userId });
    const isNew = !allocator;

   if (isNew) {
      allocator = new Allocator({ userId });
    }

    // auto-generate required fields if missing (same as onboarding)
    if (!allocator.allocatorId) {
      allocator.allocatorId = userId;
    }
    if (!allocator.companyName) {
      allocator.companyName = req.user?.companyName || "Temp";
    }

    Object.assign(allocator, updateData);
    
    allocator.lastActive = new Date();

    // pre-save middleware handles profileCompletion automatically
    await allocator.save();

    res.json({
      message: isNew ? "Profile created" : "Profile updated",
      allocator,
      completion: allocator.profileCompletion,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

export const updateOnboardingProgress = async (req, res) => {
 // try {
    const { step, data } = req.body;
    const userId = req.user.id;

    let allocator = await Allocator.findOne({ userId });
    const isNew = !allocator;
    if (!allocator) {
      allocator = new Allocator({
        userId,
        allocatorId: userId,
        companyName: req.user.companyName || "Temp",
      });
    }

    switch (step) {
      case 1: // Identity Details
        if (data.profilePicture !== undefined)
          allocator.profilePicture = data.profilePicture;
        if (data.phoneNumber !== undefined)
          allocator.phoneNumber = data.phoneNumber;
        if (data.digitalPresence !== undefined)
          allocator.digitalPresence = data.digitalPresence;
        if (data.companyType !== undefined)
          allocator.companyType = data.companyType;
        if (data.designation !== undefined)
          allocator.designation = data.designation;
        allocator.registrationStep = 2;
        allocator.profileCompletionSections.identityDetails = true;
        break;

      case 2: // Legal Entity Details
        if (data.logo !== undefined) allocator.logo = data.logo;
        if (data.yearOfIncorporation !== undefined)
          allocator.yearOfIncorporation = data.yearOfIncorporation;
        if (data.countryOfIncorporation !== undefined)
          allocator.countryOfIncorporation = data.countryOfIncorporation;
        if (data.stateOfIncorporation !== undefined)
          allocator.stateOfIncorporation = data.stateOfIncorporation;
        if (data.headquarterCity !== undefined) {
          if (!allocator.headquarters) allocator.headquarters = {};
          allocator.headquarters.city = data.headquarterCity;
        }
        if (data.headquarterCountry !== undefined) {
          if (!allocator.headquarters) allocator.headquarters = {};
          allocator.headquarters.country = data.headquarterCountry;
        }
        if (data.digitalPresence !== undefined)
          allocator.digitalPresence = data.digitalPresence;
        if (data.navAum !== undefined) allocator.netAssetValue = data.navAum;
        if (data.dryPowder !== undefined) allocator.dryPowder = data.dryPowder;
        if (data.teamSize !== undefined) allocator.teamSize = data.teamSize;
        //if (data.aboutUs !== undefined) allocator.aboutUs = data.aboutUs;
        //if (data.mission !== undefined) allocator.mission = data.mission;
        //if (data.vision !== undefined) allocator.vision = data.vision;
        allocator.registrationStep = 3;
        allocator.profileCompletionSections.legalEntity = true;
        break;

      case 3: // Investment Preferences
        if (data.userCategory !== undefined)
          allocator.userCategory = data.userCategory;
        if (data.userSubCategory !== undefined)
          allocator.userSubCategory = data.userSubCategory;
        if (data.investmentHorizon !== undefined)
          allocator.investmentHorizon = data.investmentHorizon;
        if (data.preferredDealStages !== undefined)
          allocator.dealStage = data.preferredDealStages;
        if (data.investmentInstrument !== undefined)
          allocator.investmentInstrument = data.investmentInstrument;
        if (data.ticketSize !== undefined)
          allocator.investmentTicketSize = data.ticketSize;
        if (data.issuerGeographyPreference !== undefined)
          allocator.issuerGeographyPreference = data.issuerGeographyPreference;
        if (data.sectors !== undefined)
          allocator.sectors = data.sectors;
        if (data.industries !== undefined)
          allocator.industries = data.industries;
        allocator.registrationStep = 4;
        allocator.profileCompletionSections.roleEngagement = true;
        break;

      case 4: // Portfolio & Team
        if (data.teamBackground !== undefined)
          allocator.teamBackground = data.teamBackground;
        if (data.operationalMilestones !== undefined)
          allocator.operationalMilestones = data.operationalMilestones;
        if (data.investmentPhilosophy !== undefined)
          allocator.investmentPhilosophy = data.investmentPhilosophy;
        if (data.trackRecord !== undefined)
          allocator.trackRecord = data.trackRecord;
        if (data.recentExits !== undefined)
          allocator.recentExits = data.recentExits;
        if (data.portfolioComposition !== undefined)
          allocator.portfolioComposition = data.portfolioComposition;
        allocator.registrationStep = 5;
        allocator.profileCompletionSections.additionalDetails = true;
        break;

      case 5: // Documents
        if (data.documents !== undefined) allocator.documents = data.documents;
        allocator.registrationStep = 6;
        allocator.profileCompletionSections.documents = true;
        break;
    }

    //const completionPercentage = calculateProfileCompletion(allocator);
    //allocator.profileCompletion.percentage = completionPercentage;
    allocator.lastActive = new Date();

    // skip validation for step 1
    await allocator.save({
      validateBeforeSave: !isNew && allocator.registrationStep > 1,
    });

    res.json({
      message: "Onboarding updated",
      currentStep: allocator.registrationStep,
      profileCompletion: allocator.profileCompletion,
      allocator: allocator,
      user: userId,
    });
 // } catch (error) {
//    res.status(500).json({ message: "Server error", error: error.message });
 // }
};
/*
export const expressInterestInDeal = async (req, res) => {
  try {
    const { dealId } = req.params;
    const { interestLevel, notes } = req.body;

    const allocator = await Allocator.findOne({ userId: req.user.id });
    if (!allocator) {
      return res.status(403).json({ message: "Complete profile first" });
    }

    const deal = await Deal.findById(dealId);
    if (!deal) {
      return res.status(404).json({ message: "Deal not found" });
    }

    const existingIndex = deal.interestedAllocators.findIndex(
      (interest) => interest.allocatorId.toString() === allocator._id.toString()
    );

    if (existingIndex !== -1) {
      deal.interestedAllocators[existingIndex].interestLevel = interestLevel;
      deal.interestedAllocators[existingIndex].notes = notes;
    } else {
      deal.interestedAllocators.push({
        allocatorId: allocator._id,
        userId: req.user.id,
        interestLevel: interestLevel || "interested",
        notes: notes || "",
      });
    }

    await deal.save();

    res.json({
      message: "Interest expressed",
      dealId: deal._id,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const addToDealFlow = async (req, res) => {
  try {
    const { dealId } = req.params;

    const allocator = await Allocator.findOne({ userId: req.user.id });
    if (!allocator) {
      return res.status(403).json({ message: "Complete profile first" });
    }

    const deal = await Deal.findById(dealId);
    if (!deal) {
      return res.status(404).json({ message: "Deal not found" });
    }

    const existingIndex = deal.interestedAllocators.findIndex(
      (interest) => interest.allocatorId.toString() === allocator._id.toString()
    );

    if (existingIndex !== -1) {
      deal.interestedAllocators[existingIndex].interestLevel =
        "added_to_deal_flow";
    } else {
      deal.interestedAllocators.push({
        allocatorId: allocator._id,
        userId: req.user.id,
        interestLevel: "added_to_deal_flow",
      });
    }

    await deal.save();

    res.json({
      message: "Added to deal flow",
      dealId: deal._id,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const getMatchingDeals = async (req, res) => {
  try {
    const allocator = await Allocator.findOne({ userId: req.user.id });
    if (!allocator) {
      return res.status(403).json({ message: "Complete profile first" });
    }

    const {
      sector,
      industry,
      instrumentType,
      issuerRegion,
      dealStage,
      minAmount,
      maxAmount,
      minMatchScore,
      sortBy = "top_matches",
    } = req.query;

    const query = { status: "published", isActive: true };

    if (sector) query.sector = { $in: sector.split(",") };
    if (industry) query.industry = { $in: industry.split(",") };
    if (instrumentType)
      query.investmentInstrument = { $in: instrumentType.split(",") };
    if (issuerRegion) query.issuerRegion = { $in: issuerRegion.split(",") };
    if (dealStage) query.dealStage = { $in: dealStage.split(",") };
    if (minMatchScore) query.matchScore = { $gte: parseInt(minMatchScore) };

    if (minAmount || maxAmount) {
      query.targetRaiseAmount = {};
      if (minAmount) query.targetRaiseAmount.$gte = parseInt(minAmount);
      if (maxAmount) query.targetRaiseAmount.$lte = parseInt(maxAmount);
    }

    let sortOptions = {};
    switch (sortBy) {
      case "recently_added":
        sortOptions = { createdAt: -1 };
        break;
      case "offering_size_asc":
        sortOptions = { targetRaiseAmount: 1 };
        break;
      case "offering_size_desc":
        sortOptions = { targetRaiseAmount: -1 };
        break;
      case "top_matches":
      default:
        sortOptions = { matchScore: -1, createdAt: -1 };
    }

    const deals = await Deal.find(query)
      .populate("issuerId", "companyName logo headquarters aboutUs mission")
      .sort(sortOptions);

    res.json({
      deals,
      totalCount: deals.length,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const getAllocatorDashboard = async (req, res) => {
  try {
    const allocator = await Allocator.findOne({ userId: req.user.id });
    if (!allocator) {
      return res.status(403).json({ message: "Complete profile first" });
    }

    const interestedDeals = await Deal.find({
      "interestedAllocators.allocatorId": allocator._id,
    })
      .populate("issuerId", "companyName logo industry")
      .sort({ updatedAt: -1 });

    const totalDealsInterested = interestedDeals.length;
    const dealsInDueDiligence = interestedDeals.filter((deal) =>
      deal.interestedAllocators.some(
        (interest) =>
          interest.allocatorId.toString() === allocator._id.toString() &&
          interest.interestLevel === "due_diligence"
      )
    ).length;

    const dealsWithTermSheets = interestedDeals.filter((deal) =>
      deal.interestedAllocators.some(
        (interest) =>
          interest.allocatorId.toString() === allocator._id.toString() &&
          interest.interestLevel === "term_sheet"
      )
    ).length;

    res.json({
      profileStatus: {
        isComplete: allocator.profileCompletion === 100,
        completionPercentage: allocator.profileCompletion,
      },
      dealMetrics: {
        totalDealsInterested,
        dealsInDueDiligence,
        dealsWithTermSheets,
        recentActivity: interestedDeals.length,
      },
      recentInterests: interestedDeals.slice(0, 5).map((deal) => ({
        dealId: deal._id,
        title: deal.title,
        issuer: deal.issuerId?.companyName,
        amount: deal.amount,
        stage: deal.stage,
        interestLevel: deal.interestedAllocators.find(
          (interest) =>
            interest.allocatorId.toString() === allocator._id.toString()
        )?.interestLevel,
        lastUpdated: deal.updatedAt,
      })),
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};
*/
// ==========================================
// PUBLIC/ADMIN ENDPOINTS - Add these to allocatorController.js
// ==========================================

/**
 * Get all allocators with filtering, pagination, and sorting
 * GET /api/allocators?limit=10&page=1&userCategory=Venture%20Capital%20Firms&regions=USA
 */
/*
export const getAllAllocators = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      sort = "-createdAt",
      fields,
      ...filters
    } = req.query;

    // Build query
    const query = {};

    // Apply filters
    Object.keys(filters).forEach((key) => {
      if (filters[key]) {
        // Handle nested fields like headquarters.country
        if (key.includes(".")) {
          query[key] = filters[key];
        } else if (
          key === "regions" ||
          key === "sectors" ||
          key === "dealStage"
        ) {
          // Handle array fields
          query[key] = { $in: filters[key].split(",") };
        } else {
          query[key] = filters[key];
        }
      }
    });

    // Execute query with pagination
    const skip = (page - 1) * limit;

    let queryBuilder = Allocator.find(query)
      .limit(parseInt(limit))
      .skip(skip)
      .sort(sort);

    // Select specific fields if requested
    if (fields) {
      queryBuilder = queryBuilder.select(fields.split(",").join(" "));
    }

    const allocators = await queryBuilder;
    const total = await Allocator.countDocuments(query);

    res.json({
      success: true,
      data: allocators,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get all allocators error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};
*
/**
 * Get single allocator by ID
 * GET /api/allocators/:id
 */

export const getAllocatorById = async (req, res) => {
  try {
    const { id } = req.params;

    const allocator = await Allocator.findById(id).populate(
      "userId",
      "firstName lastName email"
    );

    if (!allocator) {
      return res.status(404).json({
        success: false,
        message: "Allocator not found",
      });
    }

    res.json({
      success: true,
      data: allocator,
    });
  } catch (error) {
    console.error("Get allocator by ID error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};

/**
 * Get allocator by allocatorId
 * GET /api/allocators/company/:allocatorId
 */
/*
export const getAllocatorByAllocatorId = async (req, res) => {
  try {
    const { allocatorId } = req.params;

    const allocator = await Allocator.findOne({ allocatorId }).populate(
      "userId",
      "firstName lastName email"
    );

    if (!allocator) {
      return res.status(404).json({
        success: false,
        message: "Allocator not found",
      });
    }

    res.json({
      success: true,
      data: allocator,
    });
  } catch (error) {
    console.error("Get allocator by allocatorId error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};

/**
 * Search allocators by name
 * GET /api/allocators/search?q=fund
 */
/*
export const searchAllocators = async (req, res) => {
  try {
    const { q, limit = 20 } = req.query;

    if (!q) {
      return res.status(400).json({
        success: false,
        message: "Search query required",
      });
    }

    const allocators = await Allocator.find({
      $or: [
        { companyName: { $regex: q, $options: "i" } },
        { aboutUs: { $regex: q, $options: "i" } },
      ],
    })
      .limit(parseInt(limit))
      .select(
        "companyName allocatorId userCategory regions sectors headquarters aum"
      );

    res.json({
      success: true,
      data: allocators,
      count: allocators.length,
    });
  } catch (error) {
    console.error("Search allocators error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};
*/
/**
 * Get allocator count with optional filters
 * GET /api/allocators/count?userCategory=Venture%20Capital%20Firms
 */
/*
export const getAllocatorCount = async (req, res) => {
  try {
    const filters = req.query;
    const query = {};

    Object.keys(filters).forEach((key) => {
      if (filters[key]) {
        if (key === "regions" || key === "sectors") {
          query[key] = { $in: filters[key].split(",") };
        } else {
          query[key] = filters[key];
        }
      }
    });

    const count = await Allocator.countDocuments(query);

    res.json({
      success: true,
      count,
    });
  } catch (error) {
    console.error("Get allocator count error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};
*/
/**
 * Get unique values for a field (for filters)
 * GET /api/allocators/distinct/:field
 */
/*
export const getDistinctValues = async (req, res) => {
  try {
    const { field } = req.params;

    const values = await Allocator.distinct(field);

    res.json({
      success: true,
      field,
      values,
    });
  } catch (error) {
    console.error("Get distinct values error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};*/
