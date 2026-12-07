import { isValidObjectId, Types } from "mongoose";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { ReviewModel } from "../models/Review.model";
import {
  AiServiceError,
  analyzeReviewWithAI,
  getPRReviewStateFromAI,
  resumePRReviewWithAI,
  reviewCodeStructuredWithAI,
  startPRReviewWithAI,
} from "../services/ai.service";
import {
  createReviewSchema,
  listReviewsQuerySchema,
  resumePRReviewSchema,
  startPRReviewSchema,
  structuredReviewSchema,
} from "../validations/review.validation";
import { logger } from "../utils/logger";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSeverityLevel(
  sev?: unknown
): "critical" | "high" | "medium" | "low" | "info" {
  switch (String(sev || "").toLowerCase()) {
    case "critical":
      return "critical";
    case "high":
      return "high";
    case "medium":
      return "medium";
    case "info":
      return "info";
    default:
      return "low";
  }
}

function getParamString(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] || "";
  return param || "";
}

function normalizeSeverity(
  sev?: string
): "Critical" | "High" | "Medium" | "Low" | "Suggestion" {
  switch ((sev || "").toLowerCase()) {
    case "critical":
      return "Critical";
    case "high":
      return "High";
    case "medium":
      return "Medium";
    case "low":
      return "Low";
    default:
      return "Suggestion";
  }
}

function normalizeCategory(
  cat?: string
):
  | "Bug"
  | "Security"
  | "Performance"
  | "Best Practice"
  | "Maintainability"
  | "Accessibility" {
  const valid = [
    "Bug",
    "Security",
    "Performance",
    "Best Practice",
    "Maintainability",
    "Accessibility",
  ] as const;
  const match = valid.find((v) => v.toLowerCase() === (cat || "").toLowerCase());
  return match || "Best Practice";
}

function mapStructuredIssues(rawIssues: unknown) {
  if (!Array.isArray(rawIssues)) return [];
  return rawIssues.map((item: Record<string, unknown>) => ({
    title: String(item.title || "Issue detected"),
    category: normalizeCategory(String(item.category || "")),
    severity: normalizeSeverity(
      String(item.severity_level || item.severity || "medium")
    ),
    lineNumber:
      typeof item.line_number === "number"
        ? item.line_number
        : typeof item.lineNumber === "number"
        ? item.lineNumber
        : null,
    explanation: String(item.explanation || ""),
    recommendation: String(item.recommendation || ""),
    codeExample: String(item.code_example || item.codeExample || ""),
  }));
}

export async function createReviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ success: false, message: "Not authorized" });
      return;
    }

    const validation = createReviewSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const { title, fileName, codeType, reviewMode, code } = validation.data;
    const rawTitle = title || `${fileName} - ${reviewMode.replaceAll("-", " ")}`;
    const reviewTitle = rawTitle.slice(0, 120);

    const review = await ReviewModel.create({
      userId: new Types.ObjectId(userId),
      title: reviewTitle,
      fileName,
      codeType,
      reviewMode,
      originalCode: code,
      status: "pending",
      score: null,
      summary: "",
      improvedCode: "",
      issues: [],
      learningNotes: [],
      recommendedTopics: [],
      aiProvider: "",
      errorMessage: "",
    });

    try {
      const aiResult = await analyzeReviewWithAI({
        fileName,
        codeType,
        reviewMode,
        code,
      });

      const completedReview = await ReviewModel.findByIdAndUpdate(
        review.id,
        {
          status: "completed",
          score: aiResult.score,
          summary: aiResult.summary,
          issues: aiResult.issues,
          improvedCode: aiResult.improvedCode,
          learningNotes: aiResult.learningNotes,
          recommendedTopics: aiResult.recommendedTopics,
          aiProvider: aiResult.aiProvider,
          errorMessage: "",
        },
        { new: true, runValidators: true }
      );

      res.status(201).json({
        success: true,
        message: "Review analyzed successfully",
        review: completedReview,
      });
      return;
    } catch (aiError) {
      const statusCode =
        aiError instanceof AiServiceError ? aiError.statusCode : 502;
      const publicMessage =
        aiError instanceof AiServiceError
          ? aiError.message
          : "AI analysis failed. Please try again later.";

      const failedReview = await ReviewModel.findByIdAndUpdate(
        review.id,
        {
          status: "failed",
          errorMessage: publicMessage,
        },
        { new: true, runValidators: true }
      );

      res.status(statusCode).json({
        success: false,
        message: publicMessage,
        review: failedReview,
      });
      return;
    }
  } catch (error) {
    logger.error({ err: error }, "Create review error");
    res.status(500).json({
      success: false,
      message: "Failed to create review",
    });
  }
}

