import multer from "multer";
import fs from "fs";
import User from "../models/User.js";
import { uploadToAzure } from "../services/azureUpload.js";

const upload = multer({ dest: "uploads/" });

export const uploadMiddleware = upload.single("picture");

export const addUser = async (req, res) => {
  try {
    const { name, email, password, firstName, lastName, companyName } = req.body;

    const newUser = new User({ 
      name, 
      email, 
      password, 
      firstName, 
      lastName, 
      companyName 
    });
    
    await newUser.save();

    res.status(201).json({ 
      message: 'User created successfully', 
      user: newUser 
    });
  } catch (error) {
    res.status(500).json({ 
      error: error.message 
    });
  }
};

export const updateUser = async (req, res) => {
  try {
    console.log("Incoming request:", req.body, req.file);

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized: user not found" });
    }

    let updateData = {};
    if (req.body.data) {
      try {
        updateData = JSON.parse(req.body.data);
      } catch (err) {
        return res.status(400).json({ message: "Invalid JSON in data field" });
      }
    }

    // ✅ Upload picture to Azure if provided
    if (req.file) {
      const azureUrl = await uploadToAzure(req.file);
      updateData.profilePicture = azureUrl;
    }
    const updatedProfile = await User.findByIdAndUpdate(
      userId,
      { $set: { ...updateData, updatedAt: new Date() } }, 
      { new: true, runValidators: true }
    );

    if (!updatedProfile) {
      return res.status(404).json({ message: "Profile not found" });
    }

    res.status(200).json({
      message: "Profile updated successfully",
      profile: updatedProfile,
    });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
    });
  }
};


export default { addUser ,uploadMiddleware, updateUser };