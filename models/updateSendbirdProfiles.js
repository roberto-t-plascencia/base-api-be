import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "./models/User.js";
import { ensureSendbirdUser } from "./controllers/sendbirdController.js";

dotenv.config();

const run = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected");

    const users = await User.find({});
    for (const user of users) {
      await ensureSendbirdUser(
        { params: { id: user._id } },
        { json: console.log, status: () => ({ json: console.log }) }
      );
    }

    console.log("All Sendbird profiles updated");
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

run();
