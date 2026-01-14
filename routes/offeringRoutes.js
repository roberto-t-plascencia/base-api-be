// routes/offeringRoutes.js
import express from "express";
import {
  createOffering,
  publishOffering,
  updateOfferingStatus,
  getOfferingsForIssuer,
  getActiveOfferingForIssuer,
  getOffering,
  editOffering,
} from "../controllers/offeringController.js";
import protect from "../middleware/auth.js"; // ensures req.user.id is available


const router = express.Router();


// ✅ All offering routes require authentication
router.use(protect);


// CREATE offering (issuerId taken from req.user.id)
router.post("/", createOffering);


// PUBLISH offering (set to ACTIVE)
router.post("/:offeringId/publish", publishOffering);


// UPDATE status field (published | active | cancelled | completed)
router.patch("/:offeringId/status", updateOfferingStatus);


// GET all offerings for logged-in issuer
router.get("/", getOfferingsForIssuer);

// GET one offering by id
router.get("/:offeringId", getOffering);


// GET active offering for logged-in issuer
router.get("/active", getActiveOfferingForIssuer);


// EDIT offering (allows updating fields like valuation, grossMargin, etc.)
router.patch("/:offeringId", editOffering);


export default router;


