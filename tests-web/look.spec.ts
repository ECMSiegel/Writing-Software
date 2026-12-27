import { loadSurfaces, lookTests } from "../tests/look-surfaces/types";

const surfaces = await loadSurfaces("tests-web/look-surfaces");
lookTests(surfaces);
