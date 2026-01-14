import jwt from "jsonwebtoken";

export const verify = (req, res, next) => {
  try {
    const token =
      req.cookies?.token ||
      req.header("Authorization")?.replace("Bearer ", "");

    if (!token) {
      return res.status(401).json({ message: "Access denied. No token provided." });
    }

    const secret =
      (process.env.JWT_SECRET ||
        process.env.SECRET_ACCESS_TOKEN ||
        "").trim();

    if (!secret) {
      return res.status(500).json({ message: "JWT secret not configured" });
    }

    const decoded = jwt.verify(token, secret);
    req.user = decoded; // attach user info to request
    next();
  } catch (err) {
    console.error("VERIFY_MIDDLEWARE_ERROR:", err.message);
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};







