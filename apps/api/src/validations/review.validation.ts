import { z } from "zod";

export const codeTypeValues = [
  "react-component",
  "express-route",
  "express-controller",
  "mongoose-model",
  "javascript-utility",
] as const;

export const reviewModeValues = [
  "quick-review",
  "deep-review",
  "security-focused",
  "performance-focused",
  "learning-mode",
] as const;

const githubIdentifierRegex = /^[A-Za-z0-9_.-]+$/;

export const createReviewSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Title must be at least 2 characters")
    .max(120, "Title cannot be more than 120 characters")
    .optional(),

  fileName: z
    .string()
    .trim()
    .min(1, "File name is required")
    .max(120, "File name cannot be more than 120 characters"),

  codeType: z.enum(codeTypeValues, {
    message: "Invalid code type",
  }),

  reviewMode: z.enum(reviewModeValues, {
    message: "Invalid review mode",
  }),

  code: z
    .string()
    .min(10, "Code must be at least 10 characters")
    .max(50000, "Code cannot be more than 50,000 characters"),
});

export const structuredReviewSchema = z.object({
  file_name: z.string().trim().min(1).max(120).default("code_snippet.ts"),
  code_type: z.string().trim().min(1).max(60).default("typescript"),
  review_mode: z.string().trim().min(1).max(60).default("deep-review"),
  code: z
    .string()
    .min(5, "Code must be at least 5 characters")
    .max(100000, "Code cannot exceed 100,000 characters"),
});

export const startPRReviewSchema = z.object({
  owner: z
    .string()
    .trim()
    .min(1, "Repository owner is required")
    .max(100)
    .regex(githubIdentifierRegex, "Invalid GitHub owner"),
  repo: z
    .string()
    .trim()
    .min(1, "Repository name is required")
    .max(100)
    .regex(githubIdentifierRegex, "Invalid GitHub repository name"),
  pull_number: z.coerce
    .number()
    .int()
    .min(1, "Pull request number must be >= 1"),
  custom_diff: z.string().max(200000).optional(),
  thread_id: z.string().trim().max(160).optional(),
});

export const resumePRReviewSchema = z.object({
  decision: z.enum(["approved", "rejected", "revise"]),
  feedback: z.string().max(4000).optional().default(""),
});

export const reviewStatusValues = [
  "pending",
  "completed",
  "failed",
  "pending_approval",
  "approved",
  "rejected",
  "revised",
  "max_revisions_reached",
] as const;

export const listReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  codeType: z.string().trim().max(60).optional(),
  status: z.enum(reviewStatusValues).optional(),
});
