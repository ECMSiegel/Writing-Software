// The PDF reader's worker (PLAN part PV, D1). PDF.js's worker file starts itself when it is the top script
// of a worker, so this wrapper only lets the bundler turn it into a worker file of our own.
import "pdfjs-dist/legacy/build/pdf.worker.min.mjs";