export async function reviewCodeStructuredController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const validation = structuredReviewSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(400).json({
        success: false,
        detail: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await reviewCodeStructuredWithAI(validation.data);
    res.status(200).json(result);
  } catch (error) {
    if (error instanceof AiServiceError) {
      res.status(error.statusCode).json({
        success: false,
        detail: error.message,
      });
      return;
    }
    logger.error({ err: error }, "Structured review error");
    res.status(500).json({
      success: false,
      detail: "Failed to analyze code snippet.",
    });
  }
}

export async function startPRReviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, detail: "Not authorized" });
      return;
    }

    const validation = startPRReviewSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(400).json({
        success: false,
        detail: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const { owner, repo, pull_number, custom_diff } = validation.data;
    const threadId =
      validation.data.thread_id ||
      `pr_${owner}_${repo}_${pull_number}_${Date.now()}`;

    const aiResponse = await startPRReviewWithAI({
      owner,
      repo,
      pull_number,
      custom_diff,
      thread_id: threadId,
    });

    const state = (aiResponse.state || {}) as Record<string, unknown>;
    const reviewResult = (state.review_result || {}) as Record<string, unknown>;

    const prTitle =
      typeof state.pr_title === "string" && state.pr_title.trim()
        ? state.pr_title.trim()
        : `${owner}/${repo} #${pull_number}`;

    const persistedReview = await ReviewModel.create({
      userId: new Types.ObjectId(userId),
      title: prTitle.slice(0, 120),
      fileName: `${owner}/${repo}#${pull_number}`.slice(0, 120),
      codeType: "pull-request",
      reviewMode: "deep-review",
      status:
        aiResponse.status === "approved" ||
        aiResponse.status === "rejected" ||
        aiResponse.status === "completed" ||
        aiResponse.status === "failed" ||
        aiResponse.status === "revised"
          ? aiResponse.status
          : "pending_approval",
      threadId: aiResponse.thread_id || threadId,
      severity_level: normalizeSeverityLevel(reviewResult.severity_level),
      prMetadata: {
        owner,
        repo,
        pullNumber: pull_number,
        prTitle,
        prUrl: typeof state.pr_url === "string" ? state.pr_url : "",
      },
      originalCode:
        typeof state.diff_content === "string" && state.diff_content
          ? state.diff_content
          : custom_diff || "PR diff pending",
      improvedCode:
        typeof reviewResult.improved_code === "string"
          ? reviewResult.improved_code
          : "",
      score:
        typeof reviewResult.code_score === "number"
          ? Math.min(100, Math.max(0, reviewResult.code_score))
          : null,
      summary:
        typeof reviewResult.summary === "string" ? reviewResult.summary : "",
      issues: mapStructuredIssues(reviewResult.detected_issues),
      learningNotes: Array.isArray(reviewResult.learning_recommendations)
        ? reviewResult.learning_recommendations.map(String)
        : [],
      aiProvider:
        typeof reviewResult.ai_provider === "string"
          ? reviewResult.ai_provider
          : "gemini",
    });

    res.status(200).json({
      ...aiResponse,
      review_id: String(persistedReview._id),
    });
  } catch (error) {
    if (error instanceof AiServiceError) {
      res.status(error.statusCode).json({
        success: false,
        detail: error.message,
      });
      return;
    }
    logger.error({ err: error }, "Start PR review error");
    res.status(500).json({
      success: false,
      detail: "Failed to initiate PR review.",
    });
  }
}

export async function getPRReviewStateController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, detail: "Not authorized" });
      return;
    }

    const threadId = getParamString(req.params.threadId);
    if (!threadId) {
      res.status(400).json({ success: false, detail: "threadId is required" });
      return;
    }

    const ownedReview = await ReviewModel.findOne({ threadId, userId }).lean();
    if (!ownedReview) {
      res.status(404).json({
        success: false,
        detail: "Review thread not found.",
      });
      return;
    }

    const aiResponse = await getPRReviewStateFromAI(threadId);
    res.status(200).json(aiResponse);
  } catch (error) {
    if (error instanceof AiServiceError) {
      res.status(error.statusCode).json({
        success: false,
        detail: error.message,
      });
      return;
    }
    logger.error({ err: error }, "Get PR review state error");
    res.status(500).json({
      success: false,
      detail: "Failed to retrieve PR review state.",
    });
  }
}

