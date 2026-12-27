// The reference pictures of every surface in tests-web/look-surfaces, as tests/surface-pictures.spec.ts takes them.
// Only runs with W07_BASELINE=1, after `npm run build:web`:
//   W07_BASELINE=1 npx playwright test -c playwright.web.config.ts tests-web/surface-pictures.spec.ts --trace off --output <folder>
import { surfacePictures } from "../tests/helpers/pictures";

await surfacePictures("tests-web/look-surfaces");
