// macOS only. Two window settings Electron cannot reach for its `type: 'panel'` windows (desktop Kip, his panel and
// the colour picker). Built by scripts/build-mac-native.js, loaded by src/main/macPanel.js.
#import <AppKit/AppKit.h>
#import <objc/message.h>
#include <node_api.h>

// adopt(nativeWindowHandle, stationary) -> true when the window no longer activates the app on a click.
static napi_value Adopt(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  void *data = NULL;
  size_t length = 0;
  bool stationary = false;
  bool done = false;
  napi_value result;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) == napi_ok && argc == 2 &&
      napi_get_buffer_info(env, argv[0], &data, &length) == napi_ok && length == sizeof(void *) &&
      napi_get_value_bool(env, argv[1], &stationary) == napi_ok) {
    NSView *view = *(__unsafe_unretained NSView **)data;
    NSWindow *window = view.window;

    // AppKit reads NSWindowStyleMaskNonactivatingPanel only when a panel is created, and Electron adds it later
    // (electron/electron#53889), so a click would activate PolyKit and switch to its Space. This private setter is
    // the one AppKit itself uses; a macOS that drops it simply leaves the old behaviour.
    SEL prevent = NSSelectorFromString(@"_setPreventsActivation:");
    if ([window respondsToSelector:prevent]) {
      ((void (*)(id, SEL, BOOL))objc_msgSend)(window, prevent, YES);
      done = true;
    }

    // Stationary: stays put, fully opaque, while the user moves between Spaces or opens Mission Control.
    if (window && stationary) {
      NSWindowCollectionBehavior behavior = window.collectionBehavior;
      behavior &= ~(NSWindowCollectionBehaviorManaged | NSWindowCollectionBehaviorTransient |
                    NSWindowCollectionBehaviorParticipatesInCycle);
      window.collectionBehavior = behavior | NSWindowCollectionBehaviorStationary | NSWindowCollectionBehaviorIgnoresCycle;
    }
  }

  napi_get_boolean(env, done, &result);
  return result;
}

NAPI_MODULE_INIT() {
  napi_value adopt;
  napi_create_function(env, "adopt", NAPI_AUTO_LENGTH, Adopt, NULL, &adopt);
  napi_set_named_property(env, exports, "adopt", adopt);
  return exports;
}
