import { Router } from "express";
import {
  createReviewController,
  deleteReviewController,
  getReviewByIdController,
  getReviewsController,
  startPRReviewController,
} from "../controllers/review.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { aiRateLimiter } from "../middlewares/rate-limit.middleware";

const router = Router();

router.use(authMiddleware);

router.post("/", aiRateLimiter, createReviewController);
router.post("/pr", aiRateLimiter, startPRReviewController);
router.get("/", getReviewsController);
router.get("/:id", getReviewByIdController);
router.delete("/:id", deleteReviewController);

export default router;
