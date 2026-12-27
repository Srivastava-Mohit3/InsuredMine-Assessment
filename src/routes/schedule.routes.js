import express from "express";
import { createScheduledMessage } from "../controllers/schedule.controller.js";

const router = express.Router();

router.post("/api/scheduled-messages", createScheduledMessage);

export default router;
