import express from "express";
import { protect } from "../middleware/verify.js";
import Issuer from "../models/Issuer.js";
import User from "../models/User.js";

const r = express.Router();

// Create issuer and link to user
r.post("/", protect, async (req, res) => {
  const doc = await Issuer.create({ ...req.body, createdBy: req.user.id });
  await User.findByIdAndUpdate(req.user.id, { issuerId: doc._id, allocatorId: undefined, companyName: doc.companyName });
  res.status(201).json(doc);
});

r.get("/", protect, async (req, res) => {
  const rows = await Issuer.find({ createdBy: req.user.id });
  res.json(rows);
});

r.get("/:id", protect, async (req, res) => {
  const doc = await Issuer.findById(req.params.id);
  if (!doc) return res.status(404).json({ message: "Not found" });
  res.json(doc);
});

r.put("/:id", protect, async (req, res) => {
  const doc = await Issuer.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!doc) return res.status(404).json({ message: "Not found" });
  await User.updateMany({ issuerId: doc._id }, { companyName: doc.companyName });
  res.json(doc);
});

r.delete("/:id", protect, async (req, res) => {
  await Issuer.findByIdAndDelete(req.params.id);
  await User.updateMany({ issuerId: req.params.id }, { $unset: { issuerId: 1, companyName: 1 } });
  res.status(204).end();
});

export default r;
