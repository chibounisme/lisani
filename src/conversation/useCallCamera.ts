import { useState } from "react";
import type { ConversationClient } from "./api";

type Choice = {
  client: ConversationClient;
  state: "pending" | "on" | "unavailable";
};

export function useCallCamera(client?: ConversationClient) {
  const [choice, setChoice] = useState<Choice>();
  const state = choice?.client === client ? choice?.state : undefined;
  const enabled = state === "on";
  const pending = state === "pending";

  async function toggle() {
    if (!client?.cameraAvailable || pending) return;
    const request: Choice = { client, state: "pending" };
    setChoice(request);
    const on = await client.setCamera(!enabled).catch(() => false);
    // A late permission result belongs only to the call that requested it.
    setChoice((current) => {
      if (current !== request) return current;
      if (on) return { client, state: "on" };
      return enabled ? undefined : { client, state: "unavailable" };
    });
  }

  return {
    available: client?.cameraAvailable,
    enabled,
    pending,
    unavailable: state === "unavailable",
    toggle,
  };
}
