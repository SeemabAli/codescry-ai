import { Router } from "express";
import {
  getCurrentUserController,
  loginController,
  logoutController,
  registerController,
  updateCurrentUserController,
} from "../controllers/auth.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { authRateLimiter } from "../middlewares/rate-limit.middleware";

const router = Router();

router.post("/register", authRateLimiter, registerController);
router.post("/login", authRateLimiter, loginController);
router.post("/logout", logoutController);
router.get("/me", authMiddleware, getCurrentUserController);
router.patch("/me", authMiddleware, updateCurrentUserController);

export default router;
