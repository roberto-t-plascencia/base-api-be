import mongoose from "mongoose";
import dotenv from "dotenv";

//dotenv.config({ path: "./config/.env.local" }); // adjust path if needed

const run = async () => {
  try {

    await mongoose.connect("mongodb+srv://alphahubdev001:S1ss2Lg4!@alpha-hub-dev-users.global.mongocluster.cosmos.azure.com/?tls=true&authMechanism=SCRAM-SHA-256&retrywrites=false&maxIdleTimeMS=120000", {
      dbName: "UserDB-noUsername",
    });

    console.log("✅ Connected to MongoDB");

    const indexes = await mongoose.connection.db.collection("offerings").indexes();
    console.log("📌 Current indexes:", indexes);

    // Drop the old username index if it exists
    try {
      //await mongoose.connection.db.collection("users").dropIndex("username_1");
      //console.log("✅ Dropped 'username_1' index");
      await mongoose.connection.db.collection("offerings").createIndex({ issuerId: 1 })
    } catch (err) {
      console.log("⚠️ No 'username_1' index found or already removed");
    }

    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
  } catch (err) {
    console.error("❌ Error:", err.message);
  }
};

run();
