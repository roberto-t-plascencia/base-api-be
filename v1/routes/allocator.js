import express from "express";
import { protect } from "../middleware/verify.js";
import Allocator from "../models/Allocator.js";
import User from "../models/User.js";

const r = express.Router();

// Create allocator and link to user
r.post("/", protect, async (req, res) => {
  const doc = await Allocator.create({ ...req.body, createdBy: req.user.id });
  await User.findByIdAndUpdate(req.user.id, { allocatorId: doc._id, issuerId: undefined, companyName: doc.companyName });
  res.status(201).json(doc);
});

r.get("/", protect, async (req, res) => {
  const rows = await Allocator.find({ createdBy: req.user.id });
  res.json(rows);
});

r.get("/:id", protect, async (req, res) => {
  const doc = await Allocator.findById(req.params.id);
  if (!doc) return res.status(404).json({ message: "Not found" });
  res.json(doc);
});

r.put("/:id", protect, async (req, res) => {
  const doc = await Allocator.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!doc) return res.status(404).json({ message: "Not found" });
  await User.updateMany({ allocatorId: doc._id }, { companyName: doc.companyName });
  res.json(doc);
});

r.delete("/:id", protect, async (req, res) => {
  await Allocator.findByIdAndDelete(req.params.id);
  await User.updateMany({ allocatorId: req.params.id }, { $unset: { allocatorId: 1, companyName: 1 } });
  res.status(204).end();
});

export default r;
