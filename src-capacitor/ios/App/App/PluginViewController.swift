import UIKit
import Capacitor

// Registers custom native plugins for Capacitor v6+.
// Main.storyboard should use this class instead of CAPBridgeViewController.
@objc(PluginViewController)
class PluginViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        // Custom plugins (local Swift files)
        bridge?.registerPluginInstance(SaveToGalleryPlugin())
        bridge?.registerPluginInstance(ScreenshotSecurityPlugin())
        bridge?.registerPluginInstance(AudioModePlugin())
        bridge?.registerPluginInstance(DeferredReferralPlugin())
        bridge?.registerPluginInstance(NativeAppPlugin())
        hideScrollEdgeEffects()
    }

    // iOS 26+ draws a Liquid Glass band (the top safe area's height) over the
    // web view's scroll view. It cannot be covered by page content or dimmers,
    // so translucent headers (chat, send success) leave a white halo on top.
    private func hideScrollEdgeEffects() {
        guard #available(iOS 26.0, *), let scrollView = webView?.scrollView else { return }

        scrollView.topEdgeEffect.isHidden = true
        scrollView.bottomEdgeEffect.isHidden = true
    }
}

