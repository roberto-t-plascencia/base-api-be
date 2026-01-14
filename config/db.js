const mongoose = require('mongoose');

async function connectDB() {
  try {
    const uri = process.env.MONGO_URI;
    const dbName = process.env.DB_NAME;

    if (!uri || !dbName) {
      throw new Error('Missing env vars: MONGO_URI or DB_NAME');
    }

    await mongoose.connect(uri, { dbName });
    console.log(`✅ MongoDB connected: ${mongoose.connection.host}/${dbName}`);
  } catch (err) {
    console.error('❌ MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

module.exports = { connectDB };

