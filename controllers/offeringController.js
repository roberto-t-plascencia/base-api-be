// controllers/offeringController.js
import mongoose from "mongoose";
import Offering from "../models/Offering.js";
import Issuer from "../models/Issuer.js";

// Synced with Offering schema enum: ['draft', 'active', 'published', 'funded', 'closed', 'cancelled', 'completed']
const OFFERING_STATUS = {
  draft: "draft",
  active: "active",
  published: "published",
  funded: "funded",
  closed: "closed",
  cancelled: "cancelled",
  completed: "completed",
};

function isValidStatus(status) {
  return Object.values(OFFERING_STATUS).includes(status);
}

// new helper: normalize + validate instrumentType
function normalizeInstrumentType(raw) {
  if (raw == null) return raw;
  const allowed = Offering.schema.path('instrumentType').enumValues || [];
  console.log( allowed);
  console.log(raw)
  // direct match
  if (allowed.includes(raw)) return raw;

  // normalize common variants: lower, replace spaces/dashes with underscore
  const candidate = String(raw).toLowerCase().trim().replace(/[\s-]+/g, "_");

  if (allowed.includes(candidate)) return candidate;

  // heuristic mappings for common front-end variants
  const heuristics = {
    annuity_contracts: ["annuitycontracts", "annuity_contract", "annuity-contracts", "annuity contracts", "annuity"],
    "cop-invest_interests": ["coinvest_interests", "co_invest_interests", "co-invest_interests", "coinvest_interests"]
  };

  for (const [canon, variants] of Object.entries(heuristics)) {
    if (variants.includes(candidate) || variants.some(v => candidate.includes(v))) {
      if (allowed.includes(canon)) return canon;
    }
  }

  // no match
  return { error: true, received: raw, allowed };
}

// ========== HELPER FUNCTION: UPDATE ISSUER'S activeOffer STATUS ==========

/**
 * Updates the issuer's activeOffer field based on whether they have any active offerings
 * @param {string|ObjectId} issuerId - The issuer's ID
 */
async function updateIssuerActiveOfferStatus(issuerId) {
  try {
    if (!issuerId) {
      console.warn("updateIssuerActiveOfferStatus: No issuerId provided");
      return;
    }

    // Check if there are any active offerings for this issuer
    const activeOfferingsCount = await Offering.countDocuments({
      issuerId: new mongoose.Types.ObjectId(issuerId),
      status: OFFERING_STATUS.active,
    });

    // Update the issuer's activeOffer field
    const issuer = await Issuer.findById(issuerId);
    if (issuer) {
      const hasActiveOffer = activeOfferingsCount > 0;
      
      // Only update if the value has changed to avoid unnecessary saves
      if (issuer.activeOffer !== hasActiveOffer) {
        issuer.activeOffer = hasActiveOffer;
        await issuer.save();
        console.log(`✅ Updated issuer ${issuerId} activeOffer to: ${hasActiveOffer}`);
      }
    } else {
      console.warn(`⚠️ Issuer ${issuerId} not found when updating activeOffer status`);
    }
  } catch (err) {
    console.error("ERROR updating issuer activeOffer status:", err);
  }
}

// ========== CREATE / PUBLISH OFFERING ==========

