'use strict';

// The installer file is: compiled stub + 7z archive + 16-byte trailer
// (archive length, 64-bit little-endian, then the magic). src/Payload.cs reads it back.

const fs = require('node:fs');
const path = require('node:path');

const MAGIC_TRAILER = 'PKIT7Z01';

function computeDirSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += computeDirSizeBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

function compressArgs(sourceDir, archivePath) {
  return ['a', '-t7z', '-mx=7', '-mmt=on', '-bd', archivePath, path.join(sourceDir, '*')];
}

function buildTrailer(archiveBytes) {
  const trailer = Buffer.alloc(16);
  trailer.writeBigUInt64LE(BigInt(archiveBytes), 0);
  trailer.write(MAGIC_TRAILER, 8, 'ascii');
  return trailer;
}

function appendFileStreamed(dstFd, srcPath) {
  const srcFd = fs.openSync(srcPath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(srcFd, buf, 0, buf.length, null)) > 0) {
      fs.writeSync(dstFd, buf, 0, bytesRead);
    }
  } finally {
    fs.closeSync(srcFd);
  }
}

function assembleInstaller({ stubPath, archivePath, outPath }) {
  const trailer = buildTrailer(fs.statSync(archivePath).size);
  const outFd = fs.openSync(outPath, 'w');
  try {
    appendFileStreamed(outFd, stubPath);
    appendFileStreamed(outFd, archivePath);
    fs.writeSync(outFd, trailer, 0, trailer.length);
  } finally {
    fs.closeSync(outFd);
  }
}

module.exports = { MAGIC_TRAILER, computeDirSizeBytes, compressArgs, buildTrailer, assembleInstaller };
