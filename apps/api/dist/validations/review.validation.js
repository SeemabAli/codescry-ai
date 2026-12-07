"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resumePRReviewSchema = exports.startPRReviewSchema = exports.structuredReviewSchema = exports.createReviewSchema = exports.reviewModeValues = exports.codeTypeValues = void 0;
const zod_1 = require("zod");
exports.codeTypeValues = [
    "react-component",
    "express-route",
    "express-controller",
    "mongoose-model",
    "javascript-utility",
];
exports.reviewModeValues = [
    "quick-review",
    "deep-review",
    "security-focused",
    "performance-focused",
    "learning-mode",
];
const githubIdentifierRegex = /^[A-Za-z0-9_.-]+$/;
exports.createReviewSchema = zod_1.z.object({
    title: zod_1.z
        .string()
        .trim()
        .min(2, "Title must be at least 2 characters")
        .max(120, "Title cannot be more than 120 characters")
        .optional(),
    fileName: zod_1.z
        .string()
        .trim()
        .min(1, "File name is required")
        .max(120, "File name cannot be more than 120 characters"),
    codeType: zod_1.z.enum(exports.codeTypeValues, {
        message: "Invalid code type",
    }),
    reviewMode: zod_1.z.enum(exports.reviewModeValues, {
        message: "Invalid review mode",
    }),
    code: zod_1.z
        .string()
        .min(10, "Code must be at least 10 characters")
        .max(50000, "Code cannot be more than 50,000 characters"),
});
exports.structuredReviewSchema = zod_1.z.object({
    file_name: zod_1.z.string().trim().min(1).max(120).default("code_snippet.ts"),
    code_type: zod_1.z.string().trim().min(1).max(60).default("typescript"),
    review_mode: zod_1.z.string().trim().min(1).max(60).default("deep-review"),
    code: zod_1.z
        .string()
        .min(5, "Code must be at least 5 characters")
        .max(100000, "Code cannot exceed 100,000 characters"),
});
exports.startPRReviewSchema = zod_1.z.object({
    owner: zod_1.z
        .string()
        .trim()
        .min(1, "Repository owner is required")
        .max(100)
        .regex(githubIdentifierRegex, "Invalid GitHub owner"),
    repo: zod_1.z
        .string()
        .trim()
        .min(1, "Repository name is required")
        .max(100)
        .regex(githubIdentifierRegex, "Invalid GitHub repository name"),
    pull_number: zod_1.z.coerce
        .number()
        .int()
        .min(1, "Pull request number must be >= 1"),
    custom_diff: zod_1.z.string().max(200000).optional(),
    thread_id: zod_1.z.string().trim().max(160).optional(),
});
exports.resumePRReviewSchema = zod_1.z.object({
    decision: zod_1.z.enum(["approved", "rejected", "revise"]),
    feedback: zod_1.z.string().max(4000).optional().default(""),
});
