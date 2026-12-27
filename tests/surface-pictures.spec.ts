// The reference pictures of every surface in tests/look-surfaces: 2560 x 1415 in Black & White and 1440 x 900 in
// Color, light and dark. Only runs with W07_BASELINE=1 (the other runs skip every case):
//   W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/surface-pictures.spec.ts --trace off --output <folder>
import { surfacePictures } from "./helpers/pictures";

await surfacePictures("tests/look-surfaces");
