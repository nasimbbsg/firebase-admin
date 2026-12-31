import type { FastifyInstance } from "fastify";
import z from "zod";
import { env } from "../../config/env.js";
import { sendPushNotification } from "../../services/notification/push-notification.service.js";
import { AppError } from "../../utils/app-error.js";
import { BlockList, isIPv6 } from "node:net";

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

// Only these server IPs may send notifications.
const allowedServers = new BlockList();

for (const ip of env.ALLOWED_SERVER_IPS.split(",").map((v) => v.trim())) {
  allowedServers.addAddress(ip, isIPv6(ip) ? "ipv6" : "ipv4");
}

export async function pushNotificationRoutes(app: FastifyInstance) {
  app.post(
    "/notifications/push",
    {
      // Runs before the request body is read.
      onRequest: async (request) => {
        const family = isIPv6(request.ip) ? "ipv6" : "ipv4";

        if (!allowedServers.check(request.ip, family)) {
          request.log.warn({ ip: request.ip }, "Blocked notification request");
          throw new AppError(403, "FORBIDDEN", "Server not allowed");
        }
      },
    },
    async (request, reply) => {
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
    },
  );
}
