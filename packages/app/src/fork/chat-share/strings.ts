// FORK(chat-share): the share texts live here, in French and English, instead of in every locale
// catalog (resources.test.ts requires the same keys in all of them). Other languages use English.
import { useTranslation } from "react-i18next";
import { i18n as appI18n } from "@/i18n/i18next";

const en = {
  menuItem: "Share live…",
  dialogTitle: "Share this chat live",
  dialogIntro:
    "Anyone with the link can read this chat as it happens, from a browser. They cannot write, see your other chats or anything else on this host.",
  lifetime: "Link valid for",
  lifetime1h: "1 hour",
  lifetime24h: "24 hours",
  lifetime7d: "7 days",
  lifetimeNone: "Until revoked",
  create: "Create link",
  creating: "Creating…",
  copy: "Copy link",
  copied: "Share link",
  linkOnce: "Copy it now: the link is shown only once.",
  active: "Active links",
  none: "No active link for this chat.",
  expires: "Expires {{date}}",
  noExpiry: "No expiry",
  revoke: "Revoke",
  revokeConfirmTitle: "Revoke this link?",
  revokeConfirmBody: "Anyone reading the chat through it is disconnected at once.",
  close: "Close",
  guestTitle: "Shared chat",
  guestBadge: "Read only",
  guestConnecting: "Connecting to the shared chat…",
  guestEnded: "This share has ended. Ask its owner for a new link.",
  guestInvalid: "This share link is invalid or incomplete.",
  guestOffline: "Connection lost, reconnecting…",
  guestFailed: "Could not open the shared chat: {{error}}",
  running: "Working",
  idle: "Idle",
};

type Strings = typeof en;

const fr: Strings = {
  menuItem: "Partager en direct…",
  dialogTitle: "Partager ce chat en direct",
  dialogIntro:
    "Toute personne qui a le lien peut lire ce chat en direct depuis un navigateur. Elle ne peut pas écrire, ni voir tes autres chats ou quoi que ce soit d'autre sur cet hôte.",
  lifetime: "Lien valable",
  lifetime1h: "1 heure",
  lifetime24h: "24 heures",
  lifetime7d: "7 jours",
  lifetimeNone: "Jusqu'à révocation",
  create: "Créer le lien",
  creating: "Création…",
  copy: "Copier le lien",
  copied: "Lien de partage",
  linkOnce: "Copie-le maintenant : le lien n'est affiché qu'une fois.",
  active: "Liens actifs",
  none: "Aucun lien actif pour ce chat.",
  expires: "Expire le {{date}}",
  noExpiry: "Sans expiration",
  revoke: "Révoquer",
  revokeConfirmTitle: "Révoquer ce lien ?",
  revokeConfirmBody: "Toute personne qui lit le chat avec ce lien est déconnectée immédiatement.",
  close: "Fermer",
  guestTitle: "Chat partagé",
  guestBadge: "Lecture seule",
  guestConnecting: "Connexion au chat partagé…",
  guestEnded: "Ce partage est terminé. Demande un nouveau lien à son propriétaire.",
  guestInvalid: "Ce lien de partage est invalide ou incomplet.",
  guestOffline: "Connexion perdue, reconnexion…",
  guestFailed: "Impossible d'ouvrir le chat partagé : {{error}}",
  running: "En cours",
  idle: "Inactif",
};

/** For builders that run outside React (the tab menu). */
export function chatShareMenuLabel(): string {
  return (appI18n.language ?? "en").startsWith("fr") ? fr.menuItem : en.menuItem;
}

export function useChatShareStrings(): {
  s: Strings;
  format: (text: string, values: Record<string, string>) => string;
  locale: string;
} {
  const { i18n } = useTranslation();
  const locale = i18n.language ?? "en";
  return {
    s: locale.startsWith("fr") ? fr : en,
    format: (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? ""),
    locale,
  };
}
