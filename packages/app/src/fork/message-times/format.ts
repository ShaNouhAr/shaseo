// FORK(message-times): every message shows when it was sent, date included: "8 déc., 00:15", with
// the year when it is not the current one. The time follows the app's 12/24-hour preference.
import { i18n } from "@/i18n/i18next";
import { formatTimeOfDay } from "@/utils/time";

export function formatMessageDateTime(date: Date, now: Date = new Date()): string {
  const day = date.toLocaleDateString(i18n.language, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${day}, ${formatTimeOfDay(date)}`;
}
