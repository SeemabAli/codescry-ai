"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReviewModel = void 0;
const mongoose_1 = require("mongoose");
const issueSchema = new mongoose_1.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
    },
    category: {
        type: String,
        enum: [
            "Bug",
            "Security",
            "Performance",
            "Best Practice",
            "Maintainability",
            "Accessibility",
        ],
        required: true,
    },
    severity: {
        type: String,
        enum: ["Critical", "High", "Medium", "Low", "Suggestion"],
        required: true,
    },
    lineNumber: {
        type: Number,
        default: null,
    },
    explanation: {
        type: String,
        required: true,
    },
    recommendation: {
        type: String,
        required: true,
    },
    codeExample: {
        type: String,
        default: "",
    },
}, {
    _id: false,
});
const reviewSchema = new mongoose_1.Schema({
    userId: {
        type: mongoose_1.Types.ObjectId,
        ref: "User",
        required: true,
    },
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
    },
    fileName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
    },
    codeType: {
        type: String,
        required: true,
        trim: true,
        default: "javascript-utility",
    },
    reviewMode: {
        type: String,
        required: true,
        trim: true,
        default: "deep-review",
    },
    status: {
        type: String,
        enum: [
            "pending",
            "completed",
            "failed",
            "pending_approval",
            "approved",
            "rejected",
            "revised",
            "max_revisions_reached",
        ],
        default: "pending",
        index: true,
    },
    threadId: {
        type: String,
        default: undefined,
        index: true,
    },
    severity_level: {
        type: String,
        enum: ["critical", "high", "medium", "low", "info"],
        default: "low",
    },
    prMetadata: {
        owner: { type: String, default: "" },
        repo: { type: String, default: "" },
        pullNumber: { type: Number, default: null },
        prTitle: { type: String, default: "" },
        prUrl: { type: String, default: "" },
    },
    originalCode: {
        type: String,
        required: true,
    },
    improvedCode: {
        type: String,
        default: "",
    },
    score: {
        type: Number,
        default: null,
        min: 0,
        max: 100,
    },
    summary: {
        type: String,
        default: "",
    },
    issues: {
        type: [issueSchema],
        default: [],
    },
    learningNotes: {
        type: [String],
        default: [],
    },
    recommendedTopics: {
        type: [String],
        default: [],
    },
    aiProvider: {
        type: String,
        default: "",
    },
    errorMessage: {
        type: String,
        default: "",
    },
}, {
    timestamps: true,
});
reviewSchema.index({ userId: 1, createdAt: -1 });
exports.ReviewModel = (0, mongoose_1.model)("Review", reviewSchema);
