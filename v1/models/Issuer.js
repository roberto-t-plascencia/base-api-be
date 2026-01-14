import mongoose from "mongoose";

const IssuerSchema = new mongoose.Schema(
  {
    companyName:  { type: String, required: true, trim: true },
    website:      { type: String, trim: true },
    contactEmail: { type: String, trim: true },
    createdBy:    { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true }
  },
  { timestamps: true }
);

export default mongoose.models.Issuer || mongoose.model("Issuer", IssuerSchema);
