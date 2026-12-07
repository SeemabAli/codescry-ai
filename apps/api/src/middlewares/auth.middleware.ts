import jwt, { type JwtPayload } from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import { UserModel } from "../models/User.model";
import { AUTH_COOKIE_NAME, getCookieValue } from "../utils/auth-cookie";
import { logger } from "../utils/logger";

export type AuthenticatedRequest = Request & {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    preferences?: {
      seniorExplanations: boolean;
      synthesizeCodeFixes: boolean;
    };
  };
};

type TokenPayload = JwtPayload & {
  userId?: string;
};

export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const cookieToken = getCookieValue(req, AUTH_COOKIE_NAME);
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : null;

  const token = cookieToken || bearerToken;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Not authorized. No token provided.",
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    logger.error("Auth error: JWT_SECRET is missing in environment variables");
    return res.status(500).json({
      success: false,
      message: "Server authentication configuration error.",
    });
  }

  let decoded: TokenPayload;
  try {
    decoded = jwt.verify(token, jwtSecret) as TokenPayload;
  } catch {
    return res.status(401).json({
      success: false,
      message: "Not authorized. Invalid or expired token.",
    });
  }

  if (!decoded.userId) {
    return res.status(401).json({
      success: false,
      message: "Invalid token payload.",
    });
  }

  try {
    const user = await UserModel.findById(decoded.userId).select(
      "_id name email role preferences"
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found.",
      });
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      preferences: {
        seniorExplanations: user.preferences?.seniorExplanations ?? true,
        synthesizeCodeFixes: user.preferences?.synthesizeCodeFixes ?? true,
      },
    };

    next();
  } catch (error) {
    logger.error({ err: error }, "Auth DB lookup error");
    return res.status(500).json({
      success: false,
      message: "Failed to verify user session.",
    });
  }
}
