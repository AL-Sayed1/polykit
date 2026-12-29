#include <CoreFoundation/CoreFoundation.h>
#include <dlfcn.h>
#include <mach-o/dyld.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int main(int argc, char *argv[]) {
  CFMutableDictionaryRef info = (CFMutableDictionaryRef)CFBundleGetInfoDictionary(CFBundleGetMainBundle());
  if (info) CFDictionarySetValue(info, CFSTR("LSUIElement"), kCFBooleanTrue);
  char exe[4096]; uint32_t size = sizeof exe;
  if (_NSGetExecutablePath(exe, &size)) return 1;
  char *slash = strrchr(exe, '/'); if (!slash) return 1; *slash = 0;
  char lib[4400]; snprintf(lib, sizeof lib, "%s/../Frameworks/Electron Framework.framework/Electron Framework", exe);
  void *framework = dlopen(lib, RTLD_LAZY | RTLD_LOCAL | RTLD_FIRST);
  int (*run)(int, char **) = framework ? (int (*)(int, char **))dlsym(framework, "ElectronMain") : NULL;
  if (!run) { fprintf(stderr, "%s\n", dlerror()); return 1; }
  return run(argc, argv);
}
