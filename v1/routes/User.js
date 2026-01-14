import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { type: String, enum: ["user", "admin"], default: "user" },

  
    registrationCompleted: { type: Boolean, default: false },
    resetCode: { type: String },
    resetCodePurpose: { type: String, enum: ["verify", "reset"] },
    resetCodeExpires: { type: Date },
  },
  { timestamps: true }
);


userSchema.statics.ROLES = ["user", "admin"];


const User = mongoose.models.User || mongoose.model("User", userSchema);

module.exports = User;
