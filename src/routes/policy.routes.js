import express from "express";
import {
  searchPolicies,
  policiesByUser,
  policiesByUserId,
} from "../controllers/policy.controller.js";

const router = express.Router();

router.get("/api/policies/search", searchPolicies);
router.get("/api/analytics/policies-by-user", policiesByUser);
router.get("/api/analytics/policies-by-user/:userId", policiesByUserId);

export default router;
