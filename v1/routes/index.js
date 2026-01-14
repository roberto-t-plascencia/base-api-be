// v1/routes/index.js
import express from "express";

// ✅ Import all sub-routers from the real /routes folder
import dealsRoutes from "../routes/deals.js";
import authRoutes from "../routes/authRoutes.js";
import portfolioRoutes from "../routes/PortfolioRoutes.js";
import allocatorRoutes from "../routes/allocatorRoutes.js";
import issuerRoutes from "../routes/issuerRoutes.js";
import kycRoutes from "../routes/kyc.js";                // if exists
import userRoutes from "../routes/user.js";              // if exists
import profileRoutes from "../routes/profileRoutes.js";  // you have this file
import matchingRoutes from "../routes/matchingRoutes.js";
import messagingRoutes from "../routes/messagingRoutes.js";
import sendbirdRoutes from "../routes/sendbirdRoutes.js";

const router = express.Router();

// ✅ simple welcome route for sanity check
router.get("/", (req, res) => {
  res.status(200).json({
    status: "success",
    message: "Welcome to API v1",
  });
});

// ✅ Mount our new DealFlow routes
// /api/v1/deals/...
router.use("/deals", dealsRoutes);

// ✅ Mount the rest of the app's routes
router.use("/auth", authRoutes);
router.use("/portfolio", portfolioRoutes);
router.use("/allocator", allocatorRoutes);
router.use("/issuer", issuerRoutes);
router.use("/profile", profileRoutes);
router.use("/match", matchingRoutes);
router.use("/messages", messagingRoutes);
router.use("/sendbird", sendbirdRoutes);

// Optional / only if you actually have these:
router.use("/kyc", kycRoutes);
router.use("/users", userRoutes);

export default router;
