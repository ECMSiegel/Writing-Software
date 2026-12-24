/** Two whole pages shown in place of the app (card O14). Neither touches any storage. */
import { LogoMark } from "../components/LogoMark";

function Page({ title, body, button, onPress }: { title: string; body: string; button: string; onPress(): void }) {
  return (
    <main className="library" aria-label={title}>
      <div className="stack gap-5">
        <div className="brand" role="img" aria-label="Writing Software"><LogoMark /></div>
        <h1 className="panel-title">{title}</h1>
        <div className="dialog-body">{body}</div>
        <div className="cluster gap-4">
          <button type="button" className="primary" onClick={onPress}>{button}</button>
        </div>
      </div>
    </main>
  );
}

export const PrivateWindowPage = ({ onContinue }: { onContinue(): void }) => (
  <Page
    title="This is a private window"
    body="Private windows forget everything when closed. Open Writing Software in a normal window to keep your writing."
    button="Continue here"
    onPress={onContinue}
  />
);

export const BlockedStoragePage = () => (
  <Page
    title="Writing Software cannot use this browser's storage"
    body="Site data is blocked or unavailable in this browser. Allow cookies and site data for this site, then reload the page."
    button="Reload"
    onPress={() => location.reload()}
  />
);
