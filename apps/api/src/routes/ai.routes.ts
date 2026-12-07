import { Router } from "express";
import {
  getPRReviewStateController,
  resumePRReviewController,
  reviewCodeStructuredController,
  startPRReviewController,
} from "../controllers/review.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { aiRateLimiter } from "../middlewares/rate-limit.middleware";

const router = Router();

router.use(authMiddleware);

router.post("/review-code", aiRateLimiter, reviewCodeStructuredController);
router.post("/agent/review-pr", aiRateLimiter, startPRReviewController);
router.get("/agent/review-pr/:threadId/state", getPRReviewStateController);
router.post(
  "/agent/review-pr/:threadId/resume",
  aiRateLimiter,
  resumePRReviewController
);

export default router;
