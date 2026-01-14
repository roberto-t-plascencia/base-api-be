// controllers/dealController.js
// UPDATED: Per new spec - asset_transfer_status is now a separate field

import Deal from "../models/Deal.js";
import mongoose from "mongoose";

// ==========================================
// STAGE ENUM - UPDATED (NO asset_transfer_status)
// These are the ONLY kanban column statuses
// ==========================================
const STAGE_ENUM = {
  screening: "screening",
  due_diligence: "due_diligence",
  investment_approval: "investment_approval",
  term_sheet: "term_sheet",
  funding_closing: "funding_closing",
  completed: "completed",
  // Blockchain-specific (not kanban columns, but valid status values)
  published: "published",
  funded: "funded",
  closed: "closed",
};

// Valid kanban columns (for drag-drop validation)
const KANBAN_STAGES = [
  "screening",
  "due_diligence", 
  "investment_approval",
  "term_sheet",
  "funding_closing",
  "completed",
];

// ========== CREATE DEAL (allocator adds offering to pipeline) ==========
export async function createDeal(req, res) {
  try {
    const allocatorId = req.user?.id;

    if (!allocatorId) {
      return res.status(401).json({
        message: "Allocator not authenticated",
      });
    }

    const {
      issuerId,
      offeringId,
      committedAmount,
      totalRaiseAmount,
      alphaIqScore,
      matchPercent,
      investmentType,
      roundStage,
      grossMargin,
      valuationPreMoney,
      minimumInvestment,
      sector,
      hqLocation,
    } = req.body;

    if (!issuerId || !offeringId) {
      return res.status(400).json({
        message: "issuerId and offeringId are required",
      });
    }

    const deal = new Deal({
      allocatorId: new mongoose.Types.ObjectId(allocatorId),
      issuerId: new mongoose.Types.ObjectId(issuerId),
      offeringId: new mongoose.Types.ObjectId(offeringId),

      status: STAGE_ENUM.screening, // always starts in Screening
      assetTransferStatus: null,    // NEW: starts as null

      committedAmount,
      totalRaiseAmount,
      alphaIqScore,
      matchPercent,
      investmentType,
      roundStage,
      grossMargin,
      valuationPreMoney,
      minimumInvestment,
      sector,
      hqLocation,

      updateDate: new Date(),
    });

    await deal.save();

    return res.status(201).json({
      message: "Deal created and added to pipeline",
      deal,
    });
  } catch (err) {
    console.error("CREATE_DEAL_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ========== UPDATE DEAL (drag/drop, completion details, digitization, archive) ==========
export async function updateDeal(req, res) {
  try {
    const { dealId } = req.params;
    const {
      status,          // optional - when allocator drags card to new stage
      isArchived,      // optional - allocator clicked the X/close icon
      // issuer post-completion details:
      dealDetails,
      settlementChoice,
      // ==========================================
      // CompleteDealModal fields (from issuer)
      // ==========================================
      assetForm,       // "Regular Certificate" or "Digitize Equity"
      instrument,      // "equity", "debt", etc
      amount,          // investment amount (string from form)
      units,           // number of units/shares (string from form)
      closingDate,     // closing date (string from form)
    } = req.body;

    const deal = await Deal.findById(dealId);
    if (!deal) return res.status(404).json({ message: "Deal not found" });

    // ==========================================
    // HANDLE CompleteDealModal SUBMISSION
    // This is triggered by ISSUER at funding_closing stage
    // ==========================================
    if (assetForm) {
      console.log(`[updateDeal] Processing completion with assetForm: ${assetForm}`);
      
      // Validate: deal must be at funding_closing to complete
      if (deal.status !== 'funding_closing') {
        console.warn(`[updateDeal] Deal ${dealId} is at ${deal.status}, not funding_closing`);
        // Allow anyway for flexibility, but log warning
      }
      
      // Build deal details from modal fields
      const completionDetails = {
        investmentInstrument: instrument || deal.dealDetails?.investmentInstrument,
        investmentAmount: amount ? Number(amount) : deal.dealDetails?.investmentAmount,
        numberOfUnits: units ? Number(units) : deal.dealDetails?.numberOfUnits,
        closingDate: closingDate ? new Date(closingDate) : new Date(),
      };
      
      deal.dealDetails = {
        ...deal.dealDetails?.toObject?.(),
        ...completionDetails,
      };
      
      if (assetForm === "Digitize Equity") {
        // ==========================================
        // BLOCKCHAIN FLOW: Tokenize the deal
        // ==========================================
        console.log(`[updateDeal] Initiating blockchain tokenization for deal ${dealId}`);
        
        // Set tokenization flags - triggers post-save hook in Deal.js
        // Hook will: mint tokens → distribute to allocator → set status to 'completed'
        deal.isTokenized = true;
        deal.dealTokenID = `DEAL_${dealId}`;
        deal.status = STAGE_ENUM.funding_closing; // Keep at funding_closing for hook to trigger
        deal.settlementChoice = "digitized_assets_transferred";
        deal.assetTransferStatus = "digitized";  // NEW: Set the new field
        deal.updateDate = new Date();
        
        await deal.save(); // Triggers post-save blockchain hook
        
        return res.json({
          message: "Deal digitization initiated. Tokens being minted and transferred.",
          deal: {
            _id: deal._id,
            status: deal.status,
            isTokenized: deal.isTokenized,
            dealTokenID: deal.dealTokenID,
            settlementChoice: deal.settlementChoice,
            assetTransferStatus: deal.assetTransferStatus,
          },
        });
        
      } else {
        // ==========================================
        // STANDARD FLOW: Regular certificate (off-platform)
        // ==========================================
        console.log(`[updateDeal] Processing standard completion for deal ${dealId}`);
        
        deal.status = STAGE_ENUM.completed;
        deal.settlementChoice = "regular_assets_transferred";
        deal.assetTransferStatus = "regular";  // NEW: Set the new field
        deal.updateDate = new Date();
        
        await deal.save();
        
        return res.json({
          message: "Deal completed with regular asset transfer.",
          deal: {
            _id: deal._id,
            status: deal.status,
            settlementChoice: deal.settlementChoice,
            assetTransferStatus: deal.assetTransferStatus,
          },
        });
      }
    }
    // ==========================================
    // END: CompleteDealModal handling
    // ==========================================

    // ==========================================
    // ALLOCATOR DRAG/DROP STATUS UPDATE
    // ==========================================
    if (status) {
      // Validate status is a valid enum value
      if (!Object.values(STAGE_ENUM).includes(status)) {
        return res.status(400).json({ 
          message: `Invalid status: ${status}. Valid values: ${Object.values(STAGE_ENUM).join(', ')}` 
        });
      }
      
      deal.status = status;
      deal.updateDate = new Date();
    }

    // ==========================================
    // LEGACY: Direct dealDetails/settlementChoice updates
    // (for backward compatibility)
    // ==========================================
    if (dealDetails) {
      deal.dealDetails = {
        ...deal.dealDetails?.toObject?.(),
        ...dealDetails,
      };
    }

    if (settlementChoice) {
      deal.settlementChoice = settlementChoice;
      // Sync to new field
      if (settlementChoice === 'digitized_assets_transferred') {
        deal.assetTransferStatus = 'digitized';
      } else if (settlementChoice === 'regular_assets_transferred') {
        deal.assetTransferStatus = 'regular';
      }
    }

    // ==========================================
    // ARCHIVE DEAL (allocator removes from board)
    // ==========================================
    if (typeof isArchived === "boolean") {
      deal.isArchived = isArchived;
    }

    await deal.save();

    return res.json({
      message: "Deal updated",
      deal,
    });
  } catch (err) {
    console.error("UPDATE_DEAL_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ========== GET DEAL BOARD (grouped by stage for logged-in user) ==========
// UPDATED: Only returns 6 kanban columns, asset_transfer_status is a field not a column
export async function getDealsBoard(req, res) {
  try {
    const role = req.query.role || req.user?.role;
    const rawUserId = req.query.userId || req.user?.id || req.user?._id?.toString();

    if (!role || !["allocator", "issuer"].includes(role)) {
      return res.status(400).json({ message: "role must be allocator or issuer" });
    }

    if (!rawUserId) {
      return res.status(400).json({ message: "userId is required (either from token or query)" });
    }

    const userId = new mongoose.Types.ObjectId(rawUserId);
    
    const matchFilter =
      role === "allocator"
        ? { allocatorId: userId, isArchived: { $ne: true } }
        : { issuerId: userId, isArchived: { $ne: true } };

    // Build query
    let query = Deal.find(matchFilter).sort({ updateDate: -1 });

    // Populate the *other* party
    if (role === "allocator") {
      query = query.populate("issuerId", "companyName");
    } else {
      query = query.populate("allocatorId", "companyName");
    }
    query.populate("offeringId");
    
    const deals = await query.lean();

    // ==========================================
    // GROUP INTO KANBAN COLUMNS (6 stages only)
    // ==========================================
    const board = {
      screening: [],
      due_diligence: [],
      investment_approval: [],
      term_sheet: [],
      funding_closing: [],
      completed: [],
    };

    for (const d of deals) {
      const dealStatus = d.status;
      
      // Map blockchain statuses to appropriate columns
      if (dealStatus === 'funded' || dealStatus === 'closed') {
        // These go to completed column
        board.completed.push(d);
      } else if (dealStatus === 'published') {
        // Published deals stay in funding_closing until completed
        board.funding_closing.push(d);
      } else if (board[dealStatus]) {
        board[dealStatus].push(d);
      } else {
        // Fallback: unknown status goes to screening
        console.warn(`[getDealsBoard] Unknown status "${dealStatus}" for deal ${d._id}, placing in screening`);
        board.screening.push(d);
      }
    }

    return res.json({
      message: "Deals board",
      board,
    });
  } catch (err) {
    console.error("GET_DEALS_BOARD_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ========== SEND REMINDER ==========
export async function sendReminder(req, res) {
  try {
    const { dealId } = req.params;

    const deal = await Deal.findById(dealId);
    if (!deal) return res.status(404).json({ message: "Deal not found" });

    const now = new Date();
    if (deal.remindersSent >= 3) {
      return res.status(400).json({ message: "Reminder limit reached (3 max)" });
    }
    if (deal.lastReminderAt) {
      const diffMs = now - deal.lastReminderAt;
      const diffDays = diffMs / (1000 * 60 * 60 * 24);
      if (diffDays < 3) {
        return res.status(400).json({
          message: "Must wait 3 days before sending another reminder",
        });
      }
    }

    deal.remindersSent += 1;
    deal.lastReminderAt = now;
    await deal.save();

    return res.json({ message: "Reminder sent" });
  } catch (err) {
    console.error("SEND_REMINDER_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ========== GET DEALS FOR OFFERING ==========
// Returns all deals associated with a specific offering
// Used by "Deals for this offering" view in activeOffers
export async function getDealsForOffering(req, res) {
  try {
    const { offeringId } = req.params;
    
    if (!offeringId) {
      return res.status(400).json({ message: "offeringId is required" });
    }

    const deals = await Deal.find({ 
      offeringId: new mongoose.Types.ObjectId(offeringId),
      isArchived: { $ne: true }
    })
      .populate('allocatorId', 'companyName firstName lastName email')
      .populate('issuerId', 'companyName')
      .sort({ updateDate: -1 })
      .lean();

    // Calculate totals
    const totalDeals = deals.length;
    const completedDeals = deals.filter(d => d.status === 'completed' || d.status === 'funded');
    const activeDeals = deals.filter(d => !['completed', 'funded', 'closed'].includes(d.status));
    
    const totalCompletedAmount = completedDeals.reduce((sum, d) => 
      sum + (d.committedAmount || d.currentCommitment || 0), 0);
    const totalActiveAmount = activeDeals.reduce((sum, d) => 
      sum + (d.committedAmount || d.currentCommitment || 0), 0);

    // Transform deals for frontend - use issuer.companyName for deal name
    const transformedDeals = deals.map(deal => ({
      _id: deal._id,
      id: deal._id,
      // Use issuer's company name as the deal name
      name: deal.issuerId?.companyName || deal.companyName || 'Unknown',
      companyName: deal.issuerId?.companyName || deal.companyName || 'Unknown',
      allocatorName: deal.allocatorId?.companyName || 
                     `${deal.allocatorId?.firstName || ''} ${deal.allocatorId?.lastName || ''}`.trim() ||
                     'Unknown Allocator',
      allocatorId: deal.allocatorId?._id || deal.allocatorId,
      status: deal.status,
      assetTransferStatus: deal.assetTransferStatus,
      committedAmount: deal.committedAmount || deal.currentCommitment || 0,
      isTokenized: deal.isTokenized,
      settlementChoice: deal.settlementChoice,
      currentStage: deal.status,
      updateDate: deal.updateDate,
      createdAt: deal.createdAt,
    }));

    return res.json({
      message: "Deals for offering",
      offeringId,
      deals: transformedDeals,
      summary: {
        totalDeals,
        completedDeals: completedDeals.length,
        activeDeals: activeDeals.length,
        totalCompletedAmount,
        totalActiveAmount,
        totalAmount: totalCompletedAmount + totalActiveAmount,
      }
    });
  } catch (err) {
    console.error("GET_DEALS_FOR_OFFERING_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ========== GET DEAL MINI ==========
export async function getDealMini(req, res) {
  try {
    const { dealId } = req.params;
    if (!dealId) {
      return res.status(400).json({ message: "dealId is required" });
    }

    const deal = await Deal.findById(dealId).lean();
    if (!deal) {
      return res.status(404).json({ message: "Deal not found" });
    }

    return res.json({
      message: "Deal mini payload",
      deal: {
        _id: deal._id,
        status: deal.status,
        assetTransferStatus: deal.assetTransferStatus, // NEW
        committedAmount: deal.committedAmount,
        totalRaiseAmount: deal.totalRaiseAmount,
        alphaIqScore: deal.alphaIqScore,
        matchPercent: deal.matchPercent,
        investmentType: deal.investmentType,
        roundStage: deal.roundStage,
        grossMargin: deal.grossMargin,
        valuationPreMoney: deal.valuationPreMoney,
        minimumInvestment: deal.minimumInvestment,
        sector: deal.sector,
        hqLocation: deal.hqLocation,
        settlementChoice: deal.settlementChoice,
        updateDate: deal.updateDate,
        isTokenized: deal.isTokenized,
        dealTokenID: deal.dealTokenID,
      },
    });
  } catch (err) {
    console.error("GET_DEAL_MINI_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ========== REMOVE DEAL (soft delete) ==========
export const removeDeal = async (req, res) => {
  try {
    const { dealId } = req.params;

    if (!dealId) {
      return res.status(400).json({ message: "Deal ID is required" });
    }

    const deal = await Deal.findById(dealId);
    if (!deal) {
      return res.status(404).json({ message: "Deal not found" });
    }
    
    deal.isArchived = true;
    deal.updateDate = new Date();
    await deal.save();
    
    return res.status(200).json({ 
      message: "Deal removed from dealflow",
      deal 
    });
  } catch (error) {
    console.error("Remove deal error:", error);
    return res.status(500).json({ 
      message: "Server error",
      error: error.message 
    });
  }
};
