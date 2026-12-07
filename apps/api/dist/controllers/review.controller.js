"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createReviewController = createReviewController;
exports.reviewCodeStructuredController = reviewCodeStructuredController;
exports.startPRReviewController = startPRReviewController;
exports.getPRReviewStateController = getPRReviewStateController;
exports.resumePRReviewController = resumePRReviewController;
exports.getReviewsController = getReviewsController;
exports.getReviewByIdController = getReviewByIdController;
exports.deleteReviewController = deleteReviewController;
const mongoose_1 = require("mongoose");
const Review_model_1 = require("../models/Review.model");
const ai_service_1 = require("../services/ai.service");
const review_validation_1 = require("../validations/review.validation");
function normalizeSeverityLevel(sev) {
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
function getParamString(param) {
    if (Array.isArray(param))
        return param[0] || "";
    return param || "";
}
function normalizeSeverity(sev) {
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
function normalizeCategory(cat) {
    const valid = [
        "Bug",
        "Security",
        "Performance",
        "Best Practice",
        "Maintainability",
        "Accessibility",
    ];
    const match = valid.find((v) => v.toLowerCase() === (cat || "").toLowerCase());
    return match || "Best Practice";
}
function mapStructuredIssues(rawIssues) {
    if (!Array.isArray(rawIssues))
        return [];
    return rawIssues.map((item) => ({
        title: String(item.title || "Issue detected"),
        category: normalizeCategory(String(item.category || "")),
        severity: normalizeSeverity(String(item.severity_level || item.severity || "medium")),
        lineNumber: typeof item.line_number === "number"
            ? item.line_number
            : typeof item.lineNumber === "number"
                ? item.lineNumber
                : null,
        explanation: String(item.explanation || ""),
        recommendation: String(item.recommendation || ""),
        codeExample: String(item.code_example || item.codeExample || ""),
    }));
}
async function createReviewController(req, res) {
    try {
        const userId = req.user?.id;
        if (!userId) {
            res.status(401).json({ success: false, message: "Not authorized" });
            return;
        }
        const validation = review_validation_1.createReviewSchema.safeParse(req.body);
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
        const review = await Review_model_1.ReviewModel.create({
            userId: new mongoose_1.Types.ObjectId(userId),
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
            const aiResult = await (0, ai_service_1.analyzeReviewWithAI)({
                fileName,
                codeType,
                reviewMode,
                code,
            });
            const completedReview = await Review_model_1.ReviewModel.findByIdAndUpdate(review.id, {
                status: "completed",
                score: aiResult.score,
                summary: aiResult.summary,
                issues: aiResult.issues,
                improvedCode: aiResult.improvedCode,
                learningNotes: aiResult.learningNotes,
                recommendedTopics: aiResult.recommendedTopics,
                aiProvider: aiResult.aiProvider,
                errorMessage: "",
            }, { new: true, runValidators: true });
            res.status(201).json({
                success: true,
                message: "Review analyzed successfully",
                review: completedReview,
            });
            return;
        }
        catch (aiError) {
            const statusCode = aiError instanceof ai_service_1.AiServiceError ? aiError.statusCode : 502;
            const publicMessage = aiError instanceof ai_service_1.AiServiceError
                ? aiError.message
                : "AI analysis failed. Please try again later.";
            const failedReview = await Review_model_1.ReviewModel.findByIdAndUpdate(review.id, {
                status: "failed",
                errorMessage: publicMessage,
            }, { new: true });
            res.status(statusCode).json({
                success: false,
                message: publicMessage,
                review: failedReview,
            });
            return;
        }
    }
    catch (error) {
        console.error("Create review error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to create review",
        });
    }
}
async function reviewCodeStructuredController(req, res) {
    try {
        const validation = review_validation_1.structuredReviewSchema.safeParse(req.body);
        if (!validation.success) {
            res.status(400).json({
                success: false,
                detail: "Validation failed",
                errors: validation.error.flatten().fieldErrors,
            });
            return;
        }
        const result = await (0, ai_service_1.reviewCodeStructuredWithAI)(validation.data);
        res.status(200).json(result);
    }
    catch (error) {
        if (error instanceof ai_service_1.AiServiceError) {
            res.status(error.statusCode).json({
                success: false,
                detail: error.message,
            });
            return;
        }
        console.error("Structured review error:", error);
        res.status(500).json({
            success: false,
            detail: "Failed to analyze code snippet.",
        });
    }
}
async function startPRReviewController(req, res) {
    try {
        const userId = req.user?.id;
        if (!userId) {
            res.status(401).json({ success: false, detail: "Not authorized" });
            return;
        }
        const validation = review_validation_1.startPRReviewSchema.safeParse(req.body);
        if (!validation.success) {
            res.status(400).json({
                success: false,
                detail: "Validation failed",
                errors: validation.error.flatten().fieldErrors,
            });
            return;
        }
        const { owner, repo, pull_number, custom_diff } = validation.data;
        const threadId = validation.data.thread_id ||
            `pr_${owner}_${repo}_${pull_number}_${Date.now()}`;
        const aiResponse = await (0, ai_service_1.startPRReviewWithAI)({
            owner,
            repo,
            pull_number,
            custom_diff,
            thread_id: threadId,
        });
        const state = (aiResponse.state || {});
        const reviewResult = (state.review_result || {});
        const prTitle = typeof state.pr_title === "string" && state.pr_title.trim()
            ? state.pr_title.trim()
            : `${owner}/${repo} #${pull_number}`;
        const persistedReview = await Review_model_1.ReviewModel.create({
            userId: new mongoose_1.Types.ObjectId(userId),
            title: prTitle.slice(0, 120),
            fileName: `${owner}/${repo}#${pull_number}`.slice(0, 120),
            codeType: "pull-request",
            reviewMode: "deep-review",
            status: aiResponse.status === "approved" ||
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
            originalCode: typeof state.diff_content === "string" && state.diff_content
                ? state.diff_content
                : custom_diff || "PR diff pending",
            improvedCode: typeof reviewResult.improved_code === "string"
                ? reviewResult.improved_code
                : "",
            score: typeof reviewResult.code_score === "number"
                ? Math.min(100, Math.max(0, reviewResult.code_score))
                : null,
            summary: typeof reviewResult.summary === "string" ? reviewResult.summary : "",
            issues: mapStructuredIssues(reviewResult.detected_issues),
            learningNotes: Array.isArray(reviewResult.learning_recommendations)
                ? reviewResult.learning_recommendations.map(String)
                : [],
            aiProvider: typeof reviewResult.ai_provider === "string"
                ? reviewResult.ai_provider
                : "gemini",
        });
        res.status(200).json({
            ...aiResponse,
            review_id: String(persistedReview._id),
        });
    }
    catch (error) {
        if (error instanceof ai_service_1.AiServiceError) {
            res.status(error.statusCode).json({
                success: false,
                detail: error.message,
            });
            return;
        }
        console.error("Start PR review error:", error);
        res.status(500).json({
            success: false,
            detail: "Failed to initiate PR review.",
        });
    }
}
async function getPRReviewStateController(req, res) {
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
        const ownedReview = await Review_model_1.ReviewModel.findOne({ threadId, userId }).lean();
        if (!ownedReview) {
            res.status(404).json({
                success: false,
                detail: "Review thread not found.",
            });
            return;
        }
        const aiResponse = await (0, ai_service_1.getPRReviewStateFromAI)(threadId);
        res.status(200).json(aiResponse);
    }
    catch (error) {
        if (error instanceof ai_service_1.AiServiceError) {
            res.status(error.statusCode).json({
                success: false,
                detail: error.message,
            });
            return;
        }
        console.error("Get PR review state error:", error);
        res.status(500).json({
            success: false,
            detail: "Failed to retrieve PR review state.",
        });
    }
}
async function resumePRReviewController(req, res) {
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
        const validation = review_validation_1.resumePRReviewSchema.safeParse(req.body);
        if (!validation.success) {
            res.status(400).json({
                success: false,
                detail: "Validation failed",
                errors: validation.error.flatten().fieldErrors,
            });
            return;
        }
        const ownedReview = await Review_model_1.ReviewModel.findOne({ threadId, userId });
        if (!ownedReview) {
            res.status(404).json({
                success: false,
                detail: "Review thread not found.",
            });
            return;
        }
        const aiResponse = await (0, ai_service_1.resumePRReviewWithAI)(threadId, validation.data);
        const state = (aiResponse.state || {});
        const reviewResult = (state.review_result || {});
        const nextStatus = aiResponse.status === "approved" ||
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
    }
    catch (error) {
        if (error instanceof ai_service_1.AiServiceError) {
            res.status(error.statusCode).json({
                success: false,
                detail: error.message,
            });
            return;
        }
        console.error("Resume PR review error:", error);
        res.status(500).json({
            success: false,
            detail: "Failed to resume PR review.",
        });
    }
}
async function getReviewsController(req, res) {
    try {
        const userId = req.user?.id;
        if (!userId) {
            res.status(401).json({ success: false, message: "Not authorized" });
            return;
        }
        const reviews = await Review_model_1.ReviewModel.find({ userId })
            .sort({ createdAt: -1 })
            .select("-originalCode -improvedCode")
            .lean();
        res.status(200).json({
            success: true,
            count: reviews.length,
            reviews,
        });
    }
    catch (error) {
        console.error("Get reviews error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to get reviews",
        });
    }
}
async function getReviewByIdController(req, res) {
    try {
        const userId = req.user?.id;
        const reviewId = req.params.id;
        if (!userId) {
            res.status(401).json({ success: false, message: "Not authorized" });
            return;
        }
        if (!(0, mongoose_1.isValidObjectId)(reviewId)) {
            res.status(400).json({ success: false, message: "Invalid review id" });
            return;
        }
        const review = await Review_model_1.ReviewModel.findOne({ _id: reviewId, userId }).lean();
        if (!review) {
            res.status(404).json({ success: false, message: "Review not found" });
            return;
        }
        res.status(200).json({
            success: true,
            review,
        });
    }
    catch (error) {
        console.error("Get review by id error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to get review",
        });
    }
}
async function deleteReviewController(req, res) {
    try {
        const userId = req.user?.id;
        const reviewId = req.params.id;
        if (!userId) {
            res.status(401).json({ success: false, message: "Not authorized" });
            return;
        }
        if (!(0, mongoose_1.isValidObjectId)(reviewId)) {
            res.status(400).json({ success: false, message: "Invalid review id" });
            return;
        }
        const review = await Review_model_1.ReviewModel.findOneAndDelete({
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
    }
    catch (error) {
        console.error("Delete review error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to delete review",
        });
    }
}
