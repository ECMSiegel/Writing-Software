import { useEffect, useRef, useState } from "react";
import { openInPreview, WEB_PRINT_EVENT, type WebPrintRequest } from "../../native/shell";
import { DialogResult, ModalFrame } from "../ProjectDialogs";
import { defineOverlay } from "../overlays";

// The browser's own File > Print would print the app's window, not the writing, so both send the writer to the file.
const REFUSED = "Your browser would not print this page. Download the PDF and print that file.";
const NO_VIEWER = "Your browser does not show PDFs. Download this one and print that file.";

// The web version's print preview: the PDF in a frame, which the browser prints. When it cannot, the line below says
// so and the same button gives the file instead.
function WebPrint() {
  const [asked, setAsked] = useState<WebPrintRequest | null>(null);
  const [address, setAddress] = useState("");
  const [cannot, setCannot] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const show = (event: Event) => {
      setCannot("");
      setAsked((event as CustomEvent<WebPrintRequest>).detail);
    };
    window.addEventListener(WEB_PRINT_EVENT, show);
    return () => window.removeEventListener(WEB_PRINT_EVENT, show);
  }, []);

  useEffect(() => {
    if (!asked) return;
    // Without a viewer a frame would stay blank and could download the file by itself, under a name nobody knows.
    if (navigator.pdfViewerEnabled === false) return setCannot(NO_VIEWER);
    const url = URL.createObjectURL(new Blob([new Uint8Array(asked.bytes)], { type: "application/pdf" }));
    setAddress(url);
    return () => {
      URL.revokeObjectURL(url);
      setAddress("");
    };
  }, [asked]);

  if (!asked) return null;
  const print = () => {
    // An iPad (only Apple's touch browsers have `standalone`): iPadOS keeps its own Print in the share sheet, and
    // prints no more than the first page of a PDF in a frame.
    const file = new File([new Uint8Array(asked.bytes)], asked.name, { type: "application/pdf" });
    if ("standalone" in navigator && matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      return void navigator.share({ files: [file] }).catch((e: Error) => e.name === "AbortError" || setCannot(REFUSED));
    }
    try {
      frame.current!.contentWindow!.print();
    } catch {
      setCannot(REFUSED);
    }
  };
  const download = () => void openInPreview(asked.bytes, asked.name).catch((e: Error) => setCannot(e.message));
  return (
    <ModalFrame title="Print preview" size="preview" onCancel={() => setAsked(null)}
      aside={<button type="button" className="primary" onClick={cannot ? download : print}>{cannot ? "Download" : "Print"}</button>}>
      {/* A frame of its own for each PDF: a new address in the same frame would be a step for the browser's Back. */}
      {address && <iframe key={address} ref={frame} className="fill-box" title={asked.name} src={address} />}
      <DialogResult text={cannot} />
    </ModalFrame>
  );
}

// The compile-time test that picks the web home (storeHomes/home.ts), so no other build holds any of this.
if (import.meta.env.VITE_FOLIO_HOME === "web") defineOverlay({ id: "webPrint", render: () => <WebPrint /> });
