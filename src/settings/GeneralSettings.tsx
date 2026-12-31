import { Segmented } from "../components/Segmented";
import { type Appearance, type Palette, type Theme } from "../appearance";
import { lookSetsTheme, resolveLook } from "../looks/looks";
import { lookId } from "./defs/look";
import { tipped } from "./SettingRow";
import { useSetting } from "./store";
import { useDrive } from "../drive/useDrive";
import { allInDrive } from "../drive/words";

/** The web version's "Storage location": the sentence is read once at launch, and a sign-in can come after. */
function WebStorageWhere({ path }: { path: string | null }) {
  const state = useDrive()?.state;
  if (!state?.account) return <span>{path}</span>;
  return <span>{allInDrive(state) ? "Kept in this browser, and in your Google Drive." : "Kept in this browser."}</span>;
}

/** The Palette row's explanation (SETTING-TIPS.md, word for word). */
export const PALETTE_HELP =
  "Color gives each sidebar header its own icon colour and colours a few status marks and buttons. Plain keeps one accent colour throughout.";

// The blocks of Settings that are not plain registered settings: Appearance and Palette (stored
// together as one setting), and the storage location. Persistence stays with the caller.
export function ThemeSettings({
  appearance,
  onAppearance,
}: {
  appearance: Appearance;
  onAppearance: (appearance: Appearance) => void;
}) {
  // A look with one version (Paper, Sepia) sets light or dark itself: Theme is dimmed and does nothing.
  const [chosenLook] = useSetting(lookId);
  const look = resolveLook(chosenLook);
  const fixed = lookSetsTheme(look);
  return (
    <>
      <div className="settings-field settings-field--dimmed row gap-3" inert={fixed} aria-disabled={fixed || undefined}>
        <span className="settings-label">Appearance</span>
        <Segmented<Theme>
          label="Appearance"
          value={appearance.theme}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          onChange={(theme) => onAppearance({ ...appearance, theme })}
        />
      </div>
      {fixed && (
        <p className="settings-status" role="status">
          Set by the {look.name} look, which stays {look.base}. Choose Default, Night or High contrast to use Light, Dark or System.
        </p>
      )}
      <div className="settings-field row gap-3">
        {tipped(PALETTE_HELP, true, <span className="settings-label">Palette</span>)}
        <Segmented<Palette>
          label="Palette"
          value={appearance.palette}
          options={[
            { value: "plain", label: "Plain" },
            { value: "color", label: "Color" },
          ]}
          onChange={(palette) => onAppearance({ ...appearance, palette })}
        />
      </div>
    </>
  );
}

export function StorageSettings({
  storagePath,
  onShowPath,
}: {
  storagePath: string | null;
  onShowPath: (path: string) => void;
}) {
  return (
    <div className="settings-form stack gap-1">
      <div className="settings-field row gap-3">
        <span className="settings-label">Storage location</span>
        {/* A browser has no path to show, only a sentence, and a notice would wait until Settings is closed. */}
        {import.meta.env.VITE_FOLIO_HOME === "web" ? <WebStorageWhere path={storagePath} /> : (
          <button
            className="settings-button"
            title={storagePath ?? undefined}
            onClick={() => storagePath && onShowPath(storagePath)}
          >
            Show path
          </button>
        )}
      </div>
    </div>
  );
}
