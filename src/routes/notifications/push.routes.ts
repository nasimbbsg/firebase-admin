import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import z from "zod";
import { env } from "../../config/env.js";
import { sendPushNotification } from "../../services/notification/push-notification.service.js";
import { AppError } from "../../utils/app-error.js";

const requestSchema = z
  .object({
    appId: z.string().min(1).optional(),
    packageName: z.string().min(1).optional(),
    title: z.string().min(1).max(200),
    body: z.string().min(1).max(1000),
    data: z.record(z.string(), z.string()).optional(),
    tokens: z.array(z.string().min(1).max(4096)).min(1).max(500).optional(),
    topic: z
      .string()
      .regex(/^[a-zA-Z0-9_.~%-]+$/)
      .optional(),
  })
  .strict()
  .refine((data) => Boolean(data.appId || data.packageName), {
    message: "Either appId or packageName is required",
  })
  .refine((data) => Boolean(data.tokens) !== Boolean(data.topic), {
    message: "Provide either tokens or topic",
  });

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export async function pushNotificationRoutes(app: FastifyInstance) {
  app.post("/notifications/push", async (request, reply) => {
    // Only your own backend or admin tools may send notifications.
    const apiKey = String(request.headers["x-api-key"] ?? "");

    if (!timingSafeEqual(sha256(apiKey), sha256(env.NOTIFICATION_API_KEY))) {
      throw new AppError(401, "UNAUTHORIZED", "Invalid API key");
    }

    const parsed = requestSchema.safeParse(request.body);

    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid notification request",
      );
    }

    try {
      const result = await sendPushNotification(parsed.data);

      return reply.status(200).send({ success: true, data: result });
    } catch (error) {
      if (error instanceof AppError) throw error;

      request.log.error(
        {
          err: error,
          appId: parsed.data.appId,
          packageName: parsed.data.packageName,
        },
        "Push notification failed",
      );

      throw new AppError(
        502,
        "PUSH_SEND_FAILED",
        "Unable to send push notification",
      );
    }
  });
}
