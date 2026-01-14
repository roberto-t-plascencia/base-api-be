import express from "express";
import { getOrCreateSendbirdUser } from "../controllers/messagingController.js";

const router = express.Router();

/**
 * @swagger
 * /api/messaging/user-id/{id}:
 *   post:
 *     tags:
 *       - Messaging
 *     summary: Check or create Sendbird user ID for a user
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: MongoDB User ID
 *     responses:
 *       200:
 *         description: Returns existing or newly created Sendbird user ID
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 sendbirdUserId:
 *                   type: string
 *                 appId:
 *                   type: string
 *       404:
 *         description: User not found
 */
router.post("/user-id/:id", getOrCreateSendbirdUser);

export default router;
