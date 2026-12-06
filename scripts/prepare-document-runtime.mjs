import { cp, mkdir, readFile } from "node:fs/promises";
const { version } = JSON.parse(await readFile(new URL("../node_modules/pdfjs-dist/package.json", import.meta.url), "utf8"));
const destination = new URL(`../public/document-runtime/${version}/`, import.meta.url);
await mkdir(destination, { recursive: true });
for (const name of ["build/pdf.min.mjs", "build/pdf.worker.min.mjs", "cmaps", "standard_fonts", "wasm", "iccs"]) {
  await cp(new URL(`../node_modules/pdfjs-dist/${name}`, import.meta.url), new URL(name.split("/").pop(), destination), { recursive: true });
}

// Book lookups use exactly the same scoped panel stylesheet as the installed extension.
const { default: JSZip } = await import("jszip");
const { writeFile } = await import("node:fs/promises");
const extension = await JSZip.loadAsync(await readFile(new URL("../public/downloads/context-reader-chrome.zip", import.meta.url)));
const bookRuntime = new URL("../public/book-runtime/", import.meta.url);
await mkdir(bookRuntime, { recursive: true });
await writeFile(new URL("panel.css", bookRuntime), await extension.file("panel.css").async("nodebuffer"));
