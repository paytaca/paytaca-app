import UIKit
import Capacitor

// Adopts the UIKit scene-based life cycle (required since the iOS 26 SDK).
// UIKit builds the window from UISceneStoryboardFile (Base.lproj/Main.storyboard),
// so `window` is assigned by UIKit; only URL/activity routing lives here.
enum PaytacaLaunch {
    // Set once per scene connection from the cold-start URL/activity. Cleared by
    // NativeApp.consumeLaunchUrl() so a stale Capacitor lastURL is never replayed.
    static var pendingURL: String?
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    private var appDelegate: AppDelegate? {
        UIApplication.shared.delegate as? AppDelegate
    }

    // Cold-start URL/activity contexts arrive in willConnectTo, before Capacitor's
    // plugins have registered their notification observers, so hold them until the
    // scene is active and flush once.
    private var pendingURLContexts: [UIOpenURLContext] = []
    private var pendingUserActivities: [NSUserActivity] = []
    private var didFlushPendingEvents = false

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        pendingURLContexts = Array(connectionOptions.urlContexts)
        pendingUserActivities = connectionOptions.userActivities.filter {
            $0.activityType == NSUserActivityTypeBrowsingWeb
        }
        // Always assign, including nil, so a normal launch does not consume a URL
        // left over from a previous scene.
        PaytacaLaunch.pendingURL = connectionOptions.urlContexts.first?.url.absoluteString
        if PaytacaLaunch.pendingURL == nil {
            PaytacaLaunch.pendingURL = pendingUserActivities.first?.webpageURL?.absoluteString
        }
    }

    func sceneWillResignActive(_ scene: UIScene) {
        // SECURITY: cover sensitive content in the app switcher.
        appDelegate?.showPrivacyOverlay()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        appDelegate?.hidePrivacyOverlay()

        guard !didFlushPendingEvents else { return }
        didFlushPendingEvents = true

        let urlContexts = pendingURLContexts
        let userActivities = pendingUserActivities
        pendingURLContexts = []
        pendingUserActivities = []

        for context in urlContexts {
            forward(url: context.url)
        }
        for userActivity in userActivities {
            forward(userActivity: userActivity)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            forward(url: context.url)
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        forward(userActivity: userActivity)
    }

    private func forward(url: URL) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    private func forward(userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(
            UIApplication.shared,
            continue: userActivity,
            restorationHandler: { _ in }
        )
    }
}
