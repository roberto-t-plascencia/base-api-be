import express from "express";
const router = express.Router();

const home = await import("../controllers/homeControllers.js");

router.get("/home", home.getHome);

export default router;