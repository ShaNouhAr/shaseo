// FORK(usage-labels): the sidebar usage summary's period shorthand, written "/5h", "/hebdo",
// "/mois" in French and "/5h", "/wk", "/mo" otherwise, so each percent says which window it is.
import { i18n } from "@/i18n/i18next";

const FRENCH: Record<string, string> = { wk: "hebdo", mo: "mois" };

export function periodSuffix(token: string, language: string = i18n.language ?? "en"): string {
  if (token === "") return "";
  const word = language.startsWith("fr") ? (FRENCH[token] ?? token) : token;
  return `/${word}`;
}
