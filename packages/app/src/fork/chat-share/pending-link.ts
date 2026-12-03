// FORK(chat-share): a guest opens `<app>/#share=…`. Read the fragment once, before routing runs,
// then drop it from the address bar and history so the token is not left behind or bookmarked.
import { isWeb } from "@/constants/platform";

const PREFIX = "#share=";
let captured = false;
let pending: string | null = null;

/** Idempotent; the root layout calls it at load, before the index route can redirect. */
export function captureChatShareFragment(): void {
  if (captured) return;
  captured = true;
  if (!isWeb || typeof window === "undefined" || !window.location.hash.startsWith(PREFIX)) return;
  pending = window.location.hash;
  window.history.replaceState(window.history.state, "", window.location.pathname);
}

export function hasPendingChatShare(): boolean {
  captureChatShareFragment();
  return pending !== null;
}

/** The `#share=…` fragment captured at load, or null. */
export function pendingChatShareFragment(): string | null {
  captureChatShareFragment();
  return pending;
}
