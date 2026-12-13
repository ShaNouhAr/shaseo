import { DiffPresentationSettings } from "@/shaseo/diff/preferences"; // SHASEO(structural-diff)
import { DiffPreviewSettings } from "@/shaseo/diff/preview"; // SHASEO(structural-diff)
import { ShaseoEditorPreferences } from "@/shaseo/editor/settings/device";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useAppSettings } from "@/hooks/use-settings";

export function EditorSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const handleChange = useCallback(
    (vimKeybindings: boolean) => void updateSettings({ vimKeybindings }),
    [updateSettings],
  );
  // SHASEO(editor): preserve Paseo's immediate Vim switch; owned explicit-save
  // preferences never resubmit a stale value for this independent control.
  return (
    <>
      <SettingsSection title={t("settings.editor.title")}>
        <SettingsCard>
          <SettingsRow
            label={t("settings.editor.vimKeybindings")}
            hint={t("settings.editor.vimHint")}
          >
            <Switch
              value={settings.vimKeybindings}
              onValueChange={handleChange}
              accessibilityLabel={t("settings.editor.vimKeybindings")}
              testID="vim-keybindings-toggle"
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
      <ShaseoEditorPreferences />
      <DiffPresentationSettings />
      <DiffPreviewSettings />
      {/* SHASEO(structural-diff) */}
    </>
  );
}
