// models/blockchain/Commitment.js
// Separate collection for easier querying of blockchain commitments

import mongoose from 'mongoose';

const CommitmentSchema = new mongoose.Schema({
  commitmentID: { 
    type: String, 
    required: true, 
    unique: true,
    index: true 
  },
  
  // References
  offerID: { 
    type: String
  },
  dealId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Deal',
    required: true,
    index: true
  },
  allocatorId: { 
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Allocator',
    required: true,
    index: true 
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  
  // Commitment details
  amount: { 
    type: Number, 
    required: true,
    min: 0 
  }, // Capital committed in cents
  tokensReserved: { 
    type: Number, 
    required: true,
    min: 0 
  },
  notes: { 
    type: String,
    maxlength: 500 
  },
  
  // Status
  status: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'],
    default: 'PENDING',
    index: true
  },
  
  // Timestamps
  completedAt: { type: Date }
}, {
  timestamps: true
});

// Compound indexes for common queries
CommitmentSchema.index({ offerID: 1, allocatorId: 1 });
CommitmentSchema.index({ allocatorId: 1, status: 1, createdAt: -1 });
CommitmentSchema.index({ dealId: 1, status: 1 });

const Commitment = mongoose.models.Commitment || mongoose.model('Commitment', CommitmentSchema);
export default Commitment;

// models/blockchain/index.js
// Export all blockchain models

export { default as Commitment } from './Commitment.js';