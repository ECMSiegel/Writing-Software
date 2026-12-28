import { useState } from "react";
import packageInfo from "../../package.json";
import { openExternal } from "../native/shell";
import { checkForUpdate, type UpdateResult } from "./check";
import { hasWhatsNew, showWhatsNew } from "../app/overlays/WhatsNew";
import { showWelcome } from "../app/overlays/Welcome";
import { capabilities } from "../web/capabilities";

export function UpdateBlock() {
  const [result, setResult] = useState<UpdateResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const runCheck = async () => {
    if (checking) return;
    setChecking(true);
    setOpenError(null);
    try { setResult(await checkForUpdate(packageInfo.version)); }
    finally { setChecking(false); }
  };
  const openDownload = async () => {
    if (result?.state !== "newer" || opening) return;
    setOpening(true);
    setOpenError(null);
    try { await openExternal(result.url); }
    catch (error) { setOpenError(error instanceof Error ? error.message : "Could not open the download page."); }
    finally { setOpening(false); }
  };

  return (
    <div className="settings-form stack gap-3">
      <div className="settings-field row gap-3">
        <span className="settings-label">Writing Software {packageInfo.version}</span>
        <div className="cluster gap-3">
          {capabilities.checkForUpdates() && (
            <button type="button" className="settings-button" disabled={checking} onClick={() => void runCheck()}>
              {checking ? "Checking…" : "Check for updates"}
            </button>
          )}
          {hasWhatsNew() && <button type="button" className="settings-button" onClick={showWhatsNew}>What's new</button>}
          {import.meta.env.VITE_FOLIO_HOME === "web" && <button type="button" className="settings-button" onClick={showWelcome}>About</button>}
          {capabilities.checkForUpdates() && !result && <p className="settings-status" role="status">Not checked yet</p>}
        </div>
      </div>
      {result?.state === "current" && <p className="settings-status" role="status">Writing Software is up to date ({packageInfo.version}).</p>}
      {result?.state === "error" && <p className="settings-status" role="status">{result.text}</p>}
      {result?.state === "newer" && (
        <div className="stack gap-3" aria-live="polite">
          <p className="settings-status" role="status">Writing Software {result.version} is available.</p>
          <details>
            <summary>What changed</summary>
            <div className="update-notes" style={{ whiteSpace: "pre-wrap" }}>{result.notes || "No release notes were provided."}</div>
          </details>
          <div className="settings-actions cluster gap-2">
            <button type="button" className="settings-button" disabled={opening} onClick={() => void openDownload()}>
              {opening ? "Opening…" : "Open the download page"}
            </button>
          </div>
        </div>
      )}
      {openError && <p className="settings-status" role="status">{openError}</p>}
    </div>
  );
}
