package com.paytaca.app.plugins;

import com.getcapacitor.JSObject;
//import com.getcapacitor.NativePlugin;
import android.content.Intent;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeApp")
public class DeepLinkHelperPlugin extends Plugin {
  private static boolean freshLaunch = false;

  public static void setFreshLaunch(boolean fresh) {
    freshLaunch = fresh;
  }

  @PluginMethod()
  public void consumeLaunchUrl(PluginCall call) {
    JSObject ret = new JSObject();
    Intent intent = bridge.getActivity().getIntent();
    if (intent == null) {
      call.resolve(ret);
      return;
    }
    boolean deliver = freshLaunch;
    freshLaunch = false;
    boolean launchedFromHistory =
      (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
    String url = intent.getDataString();
    intent.setData(null);
    if (deliver && !launchedFromHistory && url != null) {
      ret.put("url", url);
    }
    call.resolve(ret);
  }

  @PluginMethod()
  public void finishActivity(PluginCall call) {
    bridge.getActivity().finishAfterTransition();
  }

  @PluginMethod()
  public void returnActivity(PluginCall call) {
    Intent intent = new Intent(bridge.getActivity().getCallingActivity().toString());
    intent.setFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    bridge.getContext().startActivity(intent);
  }
}
