import User from '../models/User.js';
import Issuer from '../models/Issuer.js';
import Offering from '../models/Offering.js';
import Allocator from '../models/Allocator.js';

export const getCurrentUser = async (req, res) => {
  try {
    const user = req.user;
    
    // determine which profile to fetch based on userType
    let roleProfile = null;
    if (user.userType === 'issuer') {
      roleProfile = await Issuer.findOne({ userId: user.id });
    } else if (user.userType === 'allocator') {
      roleProfile = await Allocator.findOne({ userId: user.id });
    }

    const response = {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        userType: user.userType,
        companyName: user.companyName || roleProfile?.companyName,
        registrationCompleted: user.registrationCompleted,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      },
      profile: roleProfile,
      profileCompleted: !!roleProfile,
      currentStep: roleProfile?.registrationStep || 1
    };

    res.status(200).json(response);
  } catch (error) {
    console.error("Get current user error:", error);
    res.status(500).json({ 
      message: "Internal server error",
      error: error.message 
    });
  }
};

export const getProfile = async (req, res) => {
  try {
    const id = req.params.id || req.user.id;
    let user = await User.findById(id).select('-password');

    if (!user) {
      const allocator = await Allocator.findById(id).populate('userId', '-password');
      if (allocator?.userId) {
        user = allocator.userId;
      } else {
        const issuer = await Issuer.findById(id).populate('userId', '-password');
        if (issuer?.userId) {
          user = issuer.userId;
        }
      }
    }

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    let roleProfile = null;
    let activeoffering = null;
    if (user.userType === 'issuer') {
      roleProfile = await Issuer.findOne({ userId: user._id }).populate({path:"userId",select: "-password"});

      activeoffering = await Offering.find({
        issuerId: user._id,
        status: "active",
      });
      if(!roleProfile){
      roleProfile = new Issuer();
      roleProfile.issuerId = user._id;
      roleProfile.userId = user;
      roleProfile.companyName = user.companyName;
      }
    } else if (user.userType === 'allocator') {
      roleProfile = await Allocator.findOne({ userId: user._id }).populate({path:"userId",select: "-password"}); // populates the User info    
      if(!roleProfile){
      roleProfile = new Allocator();
      roleProfile.allocatorId = user._id;
      roleProfile.userId = user;
      roleProfile.companyName = user.companyName;
    }
    }
    roleProfile.companyName = user.companyName;
    res.status(200).json({
      hasProfile: true,
      user: user,
      profile: roleProfile,
      offering: activeoffering,
    });
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({ 
      message: "Internal server error",
      error: error.message 
    });
  }
};

export const getProfileById = async (req, res) => {
  try {
    const profileId = req.params.id;
    
    // try to find in Issuer first, then Allocator
    let profile = await Issuer.findById(profileId).populate('userId', '-password');
    if (!profile) {
      profile = await Allocator.findById(profileId).populate('userId', '-password');
    }
    
    if (!profile) {
      return res.status(404).json({ 
        message: "Profile not found" 
      });
    }

    if (profile.userId?.companyName) {
      profile.companyName = profile.userId.companyName;
    }
    
    res.status(200).json({
      profile: profile
    });
  } catch (error) {
    console.error("Get profile by ID error:", error);
    res.status(500).json({ 
      message: "Internal server error",
      error: error.message 
    });
  }
};

export const editProfile = async (req, res) => {
  try {
    const userId = req.user._id;
    //const updateData = req.body;
    const { _id, ...safeUpdate } = req.body;
    const user = await User.findById(userId);
    console.log(user);
    let updatedProfile = null;
    
    if (user.userType === 'issuer') {
      console.log('here')
      updatedProfile = await Issuer.findOneAndUpdate(
        { userId },
        { 
          ...safeUpdate,
          updatedAt: new Date()
        },
        { 
          new: true, 
          runValidators: true
        }
      );
      await updatedProfile.save();
    } else if (user.userType === 'allocator') {
      console.log(userId);
      updatedProfile = await Allocator.findOneAndUpdate(
        { userId },
        { 
          ...safeUpdate,
          updatedAt: new Date()
        },
        { 
          new: true, 
          runValidators: true
        }
      );
      await updatedProfile.save();
    }
    user.companyName = updatedProfile.companyName;
    await user.save();
    if (!updatedProfile) {
      return res.status(404).json({ 
        message: "Profile not found. Please complete onboarding first." 
      });
    }

    res.status(200).json({
      message: "Profile updated successfully",
      profile: updatedProfile
    });
  } catch (error) {
    console.error("Edit profile error:", error);
    res.status(500).json({ 
      message: "Internal server error",
      error: error.message 
    });
  }
};

// ================= MOCK PROFILE =================
export const getMockProfile = async (req, res) => {
  const mockProfile = {
    companyName: "Gridnet Fusion",
    location: "San Francisco, CA",
    industry: "Artificial Intelligence",
    status: "Open",
    regulation: "Reg D",
    kycStatus: "Verified",
    lastViewed: "3 days ago",
    dealType: "Equity",
    roundSize: "$4M",
    roundName: "Series A",
    minInvestment: "$25,000",
    maxInvestment: "$45M",
    valuation: "$2.8M",
    ebitdaMargin: "-15.3%",
    companyDescription: "TechFusion AI is revolutionizing how enterprises automate their workflows using advanced AI.",
    exitStrategy: "Acquisition by major tech company within 5–7 years or IPO if revenue exceeds $50M ARR.",
    dealDetails: {
      fundraisingProgress: 65,
      raised: "$2.6M",
      target: "$4.0M",
      maxInvestment: "$75,000",
      securityType: "Preferred Shares",
      minInvestment: "$25,000",
      lockUpPeriod: "18 months",
    }
  };

  return res.status(200).json(mockProfile);
};

export default { 
  getCurrentUser, 
  getProfile, 
  getProfileById, 
  editProfile,
  getMockProfile 
};