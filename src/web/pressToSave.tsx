/** The second press the share sheet asks for, when making the file outlasted the first. A dialog, so it stands over
 *  whatever is open and waits for an answer: the press's own, or `closed`. */
import { createRoot } from "react-dom/client";
import { ModalFrame } from "../app/ProjectDialogs";

export const pressToSave = <T,>(name: string, press: () => Promise<T>, closed: T) => new Promise<T>((resolve) => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const end = (answer: T | Promise<T>) => {
    // Not from inside the press that the root is still handling.
    setTimeout(() => {
      root.unmount();
      host.remove();
    });
    resolve(answer);
  };
  root.render(
    <ModalFrame title="Your file is ready" onCancel={() => end(closed)}>
      <p className="dialog-body">{name}</p>
      <div className="dialog-actions cluster gap-4">
        <button type="button" className="primary" onClick={() => end(press())}>Save</button>
      </div>
    </ModalFrame>,
  );
});
