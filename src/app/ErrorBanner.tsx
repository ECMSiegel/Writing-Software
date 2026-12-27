import { AlertCircle, X } from "lucide-react";
import type { SaveStatus } from "../save-queue";

export type ErrorBannerProps = {
  error: string;
  status: SaveStatus;
  mirrorError: string;
  run: (action: () => Promise<void>) => Promise<void>;
  saveAll: (all: boolean) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  dismiss: () => void;
};

export function ErrorBanner({
  error,
  status,
  mirrorError,
  run,
  saveAll,
  refreshLibrary,
  dismiss,
}: ErrorBannerProps) {
  return (
    <div className="error-banner" role="alert">
      <AlertCircle size={16} />
      <span>
        {error ||
          (status.state === "error" ? status.message : mirrorError)}
      </span>
      <button
        onClick={() =>
          void run(async () => {
            await saveAll(true);
            await refreshLibrary();
          })
        }
      >
        Retry
      </button>
      <button aria-label="Dismiss error" onClick={dismiss}>
        <X size={16} />
      </button>
    </div>
  );
}
