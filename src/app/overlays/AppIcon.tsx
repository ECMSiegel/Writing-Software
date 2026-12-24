import { useEffect, useRef } from "react";
import iconUrl from "../../../src-tauri/icons/128x128@2x.png?url";
import { dockIconAction, tintIcon } from "../../looks/iconTint";
import { setDockIcon } from "../../native/appicon";
import { appIcon } from "../../settings/defs/appIcon";
import { useSetting } from "../../settings/store";
import { capabilities } from "../../web/capabilities";
import { defineOverlay } from "../overlays";

/** Draws the bundled icon, tints it, and returns PNG bytes. */
async function tintedPng(variant: Parameters<typeof tintIcon>[1]): Promise<Uint8Array> {
  const image = new Image();
  image.src = iconUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("No canvas");
  g.drawImage(image, 0, 0);
  const frame = g.getImageData(0, 0, canvas.width, canvas.height);
  frame.data.set(tintIcon(frame.data, variant));
  g.putImageData(frame, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("Could not make the icon image");
  return new Uint8Array(await blob.arrayBuffer());
}

function AppIcon() {
  const [variant] = useSetting(appIcon);
  const tintedThisSession = useRef(false);
  const latestSend = useRef(0);
  useEffect(() => {
    // "nothing" at launch with Default: the Dock keeps the icon the app started with.
    const action = dockIconAction(tintedThisSession.current, variant);
    if (action === "nothing") return;
    tintedThisSession.current = action === "tint";
    // Only the newest send is applied, so a quick change cannot leave an older icon on the Dock.
    const send = ++latestSend.current;
    void tintedPng(action === "tint" ? variant : "default")
      .then((png) => (send === latestSend.current ? setDockIcon(png) : undefined))
      .catch(() => {});
  }, [variant]);
  return null;
}

defineOverlay({ id: "appIcon", render: () => (capabilities.dockIcon() ? <AppIcon /> : null) });
