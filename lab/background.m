#import <Foundation/Foundation.h>
#include <string.h>
__attribute__((constructor)) static void polykitBackground(int argc, char **argv) {
  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--background")) continue;
    CFMutableDictionaryRef info = (CFMutableDictionaryRef)CFBundleGetInfoDictionary(CFBundleGetMainBundle());
    if (info) CFDictionarySetValue(info, CFSTR("LSUIElement"), kCFBooleanTrue);
    return;
  }
}
