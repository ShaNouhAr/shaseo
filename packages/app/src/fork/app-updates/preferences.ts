// FORK(app-updates): tell the user at startup when a newer Shaseo build is published; on by default.
import { z } from "zod";

export interface AppUpdatePreferences {
  notifyAppUpdates: boolean;
}

export const appUpdateDefaults: AppUpdatePreferences = { notifyAppUpdates: true };

export const appUpdateStoredPreferences = {
  notifyAppUpdates: z.boolean().catch(true),
};
