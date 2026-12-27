import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Options } from "../support/desktop";
import { hostedTransport } from "../support/hosted";
import { isolateMedia } from "./silentMedia";

export async function installLive(page: Page, settings: Options) {
  if (settings.realPeer) {
    if (!hostedTransport) throw new Error("Real WebRTC needs the isolated hosted runner");
    await page.addInitScript(isolateMedia);
  } else {
    await page.addInitScript({
      content: `${readFileSync("tests/native/live.mjs", "utf8")}\ninstallLiveFixture();`,
    });
  }
  await page.addInitScript(
    ({ options, jpeg }) => {
      const storage = sessionStorage;
      let camera = false;
      let attempt = 0;
      let session = 0;
      let origin = 0;
      let last = -1;
      let images: Uint8Array[] = [];
      let video = false;
      const original = window.conversation;
      const speak = window.simulateLive;
      window.simulateLive = async (phase) => {
        const response = await speak(phase);
        if (options.missingTranscript) return { output: response.output };
        return response;
      };
      window.conversation = (cmd, args) => {
        if (cmd === "live_offer") {
          camera = false;
          attempt = 0;
          session = args.id ?? 0;
          video = !!args.camera;
        }
        if (cmd === "stop_live_input")
          storage.setItem("micStops", String(Number(storage.getItem("micStops")) + 1));
        if (cmd === "start_recording") {
          origin = performance.now();
          camera = false;
          storage.setItem("liveDevice", Reflect.get(args, "deviceId") ?? "default");
        }
        if (
          ["stop_live_input", "cancel_recording", "clear_session", "end_conversation"].includes(cmd)
        ) {
          camera = false;
          storage.setItem("recordCamera", "false");
        }
        if (
          cmd === "request_camera_permission" ||
          cmd === "camera_access" ||
          cmd === "camera_frame"
        ) {
          const current =
            args.id === session && args.recordingId === Number(storage.getItem("micStarts"));
          if (cmd === "request_camera_permission")
            return Promise.resolve(current && video && args.confirmed ? "ready" : "unavailable");
          const seq = args.attempt;
          if (!seq || !current || !video) return Promise.reject("Invalid camera call");
          if (cmd === "camera_access") {
            if (seq < attempt || (seq === attempt && args.confirmed)) return Promise.resolve(false);
            attempt = seq;
            camera = !!args.confirmed && storage.getItem("cameraAccess") === "yes";
            last = -1;
            const custom: string[] = JSON.parse(storage.getItem("liveFrames") ?? "[]");
            images = (custom.length ? custom : [jpeg]).map((data) =>
              Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
            );
            storage.setItem("recordCamera", String(camera));
            return Promise.resolve(camera);
          }
          if (seq !== attempt || !camera || storage.getItem("cameraAccess") === "lost") {
            return Promise.reject("error.cameraUnavailable");
          }
          const tick = Math.max(0, Math.floor(((performance.now() - origin) * 60) / 1000));
          if (tick === last || storage.getItem("freezeCamera"))
            return Promise.resolve(new ArrayBuffer(0));
          last = tick;
          const image = images[tick % images.length];
          if (!image) throw new Error("Missing camera fixture");
          const packet = new ArrayBuffer(4 + image.length);
          new DataView(packet).setUint32(0, Math.round((tick * 1000) / 60), true);
          new Uint8Array(packet, 4).set(image);
          return Promise.resolve(packet);
        }
        return original(cmd, args);
      };
    },
    { options: settings, jpeg: readFileSync("src-tauri/src/camera/gray.jpg", "base64") },
  );
}
