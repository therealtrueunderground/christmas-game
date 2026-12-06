import Capacitor
import UIKit

/// The game fills the whole screen. The home bar is hidden from the web side via SystemBars.
class GameViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkshopWindowPlugin())
    }

    override var prefersStatusBarHidden: Bool { true }

    // A swipe from a screen edge first shows the system bar instead of leaving the game mid-round.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
}

/// Same plugin as on Android: keeps the screen awake during a round.
@objc(WorkshopWindowPlugin)
class WorkshopWindowPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WorkshopWindowPlugin"
    let jsName = "WorkshopWindow"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "keepScreenOn", returnType: CAPPluginReturnPromise),
    ]

    @objc func keepScreenOn(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
            call.resolve()
        }
    }
}
