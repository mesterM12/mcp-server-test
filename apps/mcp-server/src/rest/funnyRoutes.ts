import { Elysia } from "elysia";
import { FunnyTaskService, TaskNotFoundError } from "@repo/core";
import { z } from "zod";
import { getClientIdentifier, type RateLimiter } from "../security/rateLimiter";

const TaskIdSchema = z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/);

type FunnyRoutesSecurity = {
  rateLimiter: RateLimiter;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
};

const applyFunnyRateLimit = async (
  request: Request,
  set: { status?: number | string; headers: Record<string, string | number> },
  security: FunnyRoutesSecurity
) => {
  const key = `funny:${getClientIdentifier(request)}`;
  const decision = await security.rateLimiter.check(key, security.rateLimitMaxRequests, security.rateLimitWindowMs);
  set.headers["x-ratelimit-limit"] = String(security.rateLimitMaxRequests);

  if (!decision.allowed) {
    set.status = 429;
    set.headers["retry-after"] = String(decision.retryAfterSeconds);
    return { error: "rate_limited", message: "Too many requests" };
  }

  return null;
};

export const createFunnyRoutes = (service: FunnyTaskService, security: FunnyRoutesSecurity) =>
  new Elysia({ prefix: "/api/v1/funny" })
    .get("/tasks/random", async ({ request, set }) => {
      const limited = await applyFunnyRateLimit(request, set, security);
      if (limited) {
        return limited;
      }
      return service.getRandomTask();
    })
    .get("/tasks", async ({ request, set }) => {
      const limited = await applyFunnyRateLimit(request, set, security);
      if (limited) {
        return limited;
      }
      return { tasks: service.listTasks() };
    })
    .post("/tasks/:id/complete", async ({ request, params, set }) => {
      const limited = await applyFunnyRateLimit(request, set, security);
      if (limited) {
        return limited;
      }

      const parsedTaskId = TaskIdSchema.safeParse(params.id);
      if (!parsedTaskId.success) {
        set.status = 400;
        return { error: "invalid_task_id", message: "Task id must be 1-64 chars and alphanumeric, _ or -" };
      }

      try {
        return service.completeTask({ id: parsedTaskId.data });
      } catch (error) {
        if (error instanceof TaskNotFoundError) {
          set.status = 404;
          return { error: error.message };
        }
        throw error;
      }
    });
