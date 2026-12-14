import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  attendanceManagerAuthCookieName,
  attendanceManagerSessionSeconds,
  createAttendanceManagerAuthToken,
  isValidAttendanceManagerAuthToken,
  verifyAttendanceManagerPassword,
} from "@/lib/auth";

export const runtime = "nodejs";

const sessionOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: attendanceManagerSessionSeconds,
  path: "/",
};

export async function GET() {
  const cookieStore = await cookies();
  return NextResponse.json({
    authenticated: isValidAttendanceManagerAuthToken(cookieStore.get(attendanceManagerAuthCookieName)?.value),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (typeof body.password !== "string" || !verifyAttendanceManagerPassword(body.password)) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }

    const response = NextResponse.json({ authenticated: true });
    response.cookies.set(attendanceManagerAuthCookieName, createAttendanceManagerAuthToken(), sessionOptions);
    return response;
  } catch (error) {
    console.error("Attendance manager login failed", error);
    return NextResponse.json({ error: "Unable to log in" }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(attendanceManagerAuthCookieName, "", { ...sessionOptions, maxAge: 0 });
  return response;
}
