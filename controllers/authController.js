import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { validationResult } from "express-validator";
import User from "../models/User.js";
import UserProfile from "../models/UserProfile.js";
import { EmailClient } from "@azure/communication-email";

const JWT_SECRET = process.env.SECRET_ACCESS_TOKEN;
const COOKIE_NAME = "token";
const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

// Email client (ACS)
const emailClient = process.env.ACS_CONNECTION_STRING
  ? new EmailClient(process.env.ACS_CONNECTION_STRING)
  : null;
const EMAIL_FROM = process.env.EMAIL_SENDER || "";

function bailIfInvalid(req, res) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    res.status(400).json({ errors: result.array() });
    return true;
  }
  return false;
}

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

// --- helpers for code ---
function gen6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}
function minutesFromNow(m) {
  return new Date(Date.now() + m * 60 * 1000);
}
const CODE_TTL = Number(process.env.CODE_TTL_MINUTES || 15);

/** POST /api/auth/register */
export async function register(req, res) {
  try {
    if (bailIfInvalid(req, res)) return;

    const {
      firstName,
      lastName,
      companyName,
      email,
      password,
      confirmPassword,
      role,
      phone,
    } = req.body;

    const exists = await User.findOne({ email });
    if (exists)
      return res.status(409).json({ message: "Email already in use" });

    const hash = await bcrypt.hash(password, 12);

    const user = await User.create({
      firstName,
      lastName,
      companyName,
      email,
      password: hash,
      role,
      phone,
      registrationCompleted: false,
    });

    // issue auth cookie
    const token = signToken({
      id: user._id,
      email: user.email,
      role: user.role,
    });
    res.cookie(COOKIE_NAME, token, COOKIE_OPTS);

    return res.status(201).json({
      message: "Registered",
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        companyName: user.companyName,
        email: user.email,
        role: user.role,
        phone: user.phone,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    console.error("REGISTER_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}

/** POST /api/auth/login */
export async function login(req, res) {
  try {
    if (bailIfInvalid(req, res)) return;

    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ message: "Invalid credentials" });

    let userType = user.userType || null;

    if (!userType) {
      const userProfile = await UserProfile.findOne({ userId: user._id });
      userType = userProfile?.role || null;
    }

    const token = signToken({
      id: user._id,
      email: user.email,
      role: user.role,
    });
    res.cookie(COOKIE_NAME, token, COOKIE_OPTS);

    return res.json({
      message: "Logged in",
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        phone: user.phone,
        userType: userProfile?.role,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    console.error("LOGIN_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}

/** POST /api/auth/logout */
export async function logout(_req, res) {
  try {
    res.clearCookie(COOKIE_NAME, { ...COOKIE_OPTS, maxAge: 0 });
    return res.json({ message: "Logged out" });
  } catch (err) {
    console.error("LOGOUT_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}

/** GET /api/auth/registration/status?email=... */
export async function getRegistrationStatus(req, res) {
  try {
    const email = String(req.query.email || "")
      .trim()
      .toLowerCase();
    if (!email)
      return res.status(400).json({ message: "email query is required" });

    const exists = await User.findOne({ email }).select("_id").lean();
    return res.json({ exists: !!exists });
  } catch (err) {
    console.error("REG_STATUS_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}

/** POST /api/auth/send-code */
export async function sendCode(req, res) {
  try {
    const { email, purpose = "verify" } = req.body || {};
    if (!email) return res.status(400).json({ message: "email is required" });
    if (!["verify", "reset"].includes(purpose))
      return res
        .status(400)
        .json({ message: "purpose must be 'verify' or 'reset'" });

    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: "User not found" });

    const code = gen6();
    user.resetCode = code;
    user.resetCodePurpose = purpose;
    user.resetCodeExpires = minutesFromNow(CODE_TTL);
    await user.save();

    if (!emailClient)
      return res.status(500).json({ message: "Email client not configured" });
    if (!EMAIL_FROM)
      return res.status(500).json({ message: "EMAIL_SENDER not set" });

    const message = {
      senderAddress: EMAIL_FROM,
      recipients: { to: [{ address: email }] },
      content: {
        subject:
          purpose === "verify"
            ? "Your verification code"
            : "Your password reset code",
        html: `<p>Your ${purpose} code is <strong>${code}</strong>. It expires in ${CODE_TTL} minutes.</p>`,
        plainText: `Your ${purpose} code is ${code}. It expires in ${CODE_TTL} minutes.`,
      },
    };

    const poller = await emailClient.beginSend(message);
    await poller.pollUntilDone();

    return res.json({ message: "Code sent" });
  } catch (err) {
    console.error("SEND_CODE_ERROR:", err);
    return res.status(500).json({ message: "Unable to send code" });
  }
}

/** POST /api/auth/verify-code */
export async function verifyCode(req, res) {
  try {
    const { email, code, purpose = "verify" } = req.body || {};
    if (!email || !code)
      return res.status(400).json({ message: "email and code are required" });

    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: "User not found" });

    const expired =
      !user.resetCodeExpires || user.resetCodeExpires < new Date();
    if (
      expired ||
      user.resetCode !== String(code) ||
      user.resetCodePurpose !== purpose
    ) {
      return res.status(400).json({ message: "Invalid or expired code" });
    }

    user.resetCode = undefined;
    user.resetCodePurpose = undefined;
    user.resetCodeExpires = undefined;
    if (purpose === "verify") user.registrationCompleted = true;
    await user.save();

    return res.json({ message: "Code verified" });
  } catch (err) {
    console.error("VERIFY_CODE_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}

/** POST /api/auth/reset-password (stub kept) */
export async function resetPassword(_req, res) {
  return res.json({ message: "Password reset (stub)" });
}
