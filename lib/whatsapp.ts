export type WhatsAppSendResult =
  | { status: "sent" }
  | { status: "skipped"; reason: "not_configured" | "opt_out" | "phone_missing"; link?: string }
  | { status: "failed"; reason: string };

async function sendWhatsAppMessage(input: {
  phone?: string;
  whatsappOptIn: boolean;
  message: string;
}): Promise<WhatsAppSendResult> {
  const accessToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const digits = (input.phone || "").replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits;
  const link = input.whatsappOptIn && to
    ? `https://wa.me/${to}?text=${encodeURIComponent(input.message)}`
    : undefined;
  if (!accessToken || !phoneNumberId) {
    return { status: "skipped", reason: "not_configured", ...(link ? { link } : {}) };
  }
  if (!input.whatsappOptIn) return { status: "skipped", reason: "opt_out" };
  if (!digits) return { status: "skipped", reason: "phone_missing" };

  const apiVersion = process.env.WHATSAPP_API_VERSION || "v21.0";
  try {
    const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body: input.message },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const body = await response.text();
      return { status: "failed", reason: `WhatsApp API returned ${response.status}${body ? `: ${body.slice(0, 300)}` : ""}` };
    }
    return { status: "sent" };
  } catch (error) {
    return { status: "failed", reason: error instanceof Error ? error.message : "WhatsApp API unavailable" };
  }
}

export async function sendVerifiedAttendanceWhatsapp(input: {
  employeeName: string;
  phone?: string;
  whatsappOptIn: boolean;
  eventType: "check_in" | "check_out";
  occurredAt: Date;
  attendanceStatus?: "Present" | "Absent" | "Half day";
}) : Promise<WhatsAppSendResult> {
  const time = input.occurredAt.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const action = input.eventType === "check_in" ? "Check-in" : "Check-out";
  const attendanceStatus = input.attendanceStatus || "Present";
  const message = `Jain Sales Corporation\n\nDear ${input.employeeName},\n\nYour ${action} was successfully verified at ${time}.\n\nStatus: ${attendanceStatus.toUpperCase()}\n\nRegards,\nJain Sales Corporation`;
  return sendWhatsAppMessage({
    phone: input.phone,
    whatsappOptIn: input.whatsappOptIn,
    message,
  });
}

export function createEmployeePurchaseWhatsappLink(input: {
  employeeName: string;
  phone?: string;
  whatsappOptIn: boolean;
  description: string;
  amount: number;
  deductionMonth: string;
}): string | undefined {
  if (!input.whatsappOptIn) return undefined;
  const digits = (input.phone || "").replace(/\D/g, "");
  if (!digits) return undefined;
  const to = digits.length === 10 ? `91${digits}` : digits;
  const amount = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(input.amount);
  const message = `Jain Sales Corporation\n\nDear ${input.employeeName},\n\nYour employee purchase has been recorded:\n\nItems: ${input.description}\nAmount: ${amount}\nSalary deduction: ${amount} from your ${input.deductionMonth} salary\n\nPlease contact the administrator if you believe these details are incorrect.\n\nRegards,\nJain Sales Corporation`;
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}
