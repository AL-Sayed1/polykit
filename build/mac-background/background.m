// Loaded by PolyKit before anything else runs. The copy that quitting leaves in the background (src/main/background.js)
// must be a background app from its first moment: one that hides from the Dock a moment later leaves a second icon among
// the Dock's recent apps. Info.plist can say that only for every start, so this says it for this one.
//
// It stands between PolyKit and Electron's framework (install.js) instead of being a program of its own, because macOS
// ties the permission for notifications and the Keychain to the app's own program.
#import <Foundation/Foundation.h>
#include <string.h>

__attribute__((constructor)) static void start(int argc, char **argv) {
  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--background")) continue;
    CFMutableDictionaryRef info = (CFMutableDictionaryRef)CFBundleGetInfoDictionary(CFBundleGetMainBundle());
    if (info) CFDictionarySetValue(info, CFSTR("LSUIElement"), kCFBooleanTrue);
    return;
  }
}
