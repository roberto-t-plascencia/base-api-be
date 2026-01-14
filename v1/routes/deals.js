// v1/routes/deals.js
import express from "express";
import {
  createDeal,
  updateDeal,
  getDealsBoard,
  sendReminder,
} from "../../controllers/dealController.js";

const router = express.Router();

// Create a new deal (allocator adds offering to pipeline)
router.post("/", createDeal);

// Update a deal (drag/drop stage, archive, issuer completion data)
router.put("/:dealId", updateDeal);

// Get board grouped by status for this user
router.get("/board", getDealsBoard);

// Issuer clicks "Remind Allocator"
router.post("/:dealId/remind", sendReminder);

export default router;
