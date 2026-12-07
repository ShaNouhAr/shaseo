// FORK(app-updates): "a newer Shaseo is published" on every platform: a message when the app
// opens (once per launch, switchable) and a row in Settings > About to check and update.
// Updating reloads the web app; elsewhere it opens the platform's download (APK, installer).
import { useCallback, useEffect } from "react";
import { Platform, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Constants from "expo-constants";
import { useFetchQuery } from "@/data/query";
import { Button } from "@/components/ui/button";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSwitch } from "@/components/settings";
import { getIsElectron, isNative, isWeb } from "@/constants/platform";
import { useAppSettings, useSettings } from "@/hooks/use-settings";
import { i18n } from "@/i18n/i18next";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  type BuildIdentity,
  type BuildPlatform,
  desktopPlatform,
  fetchPublishedBuild,
  newerBuild,
  parseBuildIdentity,
  type PublishedBuild,
} from "./builds";

const RELEASES_URL = "https://github.com/ShaNouhAr/shaseo/releases/latest";
const RECHECK_MS = 6 * 60 * 60 * 1000;
const prompted = new Set<string>();

function french(): boolean {
  return (i18n.language ?? "en").startsWith("fr");
}

function ownBuild(): BuildIdentity | null {
  return parseBuildIdentity(Constants.expoConfig?.extra?.shaseoBuild);
}

function currentPlatform(): BuildPlatform {
  if (isNative) return Platform.OS === "ios" ? "ios" : "android";
  if (getIsElectron()) return desktopPlatform(globalThis.navigator?.userAgent ?? "");
  return "web";
}

function describe(build: BuildIdentity): string {
  const date = new Date(build.committedAt).toLocaleDateString(i18n.language, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${build.commit.slice(0, 7)} (${date})`;
}

function useAppUpdate() {
  const own = ownBuild();
  const platform = currentPlatform();
  const query = useFetchQuery({
    queryKey: ["shaseo-app-update", platform],
    enabled: own !== null,
    dataShape: "value",
    queryFn: () => fetchPublishedBuild(platform),
    staleTimeMs: RECHECK_MS / 2,
    refetchInterval: RECHECK_MS,
    retry: false,
  });
  const update = own ? newerBuild(own, query.data) : null;
  return { own, query, update };
}

function applyUpdate(update: PublishedBuild): void {
  if (isWeb && !getIsElectron()) {
    window.location.reload();
    return;
  }
  void openExternalUrl(update.url ?? RELEASES_URL);
}

function updateMessage(update: PublishedBuild): string {
  const web = isWeb && !getIsElectron();
  if (french())
    return web
      ? `La version ${describe(update)} est en ligne. Recharge la page pour l'utiliser.`
      : `La version ${describe(update)} est disponible. Télécharge-la puis installe-la par-dessus celle-ci.`;
  return web
    ? `Version ${describe(update)} is online. Reload the page to use it.`
    : `Version ${describe(update)} is available. Download it and install it over this one.`;
}

function actionLabel(web: boolean, fr: boolean, native: "download" | "update"): string {
  if (web) return fr ? "Recharger" : "Reload";
  if (native === "download") return fr ? "Télécharger" : "Download";
  return fr ? "Mettre à jour" : "Update";
}

/** Mounted once at the app root: one message per launch for each newer build. */
export function AppUpdatePrompt() {
  const enabled = useSettings((settings) => settings.notifyAppUpdates);
  const { update } = useAppUpdate();
  useEffect(() => {
    if (!enabled || !update || prompted.has(update.commit)) return;
    prompted.add(update.commit);
    const fr = french();
    const web = isWeb && !getIsElectron();
    void confirmDialog({
      title: fr ? "Mise à jour de Shaseo" : "Shaseo update",
      message: updateMessage(update),
      confirmLabel: actionLabel(web, fr, "download"),
      cancelLabel: fr ? "Plus tard" : "Later",
    }).then((confirmed) => {
      if (confirmed) applyUpdate(update);
      return confirmed;
    });
  }, [enabled, update]);
  return null;
}

/** Settings > About: this build, the published one, check and update. */
export function AppUpdateSettings() {
  const { settings, updateSettings } = useAppSettings();
  const { own, query, update } = useAppUpdate();
  const fr = french();
  const { refetch } = query;
  const check = useCallback(() => void refetch(), [refetch]);
  const install = useCallback(() => {
    if (update) applyUpdate(update);
  }, [update]);
  const changeNotify = useCallback(
    (notifyAppUpdates: boolean) => void updateSettings({ notifyAppUpdates }),
    [updateSettings],
  );
  if (!own) return null;

  let status: string;
  if (query.isFetching) status = fr ? "Vérification…" : "Checking…";
  else if (query.isError)
    status = fr ? "Impossible de vérifier pour l'instant." : "Could not check right now.";
  else if (update) status = updateMessage(update);
  else if (query.isSuccess) status = fr ? "Cette appli est à jour." : "This app is up to date.";
  else status = "";
  const hint = `${fr ? "Cette appli" : "This app"} : ${describe(own)}${status ? `\n${status}` : ""}`;
  const web = isWeb && !getIsElectron();
  const updateLabel = actionLabel(web, fr, "update");

  return (
    <SettingsSection title={fr ? "Mises à jour de Shaseo" : "Shaseo updates"}>
      <SettingsCard>
        <SettingsRow label={fr ? "Version de l'appli" : "App version"} hint={hint}>
          <View style={styles.actions}>
            <Button variant="outline" onPress={check} disabled={query.isFetching}>
              {fr ? "Vérifier" : "Check"}
            </Button>
            {update ? (
              <Button variant="default" onPress={install}>
                {updateLabel}
              </Button>
            ) : null}
          </View>
        </SettingsRow>
        <SettingsSwitch
          label={fr ? "Prévenir à l'ouverture" : "Tell me when the app opens"}
          hint={
            fr
              ? "Affiche un message quand une version plus récente de Shaseo est publiée."
              : "Show a message when a newer Shaseo build is published."
          }
          value={settings.notifyAppUpdates}
          onValueChange={changeNotify}
        />
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", gap: theme.spacing[2] },
}));
