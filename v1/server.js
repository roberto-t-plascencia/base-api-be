import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";

// Load .env
dotenv.config();

// Create app
const app = express();

// Middleware
app.use(express.json());
app.use(cookieParser());

// ✅ REPLACED the simple cors() with your custom logic here
const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .filter(Boolean);

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      
      const normalized = origin.trim().replace(/\/$/, "").toLowerCase();
      
      // Check if the normalized origin is in your allowed list
      if (allowedOrigins.includes(normalized)) {
        callback(null, true);
      } else {
        console.warn(`🚫 CORS blocked for origin: ${normalized}`);
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: "GET,PUT,POST,PATCH,DELETE,OPTIONS",
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Connect to MongoDB
mongoose.connect(process.env.URI, {
    useNewUrlParser: true, // Note: these options are deprecated in newer Mongoose versions but harmless
    useUnifiedTopology: true,
})
.then(() => console.log("MongoDB connected"))
.catch((err) => console.error("MongoDB connection error:", err));

// Test route
app.get("/", (req, res) => {
    res.send("✅ Server is running");
});

// Start server
const PORT = process.env.PORT || 5005;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});