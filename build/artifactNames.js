'use strict';

// Release files are named PolyKit-<version>-<OS>-<arch>.<ext>. macOS and Linux get the
// same shape from `artifactName` in package.json; Windows is assembled by our own script.

const windowsSetupName = (version) => `PolyKit-${version}-Windows-x64-Setup.exe`;

/** Installers an earlier build left in dist/, under the old and the current name. */
const WINDOWS_LEFTOVERS = [
  /^PolyKit Setup .+\.exe(\.blockmap)?$/i,
  /^PolyKit-.+-Windows-x64-Setup\.exe(\.blockmap)?$/i,
  /^latest\.yml$/,
  /^__uninstaller/i,
];

module.exports = { windowsSetupName, WINDOWS_LEFTOVERS };
