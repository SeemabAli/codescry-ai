import axios from "axios";
import { z } from "zod";
import { logger } from "../utils/logger";

export class AiServiceError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, publicMessage: string) {
    super(publicMessage);
    this.name = "AiServiceError";
    this.statusCode = statusCode;
  }
}

type AnalyzeReviewPayload = {
  fileName: string;
  codeType: string;
  reviewMode: string;
  code: string;
};

const aiReviewIssueSchema = z.object({
  title: z.string(),
  category: z.enum([
    "Bug",
    "Security",
    "Performance",
    "Best Practice",
    "Maintainability",
    "Accessibility",
  ]),
  severity: z.enum(["Critical", "High", "Medium", "Low", "Suggestion"]),
  lineNumber: z.number().nullable().optional(),
  explanation: z.string(),
  recommendation: z.string(),
  codeExample: z.string().optional().default(""),
});

const analyzeReviewResponseSchema = z.object({
  score: z.number().min(0).max(100),
  summary: z.string(),
  issues: z.array(aiReviewIssueSchema),
  improvedCode: z.string(),
  learningNotes: z.array(z.string()),
  recommendedTopics: z.array(z.string()),
  aiProvider: z.string(),
});

const structuredReviewResponseSchema = z
  .object({
    code_score: z.number().min(0).max(100),
    detected_issues: z.array(z.record(z.string(), z.unknown())),
    severity_level: z.string(),
    improved_code: z.string(),
    learning_recommendations: z.array(z.string()),
    summary: z.string(),
    ai_provider: z.string().optional(),
  })
  .passthrough();

const agentPRReviewResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  thread_id: z.string(),
  status: z.string(),
  state: z.record(z.string(), z.unknown()),
});

export type AnalyzeReviewResult = z.infer<typeof analyzeReviewResponseSchema>;

export type StructuredCodeReviewPayload = {
  file_name: string;
  code_type: string;
  review_mode: string;
  code: string;
};

export type StartPRReviewPayload = {
  owner: string;
  repo: string;
  pull_number: number;
  custom_diff?: string;
  thread_id?: string;
};

export type ResumePRReviewPayload = {
  decision: "approved" | "rejected" | "revise";
  feedback?: string;
};

export type AgentPRReviewResponse = z.infer<typeof agentPRReviewResponseSchema>;

function getAiServiceUrl(): string {
  return (process.env.AI_SERVICE_URL || "http://localhost:8000").replace(
    /\/+$/,
    ""
  );
}

function getInternalHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const apiKey = process.env.AI_SERVICE_API_KEY?.trim();
  if (apiKey) {
    headers["X-Internal-API-Key"] = apiKey;
  }
  return headers;
}

function parseAiResponse<T>(
  schema: z.ZodType<T>,
  data: unknown,
  endpoint: string
): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    logger.error(
      { endpoint, issues: parsed.error.issues },
      "AI service returned an invalid response payload"
    );
    throw new AiServiceError(
      502,
      "AI service returned an unexpected response format. Please try again."
    );
  }
  return parsed.data;
}

function handleAiError(error: unknown, fallbackMessage: string): never {
  if (error instanceof AiServiceError) {
    throw error;
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    logger.error(
      {
        status,
        code: error.code,
        detail: error.response?.data?.detail,
        message: error.message,
      },
      "AI service request failed"
    );

    if (status && status >= 400 && status < 500) {
      const clientDetail =
        typeof error.response?.data?.detail === "string"
          ? error.response.data.detail
          : fallbackMessage;
      throw new AiServiceError(status, clientDetail);
    }

    if (error.code === "ECONNABORTED") {
      throw new AiServiceError(
        504,
        "AI service timed out while analyzing code. Please try again."
      );
    }

    throw new AiServiceError(
      502,
      "AI service is temporarily unavailable. Please try again."
    );
  }

  logger.error({ err: error }, "Unexpected AI service error");
  throw new AiServiceError(502, fallbackMessage);
}

export async function analyzeReviewWithAI(
  payload: AnalyzeReviewPayload
): Promise<AnalyzeReviewResult> {
  try {
    const response = await axios.post(
      `${getAiServiceUrl()}/api/reviews/analyze`,
      payload,
      {
        timeout: 60_000,
        headers: getInternalHeaders(),
      }
    );
    return parseAiResponse(
      analyzeReviewResponseSchema,
      response.data,
      "/api/reviews/analyze"
    );
  } catch (error) {
    handleAiError(error, "Failed to analyze code review.");
  }
}

export async function reviewCodeStructuredWithAI(
  payload: StructuredCodeReviewPayload
): Promise<Record<string, unknown>> {
  try {
    const response = await axios.post(
      `${getAiServiceUrl()}/api/review-code`,
      payload,
      {
        timeout: 60_000,
        headers: getInternalHeaders(),
      }
    );
    return parseAiResponse(
      structuredReviewResponseSchema,
      response.data,
      "/api/review-code"
    );
  } catch (error) {
    handleAiError(error, "Failed to run structured code review.");
  }
}

export async function startPRReviewWithAI(
  payload: StartPRReviewPayload
): Promise<AgentPRReviewResponse> {
  try {
    const response = await axios.post(
      `${getAiServiceUrl()}/api/agent/review-pr`,
      payload,
      {
        timeout: 90_000,
        headers: getInternalHeaders(),
      }
    );
    return parseAiResponse(
      agentPRReviewResponseSchema,
      response.data,
      "/api/agent/review-pr"
    );
  } catch (error) {
    handleAiError(error, "Failed to initiate autonomous PR review.");
  }
}

export async function getPRReviewStateFromAI(
  threadId: string
): Promise<AgentPRReviewResponse> {
  try {
    const response = await axios.get(
      `${getAiServiceUrl()}/api/agent/review-pr/${encodeURIComponent(threadId)}/state`,
      {
        timeout: 30_000,
        headers: getInternalHeaders(),
      }
    );
    return parseAiResponse(
      agentPRReviewResponseSchema,
      response.data,
      "/api/agent/review-pr/:threadId/state"
    );
  } catch (error) {
    handleAiError(error, "Failed to retrieve PR review state.");
  }
}

export async function resumePRReviewWithAI(
  threadId: string,
  payload: ResumePRReviewPayload
): Promise<AgentPRReviewResponse> {
  try {
    const response = await axios.post(
      `${getAiServiceUrl()}/api/agent/review-pr/${encodeURIComponent(threadId)}/resume`,
      payload,
      {
        timeout: 90_000,
        headers: getInternalHeaders(),
      }
    );
    return parseAiResponse(
      agentPRReviewResponseSchema,
      response.data,
      "/api/agent/review-pr/:threadId/resume"
    );
  } catch (error) {
    handleAiError(error, "Failed to resume PR review.");
  }
}
