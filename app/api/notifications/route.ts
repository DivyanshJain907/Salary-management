import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/attendance";
import { connectToDatabase } from "@/lib/mongodb";
import { AdminNotification } from "@/models/AdminNotification";

export const runtime = "nodejs";

export async function GET() {
  const denied = await requireAdminSession();
  if (denied) return denied;

  try {
    await connectToDatabase();
    const [notifications, unreadCount] = await Promise.all([
      AdminNotification.find().sort({ createdAt: -1 }).limit(50).lean(),
      AdminNotification.countDocuments({ readAt: null }),
    ]);
    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    console.error("Failed to load notifications", error);
    return NextResponse.json({ error: "Unable to load notifications" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid request body is required" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("markAllRead" in body) || body.markAllRead !== true) {
    return NextResponse.json({ error: "Set markAllRead to true" }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const readAt = new Date();
    const result = await AdminNotification.updateMany({ readAt: null }, { $set: { readAt } });
    return NextResponse.json({ markedRead: result.modifiedCount, readAt: readAt.toISOString() });
  } catch (error) {
    console.error("Failed to mark notifications as read", error);
    return NextResponse.json({ error: "Unable to mark notifications as read" }, { status: 500 });
  }
}
