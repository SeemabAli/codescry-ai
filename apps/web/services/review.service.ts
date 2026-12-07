import type {
  AgentPRReviewApiResponse,
  CodeReviewRequestPayload,
  CodeReviewStructuredResponse,
  CreateReviewPayload,
  CreateReviewResponse,
  GetReviewResponse,
  GetReviewsResponse,
  ResumeAgentPRReviewPayload,
  StartAgentPRReviewPayload,
} from "@/types/review";

const API_BASE_URL = "/api";

type ApiErrorBody = {
  success?: boolean;
  message?: string;
  detail?: string;
  errors?: Record<string, string[]>;
};

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as ApiErrorBody;
    return (
      data.detail ||
      data.message ||
      `Request failed with status ${response.status}`
    );
  } catch {
    return `Request failed with status ${response.status}`;
  }
}

// ============================================================================
// AI Review & Agentic Endpoints (proxied via apps/api with HttpOnly cookie auth)
// ============================================================================

export async function reviewCodeStructured(
  payload: CodeReviewRequestPayload
): Promise<CodeReviewStructuredResponse> {
  const response = await fetch(`${API_BASE_URL}/ai/review-code`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      file_name: payload.file_name || "code_snippet.ts",
      code_type: payload.code_type || "typescript",
      review_mode: payload.review_mode || "deep-review",
      code: payload.code,
    }),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as CodeReviewStructuredResponse;
}

export async function startAgentPRReview(
  payload: StartAgentPRReviewPayload
): Promise<AgentPRReviewApiResponse & { review_id?: string }> {
  const response = await fetch(`${API_BASE_URL}/ai/agent/review-pr`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as AgentPRReviewApiResponse & {
    review_id?: string;
  };
}

export async function getAgentPRReviewState(
  threadId: string
): Promise<AgentPRReviewApiResponse> {
  const response = await fetch(
    `${API_BASE_URL}/ai/agent/review-pr/${encodeURIComponent(threadId)}/state`,
    {
      method: "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as AgentPRReviewApiResponse;
}

export async function resumeAgentPRReview(
  threadId: string,
  payload: ResumeAgentPRReviewPayload
): Promise<AgentPRReviewApiResponse> {
  const response = await fetch(
    `${API_BASE_URL}/ai/agent/review-pr/${encodeURIComponent(threadId)}/resume`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as AgentPRReviewApiResponse;
}

// ============================================================================
// Review Database Persistence Methods
// ============================================================================

export async function createReview(
  payload: CreateReviewPayload
): Promise<CreateReviewResponse> {
  const response = await fetch(`${API_BASE_URL}/reviews`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as CreateReviewResponse;
}

export async function getReviews(): Promise<GetReviewsResponse> {
  const response = await fetch(`${API_BASE_URL}/reviews`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as GetReviewsResponse;
}

export async function getReviewById(
  reviewId: string
): Promise<GetReviewResponse> {
  const response = await fetch(
    `${API_BASE_URL}/reviews/${encodeURIComponent(reviewId)}`,
    {
      method: "GET",
      credentials: "include",
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as GetReviewResponse;
}

export async function deleteReview(reviewId: string): Promise<{
  success: boolean;
  message: string;
}> {
  const response = await fetch(
    `${API_BASE_URL}/reviews/${encodeURIComponent(reviewId)}`,
    {
      method: "DELETE",
      credentials: "include",
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as { success: boolean; message: string };
}