export async function resumePRReviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, detail: "Not authorized" });
      return;
    }

    const threadId = getParamString(req.params.threadId);
    if (!threadId) {
      res.status(400).json({ success: false, detail: "threadId is required" });
      return;
    }

    const validation = resumePRReviewSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(400).json({
        success: false,
        detail: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const ownedReview = await ReviewModel.findOne({ threadId, userId });
    if (!ownedReview) {
      res.status(404).json({
        success: false,
        detail: "Review thread not found.",
      });
      return;
    }

    const aiResponse = await resumePRReviewWithAI(threadId, validation.data);
    const state = (aiResponse.state || {}) as Record<string, unknown>;
    const reviewResult = (state.review_result || {}) as Record<string, unknown>;

    const nextStatus =
      aiResponse.status === "approved" ||
      aiResponse.status === "rejected" ||
      aiResponse.status === "completed" ||
      aiResponse.status === "failed" ||
      aiResponse.status === "revised" ||
      aiResponse.status === "pending_approval" ||
      aiResponse.status === "max_revisions_reached"
        ? aiResponse.status
        : ownedReview.status;

    ownedReview.status = nextStatus;
    if (typeof reviewResult.code_score === "number") {
      ownedReview.score = Math.min(100, Math.max(0, reviewResult.code_score));
    }
    if (typeof reviewResult.summary === "string" && reviewResult.summary) {
      ownedReview.summary = reviewResult.summary;
    }
    if (Array.isArray(reviewResult.detected_issues)) {
      ownedReview.set("issues", mapStructuredIssues(reviewResult.detected_issues));
    }
    await ownedReview.save();

    res.status(200).json(aiResponse);
  } catch (error) {
    if (error instanceof AiServiceError) {
      res.status(error.statusCode).json({
        success: false,
        detail: error.message,
      });
      return;
    }
    logger.error({ err: error }, "Resume PR review error");
    res.status(500).json({
      success: false,
      detail: "Failed to resume PR review.",
    });
  }
}

export async function getReviewsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ success: false, message: "Not authorized" });
      return;
    }

    const queryValidation = listReviewsQuerySchema.safeParse(req.query);
    if (!queryValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid query parameters",
        errors: queryValidation.error.flatten().fieldErrors,
      });
      return;
    }

    const { page, limit, search, codeType, status } = queryValidation.data;
    const filter: Record<string, unknown> = { userId };

    if (codeType) {
      filter.codeType = codeType;
    }
    if (status) {
      filter.status = status;
    }
    if (search) {
      const safeRegex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ title: safeRegex }, { fileName: safeRegex }];
    }

    const skip = (page - 1) * limit;

    const [reviews, total] = await Promise.all([
      ReviewModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select("-originalCode -improvedCode")
        .lean(),
      ReviewModel.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      count: reviews.length,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      reviews,
    });
  } catch (error) {
    logger.error({ err: error }, "Get reviews error");
    res.status(500).json({
      success: false,
      message: "Failed to get reviews",
    });
  }
}

export async function getReviewByIdController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;
    const reviewId = req.params.id;

    if (!userId) {
      res.status(401).json({ success: false, message: "Not authorized" });
      return;
    }

    if (!isValidObjectId(reviewId)) {
      res.status(400).json({ success: false, message: "Invalid review id" });
      return;
    }

    const review = await ReviewModel.findOne({ _id: reviewId, userId }).lean();

    if (!review) {
      res.status(404).json({ success: false, message: "Review not found" });
      return;
    }

    res.status(200).json({
      success: true,
      review,
    });
  } catch (error) {
    logger.error({ err: error }, "Get review by id error");
    res.status(500).json({
      success: false,
      message: "Failed to get review",
    });
  }
}

export async function deleteReviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const userId = req.user?.id;
    const reviewId = req.params.id;

    if (!userId) {
      res.status(401).json({ success: false, message: "Not authorized" });
      return;
    }

    if (!isValidObjectId(reviewId)) {
      res.status(400).json({ success: false, message: "Invalid review id" });
      return;
    }

    const review = await ReviewModel.findOneAndDelete({
      _id: reviewId,
      userId,
    });

    if (!review) {
      res.status(404).json({ success: false, message: "Review not found" });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Review deleted successfully",
    });
  } catch (error) {
    logger.error({ err: error }, "Delete review error");
    res.status(500).json({
      success: false,
      message: "Failed to delete review",
    });
  }
}
