
// index.js (root server entry)

import express from "express";
import dotenv from "dotenv";
import mongoose from "mongoose";

// 🔹 this is the simple health router (CommonJS style file)
// we need to import it in ESM mode. Node doesn't let you `require` here if you're using import,
// but if your project is mixed, you may already be doing `const baseRoutes = require(...)`.
// So I'm giving you two versions below. Use ONE that matches your file.

import v1Router from "./v1/routes/index.js"; // <-- our API v1 hub

dotenv.config({ path: "./config/.env.local" });

const app = express();
app.use(express.json());

// 🔹 Mount ALL actual app/business routes (auth, issuer, allocator, deals, etc)
app.use("/api/v1", v1Router);

// 🔹 Optional: keep your existing health checks from /routes/index.js
// If your project is still CommonJS there, you'll probably already have:
//   const baseRoutes = require("./routes/index.js");
//   app.use("/", baseRoutes);
//
// If you don't have that yet, you can recreate the health here instead:
app.get("/", (req, res) => {
  res.status(200).send("Server is running 🚀");
});
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

// 🔹 connect to Mongo (you already have this part working)
mongoose
  .connect(process.env.MONGO_URI) // use whatever you're already using
  .then(() => {
    console.log("✅ MongoDB connected");
    app.listen(5000, () => {
      console.log("🚀 Server running at http://localhost:5000");
      console.log("   ENV:", process.env.NODE_ENV || "local");
    });
  })
  .catch((err) => {
    console.error("Mongo connection error:", err);
  });
