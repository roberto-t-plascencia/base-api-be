import mongoose from "mongoose";

// ==========================================
// TOKENIZATION SERVICE (LAZY LOADED)
// ==========================================
let tokenizationService = null;

async function initTokenizationService() {
  if (!tokenizationService) {
    try {
      const module = await import('../services/tokenizationService.js');
      tokenizationService = module.tokenizationService;
      console.log('✅ User model: Tokenization service loaded');
    } catch (err) {
      console.warn('⚠️ User model: Tokenization service not available:', err.message);
    }
  }
  return tokenizationService;
}

// Initialize on module load (non-blocking)
initTokenizationService();

const userSchema = new mongoose.Schema(
  {
    //username: { type: String, required: true, unique: true },
    name: { type: String, trim: true },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    companyName: { type: String, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    phone: { type: String, trim: true },
    userType:{type:String,enum:['allocator','issuer'], default:'allocator'},
    profilePicture:{type: String, required: false},
    offline:{ type: Boolean, default: false},
    investmetType:{ type: String,enum:['equity','debt','hybrid']},
    sendbirdUserId: { type: String },
    sendbirdAccessToken: { type: String },
    registrationCompleted: { type: Boolean, default: false },
    // --- email verification via link ---
    emailVerifyToken:        { type: String }, // JWT we generate & email
    emailVerifyTokenExpires: { type: Date },   // when that link dies
        
    resetCode: { type: String },
    resetCodePurpose: { type: String, enum: ["verify", "reset"] },
    resetCodeExpires: { type: Date },
    
    // --- blockchain enrollment fields ---
    blockchainEnrolled: { type: Boolean, default: false },
    blockchainEnrollmentId: { type: String },
    blockchainEnrollmentSecret: { type: String },  // Stores secret for retry
    blockchainRole: { type: String, enum: ['issuer', 'allocator'] },
    blockchainEnrolledAt: { type: Date },
    blockchainEnrollmentStarted: { type: Date }  // Concurrency lock
  },
  { timestamps: true },
  { strict: false }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ blockchainEnrollmentId: 1 }, { sparse: true });

// ==========================================
// POST-SAVE MIDDLEWARE - BLOCKCHAIN ENROLLMENT
// ==========================================
userSchema.post('save', async function(doc) {
  // Only enroll new users who aren't already enrolled
  if (!doc.blockchainEnrolled && !doc.blockchainEnrollmentId) {
    setImmediate(async () => {
      try {
        if (!tokenizationService) {
          await initTokenizationService();
        }
        
        if (!tokenizationService) {
          console.warn('⚠️ Tokenization service not available for auto-enrollment');
          return;
        }
        
        const userId = doc._id.toString();
        const role = doc.userType === 'issuer' ? 'issuer' : 'allocator';
        
        console.log(`🔐 Auto-enrolling new user ${userId} as ${role}...`);
        
        await tokenizationService.ensureUserIdentity(userId, role);
        
        console.log(`✅ Auto-enrolled user ${userId} with blockchain identity`);
        
      } catch (err) {
        console.error(`❌ Post-save blockchain enrollment failed for user ${doc._id}:`, err.message);
      }
    });
  }
});

const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
