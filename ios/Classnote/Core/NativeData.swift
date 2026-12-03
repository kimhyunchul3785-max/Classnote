import Foundation

/// Student projections of the shared API state. A line-by-line port of android/.../NativeData.java
/// (which mirrors lib/domain.mjs). Calendar strings use Korean civil time (UTC+9, no DST).
public enum NativeData {
    public struct DateError: Error, CustomStringConvertible {
        public let description: String
    }

    // MARK: Civil dates (proleptic Gregorian, day 0 = 1970-01-01)

    static func daysFromCivil(_ y0: Int, _ m: Int, _ d: Int) -> Int {
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let mp = (m + 9) % 12
        let doy = (153 * mp + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146097 + doe - 719468
    }

    static func civilFromDays(_ z0: Int) -> (Int, Int, Int) {
        let z = z0 + 719468
        let era = (z >= 0 ? z : z - 146096) / 146097
        let doe = z - era * 146097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let d = doy - (153 * mp + 2) / 5 + 1
        let m = mp < 10 ? mp + 3 : mp - 9
        return (yoe + era * 400 + (m <= 2 ? 1 : 0), m, d)
    }

    static func isLeap(_ y: Int) -> Bool { (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 }
    static func monthDays(_ y: Int, _ m: Int) -> Int {
        [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
    }

    private static func digits(_ s: Substring) -> Int? {
        guard !s.isEmpty, s.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
        return Int(s)
    }

    /// Strict "yyyy-MM-dd" → day number. Throws like the Java version on bad input.
    public static func dayNumber(_ date: String) throws -> Int {
        let parts = date.split(separator: "-", omittingEmptySubsequences: false)
        guard date.count == 10, parts.count == 3, parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
              let y = digits(parts[0]), let m = digits(parts[1]), let d = digits(parts[2]),
              (1...12).contains(m), d >= 1, d <= monthDays(y, m) else {
            throw DateError(description: "날짜를 확인해 주세요.")
        }
        return daysFromCivil(y, m, d)
    }

    static func day(_ date: String) -> Int { (try? dayNumber(date)) ?? 0 }

    public static func dateText(_ day: Int) -> String {
        let (y, m, d) = civilFromDays(day)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    /// Korean civil time for an instant, "yyyy-MM-dd'T'HH:mm".
    public static func kst(_ instant: Date) -> String {
        let minutes = Int((instant.timeIntervalSince1970 / 60).rounded(.down)) + 9 * 60
        let dayIndex = Int((Double(minutes) / 1440).rounded(.down))
        let within = minutes - dayIndex * 1440
        return dateText(dayIndex) + String(format: "T%02d:%02d", within / 60, within % 60)
    }

    /// Overridable clock for tests and screenshots.
    nonisolated(unsafe) public static var clock: () -> Date = { Date() }

    public static func now() -> String { kst(clock()) }
    public static func today() -> String { String(now().prefix(10)) }

    private static let isoTime = try! NSRegularExpression(
        pattern: "^(\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d+))?)?(Z|[+-]\\d{2}:?\\d{2})?)?$")

    /// Supports local/date-only, ISO UTC and offset timestamps. Comparison precision is one minute.
    public static func kstDateTime(_ value: String?) throws -> String {
        guard let value, !value.isEmpty else { return now() }
        let ns = value as NSString
        guard let m = isoTime.firstMatch(in: value, range: NSRange(location: 0, length: ns.length)) else {
            throw DateError(description: "날짜와 시간을 확인해 주세요.")
        }
        func group(_ i: Int) -> String? {
            let r = m.range(at: i)
            return r.location == NSNotFound ? nil : ns.substring(with: r)
        }
        let dayN = try dayNumber(group(1)!)
        let hour = Int(group(2) ?? "0") ?? 0, minute = Int(group(3) ?? "0") ?? 0, second = Int(group(4) ?? "0") ?? 0
        if hour > 23 || minute > 59 || second > 59 { throw DateError(description: "시간을 확인해 주세요.") }
        var offsetMinutes = 9 * 60
        if let offset = group(6) {
            if offset == "Z" { offsetMinutes = 0 } else {
                let numbers = offset.dropFirst().replacingOccurrences(of: ":", with: "")
                let oh = Int(numbers.prefix(2)) ?? 0, om = Int(numbers.dropFirst(2)) ?? 0
                if oh > 23 || om > 59 { throw DateError(description: "시간대를 확인해 주세요.") }
                offsetMinutes = (offset.hasPrefix("-") ? -1 : 1) * (60 * oh + om)
            }
        }
        let instantMinutes = dayN * 1440 + hour * 60 + minute - offsetMinutes
        return kst(Date(timeIntervalSince1970: Double(instantMinutes) * 60))
    }

    static func clockOrNow(_ at: String) -> String { (try? kstDateTime(at)) ?? now() }

    public static func daysBetween(_ from: String, _ to: String) -> Int { day(to) - day(from) }
    public static func addDays(_ date: String, _ days: Int) -> String { dateText(day(date) + days) }

    public static func shiftMonth(_ month: String, _ delta: Int) -> String {
        let y = Int(month.prefix(4)) ?? 1970, m = Int(month.dropFirst(5).prefix(2)) ?? 1
        let t = y * 12 + (m - 1) + delta
        let yy = Int((Double(t) / 12).rounded(.down))
        return String(format: "%04d-%02d", yy, t - yy * 12 + 1)
    }
    public static func addMonths(_ month: String, _ months: Int) -> String { shiftMonth(month, months) }

    /// 0 = Monday … 6 = Sunday.
    public static func weekdayIndex(_ date: String) -> Int { ((day(date) + 3) % 7 + 7) % 7 }

    public static func weekStart(_ date: String) -> String { dateText(day(date) - weekdayIndex(date)) }

    public static let weekdays = ["월", "화", "수", "목", "금", "토", "일"]

    public static func dateLabel(_ date: String) -> String {
        let (_, m, d) = civilFromDays(day(date))
        return "\(m)월 \(d)일 (\(weekdays[weekdayIndex(date)]))"
    }

    public static func monthLabel(_ month: String) -> String {
        let (y, m, _) = civilFromDays(day(month + "-01"))
        return "\(y)년 \(m)월"
    }

    public static func monthEnd(_ month: String) -> String { dateText(day(shiftMonth(month, 1) + "-01") - 1) }

    public static func num(_ value: Double) -> String {
        if value.isNaN || value.isInfinite { return "—" }
        if value == value.rounded(), abs(value) < 9.0e15 { return String(Int64(value)) }
        let text = "\(value)"
        if !text.contains("e") { return text }
        var fixed = String(format: "%.15f", value)
        while fixed.hasSuffix("0") { fixed.removeLast() }
        if fixed.hasSuffix(".") { fixed.removeLast() }
        return fixed
    }

    static func round1(_ value: Double) -> Double {
        ((value + Double.ulpOfOne) * 10.0 + 0.5).rounded(.down) / 10.0
    }

    static func koreanOrder(_ a: String, _ b: String) -> ComparisonResult {
        a.compare(b, locale: Locale(identifier: "ko"))
    }

    // MARK: Rows

    public static func rows(_ state: JSON, _ collection: String) -> [JSON] { state.rows(collection) }

    public static func student(_ state: JSON) -> JSON? {
        let first = state["students"][0]
        return first.isObject ? first : nil
    }

    public static func byId(_ state: JSON, _ collection: String, _ id: String) -> JSON? {
        if id.isEmpty { return nil }
        return rows(state, collection).first { $0["id"].string == id }
    }

    public static func record(_ state: JSON, _ assignmentId: String, _ studentId: String) -> JSON? {
        rows(state, "records").first { $0["assignmentId"].string == assignmentId && $0["studentId"].string == studentId }
    }

    public static func appliesTo(_ entity: JSON?, _ student: JSON?) -> Bool {
        guard let entity, let student else { return false }
        let studentId = student["id"].string
        if entity["targetType"].string == "student" { return studentId == entity["targetId"].string }
        if entity["targetType"].string != "class" { return false }
        if case .array(let members) = entity["studentIds"] {
            return members.contains { $0.string == studentId }
        }
        return student["className"].string == entity["targetId"].string
    }

    public static func assignments(_ state: JSON, _ studentId: String) -> [JSON] {
        guard let learner = byId(state, "students", studentId) else { return [] }
        let recorded = Set(rows(state, "records").filter { $0["studentId"].string == studentId }.map { $0["assignmentId"].string })
        return rows(state, "assignments").filter { appliesTo($0, learner) || recorded.contains($0["id"].string) }
    }

    // MARK: Lessons

    static func occurrence(_ lesson: JSON, _ original: String) -> JSON {
        let replacement = lesson["overrides"][original]
        var result: JSON = ["lessonId": .string(lesson["id"].string)]
        for key in ["title", "targetType", "targetId"] { result[key] = .string(lesson[key].string) }
        result["originalDate"] = .string(original)
        for key in ["date", "start", "end", "place"] {
            var value = replacement.isObject ? replacement[key].string : ""
            if value.isEmpty { value = key == "date" ? original : lesson[key].string }
            result[key] = .string(value)
        }
        result["cancelled"] = .bool(replacement.isObject && replacement["cancelled"].bool)
        return result
    }

    static func byTime(_ a: JSON, _ b: JSON) -> Int {
        let ad = a["date"].string, bd = b["date"].string
        if ad != bd { return ad < bd ? -1 : 1 }
        let ast = a["start"].string, bst = b["start"].string
        if ast != bst { return ast < bst ? -1 : 1 }
        switch koreanOrder(a["title"].string, b["title"].string) {
        case .orderedAscending: return -1
        case .orderedDescending: return 1
        default: return 0
        }
    }

    /// Stable sort, as in Java's Collections.sort and JS Array#sort.
    public static func stableSorted(_ list: [JSON], _ compare: (JSON, JSON) -> Int) -> [JSON] {
        list.enumerated().sorted { l, r in
            let c = compare(l.element, r.element)
            return c != 0 ? c < 0 : l.offset < r.offset
        }.map { $0.element }
    }

    static func firstInRange(_ first: Int, _ lower: Int, _ weekly: Bool) -> Int {
        if !weekly || first >= lower { return first }
        return first + ((lower - first + 6) / 7) * 7
    }

    static func lastRegularDay(_ lesson: JSON, _ first: Int) -> Int {
        if !lesson["weekly"].bool { return first }
        let until = lesson["until"].string
        return until.isEmpty ? Int.max : day(until)
    }

    static func overrideKeys(_ lesson: JSON) -> [String] { lesson["overrides"].object.map { Array($0.keys) } ?? [] }
    static func hasOverride(_ lesson: JSON, _ date: String) -> Bool { lesson["overrides"][date].isObject }

    public static func occurrences(_ state: JSON, _ from: String, _ to: String, _ studentId: String) -> [JSON] {
        let lower = day(from), upper = day(to)
        let learner = byId(state, "students", studentId)
        var result: [JSON] = []
        for lesson in rows(state, "lessons") {
            if !studentId.isEmpty && !appliesTo(lesson, learner) { continue }
            let first = day(lesson["date"].string)
            let last = min(upper, lastRegularDay(lesson, first))
            var n = firstInRange(first, lower, lesson["weekly"].bool)
            while n >= lower && n <= last {
                let date = dateText(n)
                if !hasOverride(lesson, date) { result.append(occurrence(lesson, date)) }
                n += 7
            }
            for key in overrideKeys(lesson) {
                let moved = occurrence(lesson, key)
                let effective = moved["date"].string
                if effective >= from && effective <= to { result.append(moved) }
            }
        }
        return stableSorted(result, byTime)
    }

    static func earlierFuture(_ best: JSON?, _ candidate: JSON, _ clock: String) -> JSON? {
        let start = candidate["date"].string + "T" + candidate["start"].string
        if candidate["cancelled"].bool || start < clock { return best }
        guard let best else { return candidate }
        return byTime(candidate, best) < 0 ? candidate : best
    }

    public static func nextLesson(_ state: JSON, _ studentId: String, _ at: String) -> JSON? {
        let clock = clockOrNow(at)
        let lower = day(String(clock.prefix(10)))
        let learner = byId(state, "students", studentId)
        var best: JSON?
        for lesson in rows(state, "lessons") {
            if !studentId.isEmpty && !appliesTo(lesson, learner) { continue }
            for key in overrideKeys(lesson) { best = earlierFuture(best, occurrence(lesson, key), clock) }
            let first = day(lesson["date"].string), last = lastRegularDay(lesson, first)
            var n = firstInRange(first, lower, lesson["weekly"].bool)
            while n >= lower && n <= last {
                let date = dateText(n)
                if (date + "T" + lesson["start"].string) < clock || hasOverride(lesson, date) { n += 7; continue }
                best = earlierFuture(best, occurrence(lesson, date), clock)
                break
            }
        }
        return best
    }

    // MARK: Reports

    public static func report(_ state: JSON, _ studentId: String, _ month: String, _ at: String) -> JSON {
        let clock = clockOrNow(at)
        let included = stableSorted(assignments(state, studentId).filter { $0["due"].string.hasPrefix(month + "-") }) { a, b in
            let ad = a["due"].string, bd = b["due"].string
            if ad != bd { return ad < bd ? -1 : 1 }
            switch koreanOrder(a["title"].string, b["title"].string) {
            case .orderedAscending: return -1
            case .orderedDescending: return 1
            default: return 0
            }
        }
        var items: [JSON] = [], missing: [JSON] = []
        var scoreCount = 0, dueCount = 0, completedCount = 0
        var scoreSum = 0.0
        for task in included {
            let row = record(state, task["id"].string, studentId)
            let passed = task["due"].string <= clock
            let completed = row?["completed"].bool ?? false
            var score: Double?
            if let row, row["published"].bool, let raw = row["score"].double {
                let s = raw / (task["maxScore"].double ?? .nan) * 100.0
                score = s
                scoreSum += s
                scoreCount += 1
            }
            let item: JSON = [
                "assignment": task, "record": row.json, "score100": score.map { JSON.number($0) } ?? .null,
                "duePassed": .bool(passed), "completed": .bool(completed),
            ]
            items.append(item)
            if passed && task["kind"].string != "exam" {
                dueCount += 1
                if completed { completedCount += 1 } else { missing.append(item) }
            }
        }
        return [
            "average": scoreCount == 0 ? .null : .number(round1(scoreSum / Double(scoreCount))),
            "completionRate": dueCount == 0 ? .null : .number(round1(Double(completedCount) / Double(dueCount) * 100)),
            "completedCount": .number(Double(completedCount)),
            "dueCount": .number(Double(dueCount)),
            "items": .array(items),
            "missing": .array(missing),
        ]
    }

    static func summaryText(_ r: JSON, _ previous: Double?) -> String {
        let due = r["dueCount"].int, done = r["completedCount"].int
        let first = due == 0 ? "아직 마감된 과제는 없고"
            : done == due ? "마감된 과제 \(due)개를 모두 끝냈고"
            : done == 0 ? "마감된 과제 \(due)개를 아직 끝내지 못했고"
            : "마감된 과제 \(due)개 중 \(done)개를 끝냈고"
        let second: String
        if let avg = r["average"].double {
            if let previous {
                let d = round1(avg - previous)
                second = d > 0 ? "평균은 지난달보다 \(num(d))점 올랐어요."
                    : d < 0 ? "평균은 지난달보다 \(num(round1(-d)))점 내려갔어요." : "평균은 지난달과 같아요."
            } else {
                second = "평균은 \(num(avg))점이에요."
            }
        } else {
            second = "공개된 점수는 아직 없어요."
        }
        return first + ", " + second
    }

    /// Read-only monthly extras for the student report; mirrors monthly() in lib/domain.mjs.
    public static func monthly(_ state: JSON, _ studentId: String, _ month: String, _ at: String) -> JSON {
        let clock = clockOrNow(at)
        let current = report(state, studentId, month, at)
        var trend: [JSON] = []
        var previous: Double?
        for back in stride(from: 3, through: 0, by: -1) {
            let m = shiftMonth(month, -back)
            let value = (back == 0 ? current : report(state, studentId, m, at))["average"].double
            if back == 1 { previous = value }
            trend.append(["month": .string(m), "average": value.map { JSON.number($0) } ?? .null])
        }
        let items = current["items"].array
        var firstOpen: JSON?
        var openCount = 0
        for item in items where !item["duePassed"].bool && !item["completed"].bool {
            if firstOpen == nil { firstOpen = item }
            openCount += 1
        }
        var kinds = JSON.emptyObject
        for kind in ["online", "paper", "exam"] {
            var total = 0, due = 0, completed = 0, scored = 0
            var sum = 0.0
            var next: JSON = .null
            for item in items {
                let task = item["assignment"]
                if task["kind"].string != kind { continue }
                total += 1
                if item["duePassed"].bool {
                    due += 1
                    if item["completed"].bool { completed += 1 }
                } else if next.isNull {
                    next = ["title": .string(task["title"].string), "due": .string(task["due"].string)]
                }
                if let s = item["score100"].double { scored += 1; sum += s }
            }
            kinds[kind] = [
                "total": .number(Double(total)), "due": .number(Double(due)), "completed": .number(Double(completed)),
                "scored": .number(Double(scored)), "average": scored == 0 ? .null : .number(round1(sum / Double(scored))),
                "next": next,
            ]
        }
        let to = monthEnd(month)
        var held = 0, past = 0, changed = 0, cancelled = 0
        var dates: [JSON] = []
        var seen = Set<String>()
        for event in occurrences(state, month + "-01", to, studentId) {
            if event["cancelled"].bool { cancelled += 1; continue }
            held += 1
            if (event["date"].string + "T" + event["start"].string) <= clock { past += 1 }
            if let lesson = byId(state, "lessons", event["lessonId"].string), hasOverride(lesson, event["originalDate"].string) {
                changed += 1
            }
            if seen.insert(event["date"].string).inserted { dates.append(.string(event["date"].string)) }
        }
        var active = 0, confirmed = 0, pending = 0
        var noted: JSON?, notedSlot: JSON?
        for booking in bookings(state, studentId) {
            guard let slot = byId(state, "slots", booking["slotId"].string) else { continue }
            let status = booking["status"].string
            if slot["date"].string.hasPrefix(month + "-") && status != "cancelled" {
                active += 1
                if status == "confirmed" { confirmed += 1 }
                if status == "pending" { pending += 1 }
            }
            if !booking["comment"].string.isEmpty && slot["date"].string <= to {
                let key = slot["date"].string + slot["start"].string
                if noted == nil || key > (notedSlot!["date"].string + notedSlot!["start"].string) {
                    noted = booking; notedSlot = slot
                }
            }
        }
        var comment: JSON = .null
        if let noted, let notedSlot {
            comment = ["text": .string(noted["comment"].string), "date": .string(notedSlot["date"].string)]
        }
        return [
            "summary": .string(summaryText(current, previous)),
            "previousAverage": previous.map { JSON.number($0) } ?? .null,
            "trend": .array(trend),
            "kinds": kinds,
            "remaining": [
                "count": .number(Double(openCount)),
                "next": firstOpen.map { JSON.string($0["assignment"]["due"].string) } ?? .null,
            ],
            "lessons": [
                "total": .number(Double(held)), "past": .number(Double(past)), "changed": .number(Double(changed)),
                "cancelled": .number(Double(cancelled)), "dates": .array(dates),
            ],
            "clinic": [
                "total": .number(Double(active)), "confirmed": .number(Double(confirmed)),
                "pending": .number(Double(pending)), "comment": comment,
            ],
        ]
    }

    // MARK: Clinic

    public static func bookings(_ state: JSON, _ studentId: String) -> [JSON] {
        rows(state, "bookings").filter { $0["studentId"].string == studentId }
    }

    public static func availableSlots(_ state: JSON, _ studentId: String, _ at: String, _ excludeSlotId: String?) -> [JSON] {
        let clock = clockOrNow(at)
        let reserved = Set(bookings(state, studentId).filter { $0["status"].string != "cancelled" }.map { $0["slotId"].string })
        let open = rows(state, "slots").filter { slot in
            let id = slot["id"].string
            return id != excludeSlotId && !reserved.contains(id) && slot["remaining"].int > 0
                && (slot["date"].string + "T" + slot["start"].string) > clock
        }
        return stableSorted(open, byTime)
    }
}
