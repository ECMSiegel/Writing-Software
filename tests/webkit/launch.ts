import { webkit } from "@playwright/test";
import { fileURLToPath } from "node:url";

// macOS offers a small Writing Tools button beside a few lines of selected text, and once it has done so it can keep
// hold of the page: WebKit then never says that the page has closed, and the test runs into its time limit (HANG1).
// So the test browser is told to offer it only from 100000 lines on. That is an argument of this one process: nothing
// is written into the Mac's settings, and the Mac app is not touched. A script passes it, because Playwright refuses
// an argument that has a value.
export const webkitLaunch = () => process.platform !== "darwin" ? {} : {
  executablePath: fileURLToPath(new URL("./launch.sh", import.meta.url)),
  env: { ...process.env, PW_WEBKIT: webkit.executablePath() },
};
