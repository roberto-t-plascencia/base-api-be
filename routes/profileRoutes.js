// routes/profileRoutes.js
import express from "express";
import { protect } from "../middleware/auth.js";
import {
  getCurrentUser,
  getProfile,
  getProfileById,
  editProfile,
  getMockProfile
} from "../controllers/profileController.js";

const router = express.Router();

router.get("/getuser", protect, getCurrentUser);

router.get("/getprofile", protect, getProfile);

router.get("/getprofile/:id", protect, getProfileById);

router.put("/editprofile", protect, editProfile);

router.get("/mock", getMockProfile);

router.get("/profile",protect, getProfile);
router.get("/profile/:id",protect, getProfile);
router.post("/profile", getMockProfile);

export default router;