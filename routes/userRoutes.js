// routes/userRoutes.js
import express from "express";
import { protect } from "../middleware/auth.js";

import { addUser,updateUser, uploadMiddleware } from "../controllers/userControllers.js";

const router = express.Router();
/**
 * @swagger
 * /api/users:
 *   post:
 *     tags: [User]
 *     summary: Create a new user
 *     description: Register a new user in the system
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateUserRequest'
 *     responses:
 *       201:
 *         description: User created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: User created successfully
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *       400:
 *         description: Bad request - validation error
 *       500:
 *         description: Internal server error
 */
router.post("/", addUser);

router.use(protect);
/**
 * @swagger
 * /api/users/me:
 *   get:
 *     tags: [User]
 *     summary: Get current user profile
 *     description: Retrieve the authenticated user's profile information
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       401:
 *         description: Unauthorized - invalid or missing token
 *       500:
 *         description: Internal server error
 */
router.get("/me", (req, res) => {
  res.status(200).json(req.user);
});

router.post("/update-user", uploadMiddleware, updateUser);

export default router;