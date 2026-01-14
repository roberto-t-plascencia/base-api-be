import express from "express";
import {
  createSendbirdUser,
  issueSessionToken,
  ensureSendbirdUser,
} from "../controllers/sendbirdController.js";

const router = express.Router();

router.post("/users/:id", createSendbirdUser);
router.post("/users/:id/session", issueSessionToken);
router.post("/messaging/:id", ensureSendbirdUser);

export default router;
