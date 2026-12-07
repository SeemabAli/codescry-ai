import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import { UserModel } from "../models/User.model";
import { clearAuthCookie, setAuthCookie } from "../utils/auth-cookie";
import { generateToken } from "../utils/generate-token";
import {
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from "../validations/auth.validation";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { logger } from "../utils/logger";

export async function registerController(req: Request, res: Response) {
  try {
    const validation = registerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { name, email, password } = validation.data;

    const existingUser = await UserModel.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "User with this email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await UserModel.create({
      name,
      email,
      password: hashedPassword,
    });

    const token = generateToken(String(user._id));
    setAuthCookie(res, token);

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: number }).code === 11000
    ) {
      return res.status(409).json({
        success: false,
        message: "User with this email already exists",
      });
    }

    logger.error({ err: error }, "Register error");

    return res.status(500).json({
      success: false,
      message: "Failed to register user",
    });
  }
}

export async function loginController(req: Request, res: Response) {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { email, password } = validation.data;

    const user = await UserModel.findOne({ email }).select("+password");

    if (!user || !user.password) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const isPasswordCorrect = await bcrypt.compare(password, user.password);

    if (!isPasswordCorrect) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const token = generateToken(String(user._id));
    setAuthCookie(res, token);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Login error");

    return res.status(500).json({
      success: false,
      message: "Failed to login user",
    });
  }
}

export async function getCurrentUserController(
  req: AuthenticatedRequest,
  res: Response
) {
  return res.status(200).json({
    success: true,
    user: req.user,
  });
}

export async function updateCurrentUserController(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Not authorized",
      });
    }

    const validation = updateProfileSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const updateDoc: Record<string, unknown> = {};
    if (validation.data.name !== undefined) {
      updateDoc.name = validation.data.name;
    }
    if (validation.data.preferences) {
      if (validation.data.preferences.seniorExplanations !== undefined) {
        updateDoc["preferences.seniorExplanations"] =
          validation.data.preferences.seniorExplanations;
      }
      if (validation.data.preferences.synthesizeCodeFixes !== undefined) {
        updateDoc["preferences.synthesizeCodeFixes"] =
          validation.data.preferences.synthesizeCodeFixes;
      }
    }

    const updatedUser = await UserModel.findByIdAndUpdate(
      userId,
      { $set: updateDoc },
      { new: true, runValidators: true }
    ).select("_id name email role preferences");

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile settings updated successfully",
      user: {
        id: String(updatedUser._id),
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        preferences: {
          seniorExplanations:
            updatedUser.preferences?.seniorExplanations ?? true,
          synthesizeCodeFixes:
            updatedUser.preferences?.synthesizeCodeFixes ?? true,
        },
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Update profile error");
    return res.status(500).json({
      success: false,
      message: "Failed to update profile settings",
    });
  }
}

export async function logoutController(_req: Request, res: Response) {
  clearAuthCookie(res);
  return res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
}