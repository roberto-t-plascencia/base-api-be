// routes/portfolioRoutes.js. 
// Defines routes for portfolio operations.
import express from "express";
import * as portfolioController from "../controllers/portfolioController.js";

const router = express.Router();

// Get a single portfolio by ID
router.get("/:id", portfolioController.getPortfolio);

// Get all portfolios
router.get("/", portfolioController.listPortfolios);

// Create a new portfolio
router.post("/", portfolioController.createPortfolio);

// Update a portfolio by ID
router.put("/:id", portfolioController.updatePortfolio);

// Delete a portfolio by ID
router.delete("/:id", portfolioController.deletePortfolio);

export default router;