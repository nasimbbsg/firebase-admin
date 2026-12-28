import type { FastifyInstance } from "fastify";
import { healthRoutes } from "./health.routes.js";
import { testRoutes } from "./test.routes.js";
import { androidSubscriptionRoutes } from "./subscription/android.routes.js";
import { androidProductRoutes } from "./products/android.routes.js";
import { pushNotificationRoutes } from "./notifications/push.routes.js";

export async function registerRoutes(app: FastifyInstance) {
  await app.register(healthRoutes);
  await app.register(testRoutes, {
    prefix: "/api/v1",
  });
  await app.register(androidSubscriptionRoutes, {
    prefix: "/api/v1",
  });
  await app.register(androidProductRoutes, {
    prefix: "/api/v1",
  });
  await app.register(pushNotificationRoutes, { prefix: "api/v1" });
}
