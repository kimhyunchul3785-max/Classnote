import UIKit
import UserNotifications
import WebKit

/// 선생님 iPhone·iPad의 제출 알림. 선생님 웹(web/push.mjs)이 cnPush로 부르고 결과는 window.onCnPush로 돌려준다.
/// 앱이 열려 있을 때는 웹 화면이 새 제출을 직접 알리므로 배너를 띄우지 않는다(Reminders.willPresent).
@MainActor
final class TeacherPush: NSObject, WKScriptMessageHandler {
    static let shared = TeacherPush()
    private weak var web: WKWebView?

    static func attach(to web: WKWebView) {
        shared.web = web
        let scripts = web.configuration.userContentController
        scripts.add(shared, name: "cnPush")
        scripts.addUserScript(WKUserScript(source: """
        window.cnPush = {platform: () => 'ios', request: ask => window.webkit.messageHandlers.cnPush.postMessage(ask ? 'ask' : 'quiet'),
          forget: () => window.webkit.messageHandlers.cnPush.postMessage('forget')};
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == API.host, let order = message.body as? String else { return }
        if order == "forget" { UIApplication.shared.unregisterForRemoteNotifications(); return }
        Task {
            let center = UNUserNotificationCenter.current()
            var status = await center.notificationSettings().authorizationStatus
            if status == .notDetermined && order == "ask" {
                _ = try? await center.requestAuthorization(options: [.alert, .sound])
                status = await center.notificationSettings().authorizationStatus
            }
            switch status {
            case .authorized, .provisional, .ephemeral: UIApplication.shared.registerForRemoteNotifications()   // → AppDelegate
            case .denied: answer("denied")
            default: answer("unset")
            }
        }
    }

    func registered(_ token: Data) { answer("ok", token.map { String(format: "%02x", $0) }.joined()) }
    func failed() { answer("unavailable") }

    private func answer(_ state: String, _ token: String = "") {
        guard let web, web.url?.host == API.host else { return }
        web.evaluateJavaScript("window.onCnPush && window.onCnPush({state: '\(state)', token: '\(token)'})")
    }
}

/// 푸시 등록 결과는 UIApplicationDelegate로만 온다.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        TeacherPush.shared.registered(deviceToken)
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        TeacherPush.shared.failed()
    }
}
