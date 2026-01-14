// models/blockchain/Transaction.js
// Record of all token transfers

import mongoose from 'mongoose';

const TransactionSchema = new mongoose.Schema({
  txID: { 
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
    required: false,  // Optional - MINT operations don't have a deal
    index: true
  },
  
  // Transaction details
  from: { 
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true 
  }, // Sender (Issuer or Allocator ObjectId)
  to: { 
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true 
  }, // Recipient (Allocator ObjectId)
  amount: { 
    type: Number, 
    required: true,
    min: 0 
  }, // Number of tokens
  txType: {
    type: String,
    enum: ['MINT', 'TRANSFER', 'BURN'],
    required: true,
    index: true
  },
  
  // Blockchain reference
  blockTxID: { type: String }, // Hyperledger Fabric transaction ID
  blockNumber: { type: Number },
  
  // Metadata
  metadata: { type: mongoose.Schema.Types.Mixed }
  
}, {
  timestamps: { createdAt: 'timestamp', updatedAt: false }
});

// Compound indexes for common queries
TransactionSchema.index({ offerID: 1, timestamp: -1 });
TransactionSchema.index({ from: 1, timestamp: -1 });
TransactionSchema.index({ to: 1, timestamp: -1 });
TransactionSchema.index({ dealId: 1, txType: 1, timestamp: -1 });

const Transaction = mongoose.models.Transaction || mongoose.model('Transaction', TransactionSchema);
export default Transaction;
