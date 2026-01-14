import express from "express";
import protect from "../middleware/auth.js"; 
import {
  createDeal,
  updateDeal,
  getDealsBoard,
  sendReminder,
  getDealMini,
  removeDeal,
  getDealsForOffering,  // NEW: Get all deals for a specific offering
} from "../controllers/dealController.js";

const router = express.Router();

// Debug middleware to log all incoming requests to this router
router.use((req, res, next) => {
  if (req.method === 'DELETE') {
    console.log(`[DEAL ROUTES DEBUG] ${req.method} ${req.path} - Original URL: ${req.originalUrl}`);
  }
  next();
});

// This ensures req.user.id and req.user.role are set from the token
router.use(protect);

// Create a new deal (allocator adds offering to pipeline)
router.post("/", createDeal);

// Get board grouped by status for this user
router.get("/board", getDealsBoard);

// ==========================================
// NEW: Get all deals for a specific offering
// Used by "Deals for this offering" view in activeOffers
// Route: GET /api/deals/offering/:offeringId
// ==========================================
router.get("/offering/:offeringId", getDealsForOffering);

// Specific routes with paths should come before parameterized routes
// Mini endpoint
router.get("/:dealId/mini", getDealMini); 

// Issuer clicks "Remind Allocator"
router.post("/:dealId/remind", sendReminder);

// Remove deal from dealflow (soft delete)
// Route: DELETE /api/deals/:dealId/remove
router.delete("/:dealId/remove", removeDeal);

// Update a deal (drag/drop stage, archive, issuer completion data)
// Route: PUT /api/deals/:dealId
// This should come after more specific routes
router.put("/:dealId", updateDeal);

export default router;
