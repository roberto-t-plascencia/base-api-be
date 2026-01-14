// v1/controllers/auth.js
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../../models/User.js";
import { EmailClient } from "@azure/communication-email";

// ---- helpers ----
function getJwtSecret() {
  return (process.env.JWT_SECRET || process.env.SECRET_ACCESS_TOKEN || "").trim();
}

const COOKIE_NAME = "token";
const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

function genCode() {
  return String(Math.floor(100000 + Math.random() * 900000)); // 6-digit
}

function minutesFromNow(m) {
  return new Date(Date.now() + m * 60 * 1000);
}

// (still here for future/link flow, but not used automatically anymore)
function getBaseUrl(req) {
  const env = (process.env.PUBLIC_BASE_URL || "").trim();
  if (env) return env.replace(/\/+$/, "");
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host  = req.headers["x-forwarded-host"]  || req.get("host");
  return `${proto}://${host}`;
}

function getVerifyTtlMinutes() {
  const mins = Number(
    process.env.EMAIL_VERIFY_TTL_MINUTES || process.env.CODE_TTL_MINUTES || 30
  );
  return Number.isFinite(mins) && mins > 0 ? mins : 30;
}

async function issueVerifyLinkAndEmail(user, req) {
  const secret = getJwtSecret();
  if (!secret) throw new Error("JWT secret not configured");

  const ttlMinutes = getVerifyTtlMinutes();
  const token = jwt.sign(
    { sub: user._id.toString(), email: user.email, purpose: "verify" },
    secret,
    { expiresIn: `${ttlMinutes}m` }
  );

  user.emailVerifyToken = token;
  user.emailVerifyTokenExpires = minutesFromNow(ttlMinutes);
  await user.save();

  const baseUrl = getBaseUrl(req);
  const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${encodeURIComponent(
    token
  )}`;

  const ACS  = (process.env.ACS_CONNECTION_STRING || "").trim();
  const FROM = (process.env.EMAIL_SENDER || "").trim();

  if (!ACS || !FROM) {
    console.log(
      `📧 DEV ONLY (link): Verification link for ${user.email} → ${verifyUrl} (expires in ${ttlMinutes}m)`
    );
    return { emailed: false, verifyUrl };
  }

  const client = new EmailClient(ACS);
  const message = {
    senderAddress: FROM,
    recipients: { to: [{ address: user.email }] },
    content: {
      subject: "Verify your Alpha-Hub email",
      html: `<p>Hi ${user.email},</p>
             <p>Click the link below to verify your email address:</p>
             <p><a href="${verifyUrl}" target="_blank" rel="noopener">${verifyUrl}</a></p>
             <p>This link expires in ${ttlMinutes} minutes.</p>
             <p>Thanks,<br/>Alpha-Hub</p>`,
      plainText: `Verify your email:\n${verifyUrl}\n\nThis link expires in ${ttlMinutes} minutes.`,
    },
  };

  const poller = await client.beginSend(message);
  await poller.pollUntilDone();
  return { emailed: true, verifyUrl };
}

// ================= REGISTER =================
// STEP 1 (First, Last, Company, Email, Password)
// - create user
// - generate 6-digit code
// - email code (or log if local)

export async function register(req, res) {
  try {
    let {
      firstName,
      lastName,
      companyName,
      email,
      password,
      confirmPassword,
    } = req.body;

    // required fields for step 1
    if (
      !firstName ||
      !lastName ||
      !companyName ||
      !email ||
      !password ||
      !confirmPassword
    ) {
      return res.status(400).json({
        message:
          "firstName, lastName, companyName, email, password, and confirmPassword are required",
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match" });
    }

    const code = genCode();
    email = String(email).trim().toLowerCase();

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: "User already exists" });
    }

    // hash pw
    const hashed = await bcrypt.hash(password, 10);

    // create user with registrationCompleted=false
    const user = new User({
      firstName: String(firstName).trim(),
      lastName: String(lastName).trim(),
      companyName: String(companyName).trim(),
      email,
      password: hashed,

      // userType / investmentType will be added in later step via update endpoint
      registrationCompleted: false,
    });

    // generate 6-digit verification code to confirm email ownership
    const CODE_TTL = Number(process.env.CODE_TTL_MINUTES || 15);
    const resetcode = genCode();

    user.resetCode = code;
    user.resetCodePurpose = "verify";
    user.resetCodeExpires = minutesFromNow(CODE_TTL);

    await user.save();

    // send email with that code
    const ACS  = (process.env.ACS_CONNECTION_STRING || "").trim();
    const FROM = (process.env.EMAIL_SENDER || "").trim();

    if (!ACS || !FROM) {
      // local/dev fallback: just log the code
      console.log(
        `📧 DEV ONLY (code): verification code for ${user.email} = ${code} (expires in ${CODE_TTL}m)`
      );
    } else {
      const client = new EmailClient(ACS);
      const message = {
        senderAddress: FROM,
        recipients: { to: [{ address: user.email }] },
        content: {
          subject: "Your Alpha-Hub verification code",
          html: `<p>Hi ${user.email},</p>
                 <p>Your single-use verification code is <strong>${code}</strong>.</p>
                 <p>This code expires in ${CODE_TTL} minutes.</p>
                 <p>Only enter this code in the Alpha-Hub site/app. We'll never ask for it anywhere else.</p>
                 <p>Thanks,<br/>Alpha-Hub</p>`,
          plainText: `Your verification code is ${code}. It expires in ${CODE_TTL} minutes.`,
        },
      };

      const poller = await client.beginSend(message);
      await poller.pollUntilDone();
    }

    return res.status(201).json({
      message:
        "User registered successfully. Verification code sent to email.",
      codeSent: true,
    });
  } catch (err) {
    console.error("REGISTER_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ================= LOGIN =================

export async function login(req, res) {
  try {
    let { email, password } = req.body;
    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "email and password required" });
    }

    email = String(email).trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: "Invalid credentials" });

    const secret = getJwtSecret();
    if (!secret)
      return res.status(500).json({ error: "JWT secret not configured" });
     
    const token = jwt.sign({ id: user._id }, secret, { expiresIn: "7d" });
    const ok = await bcrypt.compare(String(password), user.password);
    
    if (!ok) return res.status(400).json({ message: "Invalid credentials" });

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id.toString(),
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        email: user.email,
        userType: user.userType || "test",
        createdAt: user.createdAt,
      }
    });
  } catch (err) {
    console.error("LOGIN_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ================= LOGOUT =================
export async function logout(_req, res) {
  res.clearCookie(COOKIE_NAME, { ...COOKIE_OPTS, maxAge: 0 });
  return res.json({ message: "Logged out successfully" });
}

// ================= REGISTRATION STATUS =================
export async function getRegistrationStatus(req, res) {
  try {
    const { email } = req.query;
    if (!email)
      return res.status(400).json({ message: "email is required" });

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
    }).lean();

    const needsRegistration = !user || user.registrationCompleted !== true;
    // NOTE: this steps array is still placeholder
    const steps = needsRegistration
      ? ["verifyEmailCode", "userType", "investmentType", "review"]
      : [];

    return res.json({ needsRegistration, steps });
  } catch (err) {
    console.error("REG_STATUS_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ================= SEND CODE (manual resend or password reset) =================
export async function sendCode(req, res) {
  try {
    const { email, purpose = "verify" } = req.body || {};
    if (!email)
      return res.status(400).json({ message: "email is required" });
    if (!["verify", "reset"].includes(purpose)) {
      return res
        .status(400)
        .json({ message: "purpose must be 'verify' or 'reset'" });
    }

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    const ACS = (process.env.ACS_CONNECTION_STRING || "").trim();
    const FROM = (process.env.EMAIL_SENDER || "").trim();
    const CODE_TTL = Number(process.env.CODE_TTL_MINUTES || 15);

    const code = genCode();
    user.resetCode = code;
    user.resetCodePurpose = purpose;
    user.resetCodeExpires = minutesFromNow(CODE_TTL);
    await user.save();

    if (!ACS || !FROM) {
      console.log(
        `📧 DEV ONLY (code/${purpose}): ${user.email} -> ${code} (expires in ${CODE_TTL}m)`
      );
      return res.json({ message: "code generated (dev log only)" });
    }

    const client = new EmailClient(ACS);
    const message = {
      senderAddress: FROM,
      recipients: { to: [{ address: user.email }] },
      content: {
        subject:
          purpose === "verify"
            ? "Your Alpha-Hub verification code"
            : "Your Alpha-Hub password reset code",
        html: `<p>Hi ${user.email},</p>
               <p>Your single-use ${purpose} code is <strong>${code}</strong>. It expires in ${CODE_TTL} minutes.</p>
               <p>Only enter this code on an official Alpha-Hub site/app.</p>
               <p>Thanks,<br/>Alpha-Hub</p>`,
        plainText: `Your ${purpose} code is ${code}. It expires in ${CODE_TTL} minutes.`,
      },
    };
    const poller = await client.beginSend(message);
    await poller.pollUntilDone();

    return res.json({ message: "code sent" });
  } catch (err) {
    console.error("SEND_CODE_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}


export async function verifyCode(req, res) {
  try {
    const { email, code, purpose = "verify" } = req.body || {};
    if (!email || !code)
      return res
        .status(400)
        .json({ message: "email and code are required" });

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    const expired =
      !user.resetCodeExpires || user.resetCodeExpires < new Date();
    const mismatch =
      user.resetCode !== String(code) ||
      user.resetCodePurpose !== purpose;

    if (expired || mismatch) {
      return res.status(400).json({ message: "Invalid or expired code" });
    }

    // clear code
    user.resetCode = undefined;
    user.resetCodePurpose = undefined;
    user.resetCodeExpires = undefined;

    // mark verified
    if (purpose === "verify") {
      user.registrationCompleted = true;
    }

    await user.save();

    return res.json({ message: "code verified" });
  } catch (err) {
    console.error("VERIFY_CODE_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ================= RESET PASSWORD (with code) =================
export async function resetPassword(req, res) {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({
        message: "email, code, and newPassword are required",
      });
    }

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    const now = new Date();
    const valid =
      user.resetCode === code.toString() &&
      user.resetCodeExpires &&
      user.resetCodeExpires > now;

    if (!valid) {
      return res.status(400).json({ message: "Invalid or expired code" });
    }

    user.password = await bcrypt.hash(String(newPassword), 10);
    user.resetCode = undefined;
    user.resetCodePurpose = undefined;
    user.resetCodeExpires = undefined;
    await user.save();

    return res.json({ message: "password updated" });
  } catch (err) {
    console.error("RESET_PW_ERROR:", err);
    return res.status(500).json({ error: err.message });
  }
}

// ================= CHANGE PASSWORD (logged-in user) =================
export async function changePassword(req, res) {
  try {
    const { currentPassword, newPassword, confirmNewPassword } = req.body;
    if (!currentPassword || !newPassword || !confirmNewPassword) {
      return res.status(400).json({
        message:
          "currentPassword, newPassword, and confirmNewPassword are required",
      });
    }
    if (newPassword !== confirmNewPassword) {
      return res
        .status(400)
        .json({ message: "New passwords do not match" });
    }

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const user = await User.findById(userId);
    if (!user)
      return res.status(404).json({ message: "User not found" });

    const ok = await bcrypt.compare(String(currentPassword), user.password);
    if (!ok) {
      return res
        .status(400)
        .json({ message: "Current password is incorrect" });
    }

    user.password = await bcrypt.hash(String(newPassword), 12);
    await user.save();

    return res.json({ message: "Password changed successfully" });
  } catch (err) {
    console.error("CHANGE_PASSWORD_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}


export async function verifyEmail(req, res) {
  try {
    const { token } = req.query;
    if (!token)
      return res.status(400).json({ message: "Token is required" });

    const secret = getJwtSecret();
    if (!secret)
      return res
        .status(500)
        .json({ message: "JWT secret not configured" });

    let payload;
    try {
      payload = jwt.verify(String(token), secret);
    } catch (_e) {
      return res
        .status(400)
        .json({ message: "Invalid or expired token" });
    }

    if (payload?.purpose !== "verify" || !payload?.sub) {
      return res
        .status(400)
        .json({ message: "Invalid token payload" });
    }

    const user = await User.findById(payload.sub);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.email !== payload.email) {
      return res
        .status(400)
        .json({ message: "Token/email mismatch" });
    }

    
    if (
      user.emailVerifyToken !== String(token) ||
      !user.emailVerifyTokenExpires ||
      user.emailVerifyTokenExpires < new Date()
    ) {
      return res
        .status(400)
        .json({ message: "Token no longer valid" });
    }

    user.emailVerifyToken = undefined;
    user.emailVerifyTokenExpires = undefined;
    user.registrationCompleted = true;
    await user.save();

    return res.json({ message: "Email verified successfully" });
  } catch (err) {
    console.error("VERIFY_EMAIL_ERROR:", err);
    return res.status(500).json({
      message: "Server error",
      error: err.message,
    });
  }
}

// ================= RESEND VERIFY LINK (not main path now) =================
export async function resendVerifyEmail(req, res) {
  try {
    const { email } = req.body || {};
    if (!email)
      return res.status(400).json({ message: "email is required" });

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.registrationCompleted) {
      return res
        .status(400)
        .json({ message: "Email already verified" });
    }

    await issueVerifyLinkAndEmail(user, req);
    return res.json({ message: "Verification email sent" });
  } catch (err) {
    console.error("RESEND_VERIFY_EMAIL_ERROR:", err);
    return res.status(500).json({
      message: "Server error",
      error: err.message,
    });
  }
}
// ================= UPDATE USER DETAILS (after verification) =================
export async function updateUserDetails(req, res) {
  try {
    const { email, userType, investmentType } = req.body;

    if (!email || !userType || !investmentType) {
      return res.status(400).json({
        message: "email, userType, and investmentType are required"
      });
    }

    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.registrationCompleted) {
      return res.status(400).json({ message: "Please verify your email first" });
    }

    user.userType = userType;
    user.investmentType = investmentType;
    await user.save();

    return res.json({ message: "User details updated successfully"});
  } catch (err) {
    console.error("UPDATE_USER_DETAILS_ERROR:", err);
    return res.status(500).json({ message: "Server error" });
  }
}
