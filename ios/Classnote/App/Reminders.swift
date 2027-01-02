import Foundation
import UIKit
import UserNotifications

/// 수업·마감 알림을 iPhone에 예약한다. 서버 푸시가 아니므로 마지막으로 받은 일정으로 만든다.
@MainActor
final class Reminders: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Reminders()
    private let center = UNUserNotificationCenter.current()
    private let defaults = UserDefaults.standard
    private var plan: [JSON] = []
    private var waiting: String?
    /// 알림을 눌렀을 때 열 탭. 앱이 켜지기 전에 눌렀으면 연결되는 대로 전달한다.
    var open: ((String) -> Void)? { didSet { if let tab = waiting, let open { waiting = nil; open(tab) } } }

    override init() { super.init(); center.delegate = self }

    var enabled: Bool { !defaults.bool(forKey: "remindersOff") }

    func update(_ next: [JSON]) {
        plan = next
        schedule()
    }
    func clear() {
        plan = []
        center.removeAllPendingNotificationRequests()
        center.removeAllDeliveredNotifications()
    }
    /// 처음 한 번만 시스템 권한 창이 뜬다.
    func ask() {
        guard enabled else { return }
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            if granted { Task { @MainActor in Reminders.shared.schedule() } }
        }
    }
    func turn(on: Bool) async {
        defaults.set(!on, forKey: "remindersOff")
        schedule()
        guard on else { return }
        let granted = (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
        if !granted, let settings = URL(string: UIApplication.openSettingsURLString) { await UIApplication.shared.open(settings) }
    }

    private func schedule() {
        center.removeAllPendingNotificationRequests()
        guard enabled else { return }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Seoul") ?? .current
        for row in plan {
            let at = row["at"].string
            guard at.count >= 16, let year = Int(at.prefix(4)), let month = Int(at.dropFirst(5).prefix(2)), let day = Int(at.dropFirst(8).prefix(2)),
                  let hour = Int(at.dropFirst(11).prefix(2)), let minute = Int(at.dropFirst(14).prefix(2)) else { continue }
            let content = UNMutableNotificationContent()
            content.title = row["title"].string
            content.body = row["text"].string
            content.sound = .default
            content.userInfo = ["tab": row["tab"].string]
            let when = DateComponents(calendar: calendar, timeZone: calendar.timeZone, year: year, month: month, day: day, hour: hour, minute: minute)
            center.add(UNNotificationRequest(identifier: row["id"].string, content: content,
                                             trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)))
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        // 제출 푸시는 열려 있는 선생님 화면이 직접 보여 준다.
        completionHandler(notification.request.trigger is UNPushNotificationTrigger ? [] : [.banner, .sound])
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let tab = response.notification.request.content.userInfo["tab"] as? String ?? "today"
        Task { @MainActor in
            if let open = Reminders.shared.open { open(tab) } else { Reminders.shared.waiting = tab }
        }
        completionHandler()
    }
}
