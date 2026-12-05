// FORK(turn-tokens): the live token counter beside the working spinner, on by default.
import { z } from "zod";

export interface TurnTokenPreferences {
  showTurnTokenRate: boolean;
}

export const turnTokenDefaults: TurnTokenPreferences = { showTurnTokenRate: true };

export const turnTokenStoredPreferences = {
  showTurnTokenRate: z.boolean().catch(true),
};
