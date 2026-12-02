import { NextResponse, type NextRequest } from "next/server";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@example.com";

  if (!publicKey || !privateKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ skipped: true, reason: "Push credentials not configured" });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const admin = createAdminClient();
  const now = new Date();
  const currentUtcHour = now.getUTCHours();

  const { data: optedInUsers } = await admin
    .from("user_preferences")
    .select("user_id, reminder_hour")
    .eq("reminders_enabled", true)
    .eq("reminder_hour", currentUtcHour);

  if (!optedInUsers || optedInUsers.length === 0) {
    return NextResponse.json({ sent: 0 });
  }

  let sent = 0;

  for (const pref of optedInUsers) {
    const [{ count: dueCount }, { data: subscriptions }] = await Promise.all([
      admin
        .from("user_learning_state")
        .select("id", { count: "exact", head: true })
        .eq("user_id", pref.user_id)
        .is("recall_question_id", null)
        .lte("due", now.toISOString()),
      admin
        .from("push_subscriptions")
        .select("*")
        .eq("user_id", pref.user_id),
    ]);

    if (!dueCount || dueCount <= 0 || !subscriptions || subscriptions.length === 0) {
      continue;
    }

    const payload = JSON.stringify({
      title: "oops",
      body:
        dueCount === 1
          ? "1 concept is due for review."
          : `${dueCount} concepts are due for review.`,
      url: "/feed?mode=review",
    });

    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
        sent++;
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }
  }

  return NextResponse.json({ sent });
}