export async function createOffering(req, res) {
  try {
    // issuer is the logged-in user
    const issuerId = req.user?.id;
    const data = req.body;
    // normalize/validate instrumentType before using it
    const normalized = normalizeInstrumentType(data.instrumentType);
    if (normalized && normalized.error) {
      return res.status(400).json({
        message: `Invalid instrumentType: received "${normalized.received}". Allowed values: ${normalized.allowed.join(
          ", "
        )}`,
      });
    }
    const instrumentTypeValue = normalized || data.instrumentType;

    if (!issuerId) {
      return res
        .status(400)
        .json({ message: "issuerId is required to create an offering" });
    }

    // default status - offerings start as 'active'
    let initialStatus = data.status || OFFERING_STATUS.active;

    if (!isValidStatus(initialStatus)) {
      return res.status(400).json({ message: "Invalid offering status" });
    }

    // ensure only ONE active offering per issuer
    if (initialStatus === OFFERING_STATUS.active) {
      const existingActive = await Offering.findOne({
        issuerId: new mongoose.Types.ObjectId(issuerId),
        status: OFFERING_STATUS.active,
      });

      if (existingActive) {
        return res.status(400).json({
          message:
            "Issuer already has an active offering. Complete or cancel it before creating a new active offering.",
        });
      }
    }
    data.instrumentType = instrumentTypeValue;
    console.log(data)
    const offering = new Offering({
      issuerId: new mongoose.Types.ObjectId(issuerId),
      ...data,
    });

    await offering.save();

    // Sync from offering => issuer profile
    const issuer = await Issuer.findById(issuerId);
    if (issuer) {
      if (offering.hqLocation) issuer.hqLocation = offering.hqLocation;
      if (offering.sector) issuer.sector = offering.sector;
      if (offering.industry) issuer.industry = offering.industry;
      if (offering.industry) issuer.industries = offering.industry;
      if (offering.roundStage) issuer.roundStage = offering.roundStage;
      if (offering.investmentType) issuer.investmentType = offering.investmentType;
      if (offering.issuerName) issuer.companyName = offering.issuerName;
      if(offering.geo) issuer.regions = offering.geo;

      await issuer.save();
    }

    // Update the issuer's activeOffer status
    await updateIssuerActiveOfferStatus(issuerId);

    return res.status(201).json({
      message: "Offering created (published) and issuer profile updated",
      status: offering.status,
      offering,
    });
  } catch (err) {
    console.error("CREATE_OFFERING_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

export async function publishOffering(req, res) {
  try {
    const { offeringId } = req.params;

    if (!offeringId) {
      return res.status(400).json({ message: "offeringId is required" });
    }

    const offering = await Offering.findById(offeringId);
    if (!offering) {
      return res.status(404).json({ message: "Offering not found" });
    }

    const issuerId = offering.issuerId;
    if (!issuerId) {
      return res.status(400).json({ message: "Offering has no issuerId" });
    }

    // ensure only ONE active offering per issuer
    const existingActive = await Offering.findOne({
      issuerId,
      status: OFFERING_STATUS.active,
      _id: { $ne: offering._id },
    });

    if (existingActive) {
      return res.status(400).json({
        message:
          "Issuer already has an active offering. Complete or cancel it before activating another offering.",
      });
    }

    offering.status = OFFERING_STATUS.active;
    offering.updatedAt = new Date();

    await offering.save();

    // sync offering core fields to issuer profile
    const issuer = await Issuer.findById(issuerId);
    if (issuer) {
      if (offering.hqLocation) issuer.hqLocation = offering.hqLocation;
      if (offering.sector) issuer.sector = offering.sector;
      if (offering.industry) issuer.industry = offering.industry;
      if (offering.roundStage) issuer.roundStage = offering.roundStage;
      if (offering.investmentType) issuer.investmentType = offering.investmentType;
      if (offering.issuerName) issuer.issuerName = offering.issuerName;

      await issuer.save();
    }

    // Update the issuer's activeOffer status
    await updateIssuerActiveOfferStatus(issuerId);

    return res.json({
      message: "Offering published (set to ACTIVE) and issuer profile updated",
      offering,
    });
  } catch (err) {
    console.error("PUBLISH_OFFERING_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

export async function updateOfferingStatus(req, res) {
  try {
    const { offeringId } = req.params;
    const { status } = req.body;

    if (!offeringId) {
      return res.status(400).json({ message: "offeringId is required" });
    }

    if (!status) {
      return res.status(400).json({ message: "status is required" });
    }

    if (!isValidStatus(status)) {
      return res.status(400).json({ 
        message: `Invalid status. Valid values: ${Object.values(OFFERING_STATUS).join(', ')}` 
      });
    }

    const offering = await Offering.findById(offeringId);
    if (!offering) {
      return res.status(404).json({ message: "Offering not found" });
    }

    const issuerId = offering.issuerId;
    const previousStatus = offering.status;

    // again, enforce only one active
    if (status === OFFERING_STATUS.active && issuerId) {
      const existingActive = await Offering.findOne({
        issuerId,
        status: OFFERING_STATUS.active,
        _id: { $ne: offering._id },
      });

      if (existingActive) {
        return res.status(400).json({
          message:
            "Issuer already has an active offering. Complete or cancel it before activating another offering.",
        });
      }
    }

    offering.status = status;
    offering.updatedAt = new Date();

    await offering.save();
    // Note: Post-save hooks in Offering model will handle:
    // - closed → isActive = false
    // - cancelled → cascade-cancel all deals + isActive = false

    // Update the issuer's activeOffer status
    await updateIssuerActiveOfferStatus(issuerId);

    return res.json({
      message: `Offering status updated from '${previousStatus}' to '${status}'`,
      status: offering.status,
      offering,
    });
  } catch (err) {
    console.error("UPDATE_OFFERING_STATUS_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

export async function getOfferingsForIssuer(req, res) {
  try {
    const { issuerId } = req.query;

    if (!issuerId) {
      return res.status(400).json({ message: "issuerId is required" });
    }

    const offerings = await Offering.find({
      issuerId: new mongoose.Types.ObjectId(issuerId),
    }).lean();

    return res.json({
      message: "Offerings for issuer",
      offerings,
    });
  } catch (err) {
    console.error("GET_OFFERINGS_FOR_ISSUER_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

export async function getActiveOfferingForIssuer(req, res) {
  try {
    const { issuerId } = req.query;

    if (!issuerId) {
      return res.status(400).json({ message: "issuerId is required" });
    }

    const offering = await Offering.findOne({
      issuerId: new mongoose.Types.ObjectId(issuerId),
      status: OFFERING_STATUS.active,
    }).lean();

    if (!offering) {
      return res.status(404).json({ message: "No active offering found" });
    }

    return res.json({
      message: "Active offering for issuer",
      offering,
    });
  } catch (err) {
    console.error("GET_ACTIVE_OFFERING_FOR_ISSUER_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

export async function getOffering(req, res) {
  try {
    const { offeringId } = req.params;
    if (!offeringId) {
      return res.status(400).json({ message: "offeringId is required" });
    }

    const offering = await Offering.find({ _id: offeringId });
    return res.json({
        offering,

    });
  } catch (err) {
    console.error("EDIT_OFFERING_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

export async function editOffering(req, res) {
  try {
    const { offeringId } = req.params;
    const updateData = req.body;
    if (!offeringId) {
      return res.status(400).json({ message: "offeringId is required" });
    }

    const offering = await Offering.findOneAndUpdate(
            { _id: offeringId },
            { 
              ...updateData,
              updatedAt: new Date()
            }
          );

    await offering.save();

    // Sync from offering => issuer profile
    const issuer = await Issuer.findById(offering.issuerId);
    if (issuer) {
      if (offering.hqLocation) issuer.hqLocation = offering.hqLocation;
      if (offering.sector) issuer.sector = offering.sector;
      if (offering.industry) issuer.industry = offering.industry;
      if (offering.industry) issuer.industries = offering.industry;
      if (offering.roundStage) issuer.roundStage = offering.roundStage;
      if (offering.investmentType) issuer.investmentType = offering.investmentType;
      if (offering.issuerName) issuer.companyName = offering.issuerName;
      if(offering.geo) issuer.regions = offering.geo;

      await issuer.save();
    }

    const offeringData = offering.toObject ? offering.toObject() : offering;
    return res.json({
      message: "Offering updated successfully",
      offering: {
        ...offeringData,
        status: offering.status,
      },
    });
  } catch (err) {
    console.error("EDIT_OFFERING_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}
