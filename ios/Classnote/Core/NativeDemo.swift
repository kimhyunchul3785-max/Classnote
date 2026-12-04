import Foundation

/// A single local example student. Demo data is never sent to the school API.
/// Port of android/.../NativeDemo.java (seed + mutate); storage lives in the app layer.
public enum NativeDemo {
    public struct Failure: Error, CustomStringConvertible {
        public let description: String
        init(_ message: String) { description = message }
    }

    static func relative(_ value: String, _ base: String, _ today: String) -> String {
        if value.count < 10 { return value }
        let datePart = String(value.prefix(10))
        return NativeData.addDays(today, NativeData.daysBetween(base, datePart)) + value.dropFirst(10)
    }

    public static func utc(_ value: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"
        return f.string(from: value)
    }

    /// KST "yyyy-MM-dd'T'HH:mm" → UTC ISO string.
    static func utcFromKst(_ local: String) -> String? {
        guard let d = try? NativeData.dayNumber(String(local.prefix(10))), local.count >= 16,
              let h = Int(local.dropFirst(11).prefix(2)), let m = Int(local.dropFirst(14).prefix(2)) else { return nil }
        let minutes: Int = d * 1440 + h * 60 + m - 540
        let seconds: Double = Double(minutes) * 60
        return utc(Date(timeIntervalSince1970: seconds))
    }

    /// The fixture has the same moving calendar dates as the web demo, including a report on the first of a month.
    public static func seed(_ fixture: JSON, today: String) -> JSON {
        let base = fixture["reference"].string
        let monthStart = String(today.prefix(7)) + "-01"
        var state = fixture["state"]
        state["lessons"] = .array(state.rows("lessons").map { lesson in
            var l = lesson
            l["date"] = .string(relative(lesson["date"].string, base, today))
            l["until"] = .string(relative(lesson["until"].string, base, today))
            return l
        })
        state["slots"] = .array(state.rows("slots").map { slot in
            var s = slot
            s["date"] = .string(relative(slot["date"].string, base, today))
            s["changeUntil"] = .string(relative(slot["changeUntil"].string, base, today))
            return s
        })
        state["assignments"] = .array(state.rows("assignments").map { task in
            var t = task
            let due = task["due"].string
            var rebased = relative(due, base, today)
            let sourceDay = String(due.prefix(10))
            if sourceDay < String(base.prefix(7)) + "-01" {
                rebased = NativeData.addDays(monthStart, -1) + due.dropFirst(10)
            } else if String(rebased.prefix(10)) < monthStart {
                rebased = monthStart + due.dropFirst(10)
            }
            t["due"] = .string(rebased)
            return t
        })
        let tasks = state
        state["records"] = .array(state.rows("records").map { row in
            var r = row
            if !row["submittedAt"].isNull, let task = NativeData.byId(tasks, "assignments", row["assignmentId"].string),
               let stamp = utcFromKst(task["due"].string) {
                r["submittedAt"] = .string(stamp)
            }
            return r
        })
        return state
    }

    private static func replace(_ state: inout JSON, _ collection: String, _ row: JSON) {
        let id = row["id"].string
        state[collection] = .array(state[collection].array.map { $0["id"].string == id ? row : $0 })
    }

    private static func find(_ state: JSON, _ collection: String, _ id: String, _ error: String) throws -> JSON {
        guard let row = NativeData.byId(state, collection, id) else { throw Failure(error) }
        return row
    }

    private static func adjust(_ slot: inout JSON, _ change: Int) {
        slot["reserved"] = .number(Double(slot["reserved"].int + change))
        slot["remaining"] = .number(Double(slot["capacity"].int - slot["reserved"].int))
    }

    public static func mutate(_ state: inout JSON, _ command: JSON, clock: String, timestamp: String,
                              newId: () -> String = { UUID().uuidString.lowercased() }) throws {
        guard let learner = NativeData.student(state) else { throw Failure("체험 학생을 찾을 수 없습니다.") }
        let studentId = learner["id"].string, type = command["type"].string
        if type == "record.submit" {
            let id = command["assignmentId"].string
            let text = command["text"].string.trimmingCharacters(in: .whitespacesAndNewlines)
            let task = try find(state, "assignments", id, "배정된 과제를 찾을 수 없습니다.")
            if task["kind"].string != "online" { throw Failure("앱 제출 과제만 제출할 수 있습니다.") }
            if text.isEmpty || text.utf16.count > 16000 { throw Failure("제출 내용을 1~16,000자로 입력해 주세요.") }
            if var row = NativeData.record(state, id, studentId) {
                row["completed"] = true; row["submission"] = .string(text); row["submittedAt"] = .string(timestamp)
                replace(&state, "records", row)
            } else {
                let row: JSON = ["id": .string(newId()), "studentId": .string(studentId), "assignmentId": .string(id),
                                 "score": .null, "published": false, "completed": true,
                                 "submission": .string(text), "submittedAt": .string(timestamp)]
                state.append(row, to: "records")
            }
            return
        }
        let create = type == "booking.create", move = type == "booking.move"
        if !create && !move && type != "booking.cancel" { throw Failure("이 작업은 학생 체험에서 지원하지 않습니다.") }
        var booking: JSON?, oldSlot: JSON?, destination: JSON?
        if !create {
            let b = try find(state, "bookings", command["bookingId"].string, "예약을 찾을 수 없습니다.")
            if b["studentId"].string != studentId { throw Failure("예약을 찾을 수 없습니다.") }
            if b["status"].string == "cancelled" { throw Failure("이미 취소된 예약입니다.") }
            let s = try find(state, "slots", b["slotId"].string, "기존 시간대를 찾을 수 없습니다.")
            if clock >= s["changeUntil"].string { throw Failure("변경 기한이 지났습니다. 선생님에게 문의해 주세요.") }
            booking = b; oldSlot = s
        }
        if create || move {
            let d = try find(state, "slots", command["slotId"].string, "클리닉을 찾을 수 없습니다.")
            if (d["date"].string + "T" + d["start"].string) <= clock { throw Failure("이미 시작한 클리닉입니다.") }
            for other in NativeData.bookings(state, studentId)
            where other["slotId"].string == d["id"].string && other["status"].string != "cancelled" {
                throw Failure("이미 신청한 시간대입니다.")
            }
            if d["remaining"].int <= 0 { throw Failure("신청이 마감된 시간대입니다.") }
            destination = d
        }
        // All checks precede the first edit, so a failed move never releases the original seat.
        if var s = oldSlot { adjust(&s, -1); replace(&state, "slots", s) }
        if var d = destination {
            // Re-read in case the destination equals the old slot (cannot happen, but stay consistent).
            d = NativeData.byId(state, "slots", d["id"].string) ?? d
            adjust(&d, 1); replace(&state, "slots", d)
        }
        if create {
            booking = ["id": .string(newId()), "studentId": .string(studentId), "createdAt": .string(timestamp), "comment": ""]
        }
        guard var b = booking else { return }
        if let d = destination { b["slotId"] = .string(d["id"].string); b["status"] = "pending" } else { b["status"] = "cancelled" }
        if !create { b["updatedAt"] = .string(timestamp) }
        if create { state.append(b, to: "bookings") } else { replace(&state, "bookings", b) }
    }
}
