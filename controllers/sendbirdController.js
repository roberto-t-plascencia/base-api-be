import axios from "axios";
import User from "../models/User.js";

const SENDBIRD_BASE_URL = (appId) => `https://api-${appId}.sendbird.com/v3`;

// helper to get display name with proper fallback
const getDisplayName = (user) => {
  return (user.companyName || user.username || user.firstName || user.email.split('@')[0]).slice(0, 80);
};

// helper to update sendbird user profile
const updateSendbirdProfile = async (appId, sendbirdUserId, nickname, profileUrl) => {
  const url = `${SENDBIRD_BASE_URL(appId)}/users/${encodeURIComponent(sendbirdUserId)}`;
  await axios.put(url, {
    nickname,
    profile_url: profileUrl,
  }, {
    headers: {
      "Content-Type": "application/json; charset=utf8",
      "Api-Token": process.env.SENDBIRD_API_TOKEN,
    },
  });
};

// create a sendbird user for a given app user
export const createSendbirdUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "User not found" });

    if (user.sendbirdUserId) {
      return res.json({ 
        sendbirdUserId: user.sendbirdUserId,
        appId: process.env.SENDBIRD_APP_ID,
        accessToken: user.sendbirdAccessToken
      });
    }

    const sendbirdUserId = `sb_${user._id}`.slice(0, 80);
    const nickname = getDisplayName(user);
    
    const payload = {
      user_id: sendbirdUserId,
      nickname: nickname,
      profile_url: user.avatarUrl || "https://alpha-hub.ai/",
      issue_access_token: true,
    };

    const url = `${SENDBIRD_BASE_URL(process.env.SENDBIRD_APP_ID)}/users`;
    const resp = await axios.post(url, payload, {
      headers: {
        "Content-Type": "application/json; charset=utf8",
        "Api-Token": process.env.SENDBIRD_API_TOKEN,
      },
    });

    user.sendbirdUserId = resp.data.user_id;
    if (resp.data.access_token) user.sendbirdAccessToken = resp.data.access_token;
    await user.save();

    res.json({
      message: "Sendbird user created",
      sendbirdUserId: user.sendbirdUserId,
      appId: process.env.SENDBIRD_APP_ID,
      accessToken: user.sendbirdAccessToken,
    });
  } catch (err) {
    console.error("Sendbird create error", err.response?.data || err.message);
    res.status(500).json({ error: "Failed to create Sendbird user" });
  }
};

// issue a session token for an existing sendbird user
export const issueSessionToken = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user || !user.sendbirdUserId)
      return res.status(400).json({ error: "Sendbird user not created" });

    const url = `${SENDBIRD_BASE_URL(process.env.SENDBIRD_APP_ID)}/users/${encodeURIComponent(
      user.sendbirdUserId
    )}/token`;

    const resp = await axios.post(url, {}, {
      headers: {
        "Content-Type": "application/json; charset=utf8",
        "Api-Token": process.env.SENDBIRD_API_TOKEN,
      },
    });

    res.json({
      token: resp.data.token,
      expires_at: resp.data.expires_at,
      sendbirdUserId: user.sendbirdUserId,
      appId: process.env.SENDBIRD_APP_ID,
    });
  } catch (err) {
    console.error("Sendbird token error", err.response?.data || err.message);
    res.status(500).json({ error: "Failed to issue session token" });
  }
};

// ensure a user has a sendbird id (create if not, update profile if exists)
export const ensureSendbirdUser = async (req, res) => {
  try {
    const { id } = req.params;
    const appId = process.env.SENDBIRD_APP_ID || "AB62D611-6DE8-42B9-AE51-BE6B1B3DBDD4";

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const nickname = getDisplayName(user);
    const profileUrl = user.avatarUrl || "https://alpha-hub.ai/default-avatar.png";

    // if user already exists in sendbird, update their profile
    if (user.sendbirdUserId) {
      try {
        // update the sendbird user's profile with current info
        await updateSendbirdProfile(appId, user.sendbirdUserId, nickname, profileUrl);
        console.log(`updated sendbird profile for user ${id}: nickname="${nickname}"`);
      } catch (updateError) {
        console.error("failed to update sendbird profile:", updateError.response?.data || updateError.message);
        // continue anyway, user can still connect
      }

      return res.json({
        sendbirdUserId: user.sendbirdUserId,
        appId,
        accessToken: user.sendbirdAccessToken,
        message: "Existing Sendbird user found",
      });
    }

    // create new sendbird user
    const sendbirdUserId = `sb_${user._id}`.slice(0, 80);
    
    const payload = {
      user_id: sendbirdUserId,
      nickname,
      profile_url: profileUrl,
      issue_access_token: true,
    };

    const url = `${SENDBIRD_BASE_URL(appId)}/users`;
    const resp = await axios.post(url, payload, {
      headers: {
        "Content-Type": "application/json; charset=utf8",
        "Api-Token": process.env.SENDBIRD_API_TOKEN,
      },
    });

    user.sendbirdUserId = resp.data.user_id;
    if (resp.data.access_token) user.sendbirdAccessToken = resp.data.access_token;
    await user.save();

    res.json({
      message: "New Sendbird user created",
      sendbirdUserId: user.sendbirdUserId,
      appId,
      accessToken: user.sendbirdAccessToken,
    });
  } catch (err) {
    console.error("Sendbird ensure error", err.response?.data || err.message);
    res.status(500).json({ error: "Failed to ensure Sendbird user" });
  }
};
