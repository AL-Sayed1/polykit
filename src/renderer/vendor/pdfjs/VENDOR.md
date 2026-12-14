# Vendored: pdf.js

Generated, do not edit. Copied from the `pdfjs-dist` legacy build.

Build command: `node scripts/vendor/build-editor.js`

The app CSP allows neither `eval` nor WebAssembly: open documents with `{ isEvalSupported: false, useWasm: false }` and point `wasmUrl`, `cMapUrl` and `standardFontDataUrl` at this folder. The worker needs `worker-src 'self'`.

## Packages

| Name | Version | License | Source |
| --- | --- | --- | --- |
| pdfjs-dist | 6.5.438 | Apache-2.0 | https://www.npmjs.com/package/pdfjs-dist/v/6.5.438 |

Bundled data keeps its own licenses next to the files (Foxit and Liberation fonts, JBIG2 and OpenJPEG decoders).

## Outputs (sha256)

A trailing `/` marks a folder digest (see `folderDigest` in the build script).

| File | sha256 |
| --- | --- |
| LICENSE | 0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594 |
| pdf.min.mjs | 522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42 |
| pdf.worker.min.mjs | b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31 |
| wasm/jbig2_nowasm_fallback.js | 70150223396487e1ccfef7eac61fc780074ad7fcc9e843b702a8a3bc23107494 |
| wasm/openjpeg_nowasm_fallback.js | 2855f1590e7fd7abbbf204cd13a5c09d30c92fe2c9313fb72b64aa763fe8b4f3 |
| wasm/LICENSE_JBIG2 | 9e66b7f1b934a28b37f3bc4dac97915de1674271e79a0a88182a18ed9731b4d1 |
| wasm/LICENSE_OPENJPEG | a6af136f3e15038a666b61f376612a07d9a4e48cb7c01adbf3e33b3f14ab49b6 |
| wasm/LICENSE_PDFJS_JBIG2 | aad3cce09842e00e9e11ad5e8fef8cc02fbc3a3768fe2f007443b9cee37aaee5 |
| wasm/LICENSE_PDFJS_OPENJPEG | 717fc62da03292dbb4dd0c8280bd4ce7bb8550dcf31d772bc93455fb50313425 |
| cmaps/ | ae4bef88bbcb3a95df3346971650dbcde37a9939725d8f9997a50ff2bd148a56 |
| standard_fonts/ | f47ad944158218603c36f16611e1d7abd3632720dfa58318194427612058156a |
