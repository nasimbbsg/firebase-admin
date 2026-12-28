import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { env } from "../../config/env.js";
import { getGoogleApp } from "../../config/google-apps.js";
import { AppError } from "../../utils/app-error.js";

const firebaseApp =
  getApps()[0] ??
  initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  });

// Tokens with these errors are dead and should be deleted from storage.
const DEAD_TOKEN_CODES = [
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
];

export interface PushNotificationInput {
  appId: string;
  title: string;
  body: string;
  data?: Record<string, string> | undefined;
  tokens?: string[] | undefined; // FCM registration tokens, maximum 500
  topic?: string | undefined;
}

export async function sendPushNotification(input: PushNotificationInput) {
  const app = getGoogleApp(input.appId);

  if (!app) {
    throw new AppError(400, "INVALID_APPLICATION", "Unsupported application");
  }

  const message = {
    notification: { title: input.title, body: input.body },
    ...(input.data && { data: input.data }),
    android: {
      priority: "high" as const,
      // Deliver only to this application's package.
      restrictedPackageName: app.packageName,
    },
  };

  const messaging = getMessaging(firebaseApp);

  if (input.topic) {
    const messageId = await messaging.send({ ...message, topic: input.topic });
    return { messageId };
  }

  const tokens = input.tokens ?? [];
  const result = await messaging.sendEachForMulticast({ ...message, tokens });
  const invalidTokens: string[] = [];
  const errorCodes = new Set<string>();

  result.responses.forEach((response, index) => {
    if (!response.error) return;

    errorCodes.add(response.error.code);

    if (DEAD_TOKEN_CODES.includes(response.error.code)) {
      invalidTokens.push(tokens[index]!);
    }
  });

  return {
    successCount: result.successCount,
    failureCount: result.failureCount,
    invalidTokens,
    errorCodes: [...errorCodes],
  };
}
