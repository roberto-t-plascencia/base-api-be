// models/Offering.js
/*import mongoose from "mongoose";

const { Schema } = mongoose;

const offeringSchema = new Schema(
  {
    issuerId: {
      type: Schema.Types.ObjectId,
      ref: "Issuer",
      required: true,
    },

    
    status: {
      type: String,
      enum: ["published", "cancelled", "active", "completed"],
      default: "published",
    },

    
    hqLocation: { type: String },      
    sector: { type: String },          
    industry: { type: String },        
    roundStage: { type: String },      
    investmentType: { type: String },  

    
    totalRaiseAmount: { type: Number },
    minimumInvestment: { type: Number },

    
  },
  {
    timestamps: {
      createdAt: "createdAt",
      updatedAt: "updatedAt",
    },
  }
);
*/
//const Offering = mongoose.model("Offering", offeringSchema);

//export default Offering;
