import { useCallback, useEffect, useRef, useState } from "react";
import { useRpc } from "@getpaseo/plugin/client";
import {
  seal,
  connectorChallenge,
  manageBitwarden,
  type bitwardenAction,
  type vaultState,
} from "@getpaseo/plugin/shaseo/connectors";
import type { z } from "zod";
import { SettingsCard, SettingsRow, SettingsInput } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
const empty = () => ({ server: "bitwarden.com", clientId: "", clientSecret: "", password: "" });
export function BitwardenSettings({ hostId, active }: { hostId: string; active: boolean }) {
  const challenge = useRpc(connectorChallenge),
    manage = useRpc(manageBitwarden);
  const fields = useRef(empty());
  const [snapshot, setSnapshot] = useState<z.infer<typeof vaultState>>();
  const [busy, setBusy] = useState(false),
    [revision, reset] = useState(0),
    [message, error] = useState("");
  const sequence = useRef(0);
  const send = useCallback(
    async (action: z.infer<typeof bitwardenAction>) => {
      const ticket = ++sequence.current;
      const read = action.kind === "status";
      if (!read) {
        setBusy(true);
        error("");
      }
      try {
        const key = await challenge({ hostId });
        const result = await manage({ hostId, sealed: seal(key.value, action) });
        if (ticket !== sequence.current) return;
        if (result.ok) setSnapshot(result.value);
        else error("Bitwarden could not complete this action. Check the vault before retrying.");
      } catch {
        if (ticket === sequence.current) error("Bitwarden unavailable. Check your connection.");
      } finally {
        if (!read) {
          fields.current = empty();
          reset((n) => n + 1);
          setBusy(false);
        }
      }
    },
    [hostId, challenge, manage],
  );
  useEffect(() => {
    if (!active || busy) return;
    const refresh = () => void send({ kind: "status" });
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [send, active, busy]);
  const server = useCallback((v: string) => {
    fields.current.server = v;
  }, []);
  const clientId = useCallback((v: string) => {
    fields.current.clientId = v;
  }, []);
  const clientSecret = useCallback((v: string) => {
    fields.current.clientSecret = v;
  }, []);
  const password = useCallback((v: string) => {
    fields.current.password = v;
  }, []);
  const login = useCallback(() => send({ kind: "login", ...fields.current }), [send]);
  const unlock = useCallback(
    () => send({ kind: "unlock", password: fields.current.password }),
    [send],
  );
  const lock = useCallback(() => send({ kind: "lock" }), [send]);
  const disconnect = useCallback(() => send({ kind: "disconnect" }), [send]);
  const approve = useCallback(
    () => snapshot?.plan && send({ kind: "approve", id: snapshot.plan.id }),
    [send, snapshot],
  );
  const reject = useCallback(() => send({ kind: "reject" }), [send]);
  if (!active) return null;
  return (
    <SettingsCard key={revision}>
      <SettingsRow label="Bitwarden" hint={snapshot?.state ?? "Loading…"} />
      {message ? <Alert variant="error" description={message} /> : null}
      {snapshot?.requested ? (
        <Alert variant="info" description="An agent needs Bitwarden. Unlock and ask it to retry." />
      ) : null}
      {snapshot?.state === "disconnected" ? (
        <>
          <SettingsInput
            label="Server"
            initialValue="bitwarden.com"
            onChangeText={server}
            disabled={busy}
          />
          <SettingsInput
            label="Client ID"
            initialValue=""
            onChangeText={clientId}
            secureTextEntry
            disabled={busy}
          />
          <SettingsInput
            label="Client secret"
            initialValue=""
            onChangeText={clientSecret}
            secureTextEntry
            disabled={busy}
          />
          <Button onPress={login} disabled={busy}>
            Connect Bitwarden
          </Button>
        </>
      ) : null}
      {snapshot?.state === "locked" ? (
        <>
          <SettingsInput
            label="Master password"
            initialValue=""
            onChangeText={password}
            secureTextEntry
            disabled={busy}
          />
          <Button onPress={unlock} disabled={busy}>
            Unlock
          </Button>
          <Button variant="outline" onPress={disconnect} disabled={busy}>
            Disconnect
          </Button>
        </>
      ) : null}
      {snapshot?.state === "unlocked" ? (
        <SettingsRow label="Stays unlocked across restarts">
          <Button onPress={lock}>Lock now</Button>
        </SettingsRow>
      ) : null}
      {snapshot?.plan ? (
        <>
          <SettingsRow label="Review folder moves" hint={snapshot.plan.summary} />
          <Button onPress={approve} disabled={busy}>
            Confirm moves
          </Button>
          <Button variant="outline" onPress={reject} disabled={busy}>
            Reject
          </Button>
        </>
      ) : null}
    </SettingsCard>
  );
}
