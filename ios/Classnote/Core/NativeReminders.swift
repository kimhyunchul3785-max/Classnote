import Foundation

/// 휴대폰이 스스로 띄우는 알림 목록. Android NativeReminders.java와 같은 규칙:
/// 앞으로 7일 안의 수업·클리닉 1시간 전, 끝내지 않은 과제의 마감 전 저녁 6시.
public enum NativeReminders {
    static let days = 7, limit = 50

    public static func plan(_ state: JSON, _ studentId: String, _ at: String) -> [JSON] {
        guard let full = try? NativeData.kstDateTime(at), NativeData.byId(state, "students", studentId) != nil else { return [] }
        let clock = String(full.prefix(16)), today = String(clock.prefix(10)), last = NativeData.addDays(today, days)
        var list: [JSON] = []
        func add(_ id: String, _ when: String, _ title: String, _ text: String, _ tab: String) {
            if when <= clock || String(when.prefix(10)) > last { return }
            list.append(["id": .string(id), "at": .string(when), "title": .string(title), "text": .string(text), "tab": .string(tab)])
        }
        for o in NativeData.occurrences(state, today, last, studentId) where !o["cancelled"].bool {
            let start = o["start"].string
            add("lesson:" + o["lessonId"].string + ":" + o["originalDate"].string, hourBefore(o["date"].string, start),
                "1시간 뒤 수업이 있어요", start + " " + o["title"].string + " · " + o["place"].string, "schedule")
        }
        for booking in NativeData.bookings(state, studentId) where booking["status"].string != "cancelled" {
            guard let slot = NativeData.byId(state, "slots", booking["slotId"].string) else { continue }
            let start = slot["start"].string, waiting = booking["status"].string == "confirmed" ? "" : " · 확정 대기"
            add("clinic:" + booking["id"].string, hourBefore(slot["date"].string, start),
                "1시간 뒤 클리닉이 있어요", start + " " + slot["place"].string + waiting, "clinic")
        }
        for task in NativeData.assignments(state, studentId) where task["kind"].string != "exam" {
            let id = task["id"].string
            if NativeData.record(state, id, studentId)?["completed"].bool ?? false { continue }
            let due = task["due"].string, day = String(due.prefix(10)), time = String(due.dropFirst(11).prefix(5))
            // 밤 8시 이후 마감은 그날 저녁에, 그보다 이른 마감은 전날 저녁에 알린다.
            let when = (time >= "20:00" ? day : NativeData.addDays(day, -1)) + "T18:00"
            let month = Int(day.dropFirst(5).prefix(2)) ?? 0, date = Int(day.suffix(2)) ?? 0
            add("task:" + id, when, "과제 마감이 가까워요", task["title"].string + " · \(month)월 \(date)일 \(time)까지", "tasks")
        }
        let sorted = NativeData.stableSorted(list) { a, b in
            let l = a["at"].string + a["id"].string, r = b["at"].string + b["id"].string
            return l == r ? 0 : (l < r ? -1 : 1)
        }
        return Array(sorted.prefix(limit))
    }

    private static func hourBefore(_ date: String, _ start: String) -> String {
        let hour = (Int(start.prefix(2)) ?? 0) - 1, minutes = String(start.dropFirst(2).prefix(3))
        let day = hour < 0 ? NativeData.addDays(date, -1) : date, h = hour < 0 ? 23 : hour
        return day + "T" + (h < 10 ? "0" : "") + String(h) + minutes
    }
}
