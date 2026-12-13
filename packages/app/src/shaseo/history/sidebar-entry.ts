/**
 * Paseo 0.21 removed the History page and its sidebar entry; the fork keeps the page
 * (`/sessions`). The desktop top chrome and the phone More sheet open it from here.
 */
import { router } from "expo-router";
import History from "lucide-react-native/icons/rotate-ccw-clock";
import { useCallback } from "react";

export const SHASEO_HISTORY_ICON = History;
/** The translated label, shared with the History screen's own title. */
export const SHASEO_HISTORY_LABEL_KEY = "sessions.title";

export function useOpenShaseoHistory(closeSidebar?: () => void): () => void {
  return useCallback(() => {
    closeSidebar?.();
    router.push("/sessions");
  }, [closeSidebar]);
}
