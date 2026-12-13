import { useRef, useState, useCallback } from "react";
import { useRpc } from "@getpaseo/plugin/client";
import { saveGoogleClient, seal, connectorChallenge } from "@getpaseo/plugin/shaseo/connectors";
import { SettingsCard, SettingsInput, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
export function GoogleRegistration({ hostId }: { hostId: string }) {
  const challenge = useRpc(connectorChallenge);
  const save = useRpc(saveGoogleClient);
  const json = useRef("");
  const [busy, setBusy] = useState(false);
  const [revision, reset] = useState(0);
  const [message, setMessage] = useState("Paste a Web client JSON for remote consent.");
  const change = useCallback((value: string) => {
    json.current = value;
  }, []);
  const submit = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await save({
        hostId,
        sealed: seal((await challenge({ hostId })).value, json.current),
      });
      setMessage(result.ok ? "Google client saved." : result.error.message);
    } catch {
      setMessage("Could not save this OAuth client.");
    } finally {
      json.current = "";
      reset((n) => n + 1);
      setBusy(false);
    }
  }, [busy, hostId, save, challenge]);
  return (
    <SettingsCard>
      <SettingsInput
        key={revision}
        label="Google OAuth client JSON"
        initialValue=""
        secureTextEntry
        disabled={busy}
        onChangeText={change}
      />
      <SettingsRow label="Google" hint={message}>
        <Button size="sm" disabled={busy} onPress={submit}>
          Save client
        </Button>
      </SettingsRow>
    </SettingsCard>
  );
}
