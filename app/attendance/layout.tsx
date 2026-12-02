import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authCookieName, isValidAuthToken } from "@/lib/auth";

export default async function AttendanceLayout({ children }: LayoutProps<"/attendance">) {
  const cookieStore = await cookies();
  if (!isValidAuthToken(cookieStore.get(authCookieName)?.value)) {
    redirect("/?next=attendance");
  }

  return children;
}
