import SwiftUI

// Assignment and clinic screens for the current student (port of android WorkScreens).

enum Work {
    static func isExam(_ task: JSON) -> Bool { task["kind"].string == "exam" }
    static func done(_ record: JSON?) -> Bool { record?["completed"].bool ?? false }
    static func scored(_ record: JSON?) -> Bool {
        guard let record else { return false }
        return record["published"].bool && !record["score"].isNull
    }
    static func scoreLabel(_ task: JSON, _ record: JSON?) -> String {
        guard let record else { return "기록 없음" }
        if !scored(record) { return "미채점·점수 미공개" }
        // A published zero must remain visible and included in the report.
        return NativeData.num(record["score"].double ?? 0) + " / " + NativeData.num(task["maxScore"].double ?? 0) + "점"
    }
    static func status(_ task: JSON, _ record: JSON?, _ clock: String) -> String {
        let pastDue = task["due"].string <= clock
        if isExam(task) {
            if scored(record) { return "점수 공개" }
            if record != nil { return done(record) ? "응시" : pastDue ? "미응시" : "응시 전" }
            return pastDue ? "기록 없음" : "시험 예정"
        }
        if done(record) { return "완료" }
        return pastDue ? "미완료" : "마감 전"
    }
    static func future(_ slot: JSON, _ clock: String) -> Bool { slotStart(slot) > clock }
    static func changeable(_ slot: JSON, _ clock: String) -> Bool { future(slot, clock) && slot["changeUntil"].string > clock }
    static func slotKey(_ slot: JSON?) -> String { (slot.map { slotStart($0) + $0["id"].string }) ?? "" }
    static func bookingState(_ booking: JSON) -> String {
        switch booking["status"].string {
        case "confirmed": return "확정"
        case "cancelled": return "취소"
        default: return "확정 대기"
        }
    }
}

struct FilterBar: View {
    let options: [(String, String)]
    let selected: String
    let pick: (String) -> Void
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(options, id: \.0) { key, label in
                    Button(label) { pick(key) }
                        .buttonStyle(PillButtonStyle(primary: key == selected, compact: true))
                        .accessibilityAddTraits(key == selected ? [.isSelected] : [])
                }
            }
            .padding(1)
        }
        .padding(.bottom, 12)
    }
}

/// One rounded white row: title, up to two detail lines, a status pill and an optional chevron.
struct ListEntry: View {
    let title: String
    var secondary = ""
    var tertiary = ""
    let badge: String
    var strong = false
    var fill: Color = Palette.white
    var open: (() -> Void)?
    var body: some View {
        let row = HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                Text(title).strong(15).foregroundStyle(Palette.ink).multilineTextAlignment(.leading)
                if !secondary.isEmpty { Text(secondary).style(13).foregroundStyle(Palette.muted).padding(.top, 4).multilineTextAlignment(.leading) }
                if !tertiary.isEmpty { Text(tertiary).style(12).foregroundStyle(Palette.muted).padding(.top, 2).multilineTextAlignment(.leading) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Pill(label: badge, strong: strong)
            if open != nil { LineIcon(kind: .next).frame(width: 14, height: 14).foregroundStyle(Palette.muted).padding(.leading, 3) }
        }
        .padding(.leading, 18).padding(.trailing, 14).padding(.vertical, 14)
        .frame(maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(fill))
        if let open {
            Button(action: open) { row }.buttonStyle(PressStyle())
                .accessibilityLabel(Format.join([title, secondary, tertiary, badge, "상세 보기"]))
        } else {
            row.accessibilityElement(children: .combine)
        }
    }
}

/// Two columns on iPad, one on iPhone.
struct EntryGrid<Content: View>: View {
    @Environment(\.wide) private var wide
    @ViewBuilder let content: () -> Content
    var body: some View {
        LazyVGrid(columns: wide ? [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)] : [GridItem(.flexible())],
                  spacing: 8, content: content)
    }
}

struct TasksView: View {
    @EnvironmentObject var app: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ScreenHeader(title: "과제", subtitle: "제출할 과제와 시험 기록")
            if app.pending {
                EmptyCard(message: "본인 확인을 마치면 선생님이 배정한 과제를 볼 수 있어요.")
            } else {
                FilterBar(options: [("all", "전체"), ("todo", "할 과제"), ("done", "완료"), ("exams", "시험")],
                          selected: app.taskFilter) { app.taskFilter = $0 }
                if app.demo && ["all", "todo"].contains(app.taskFilter) {
                    ListEntry(title: "워크북 체험", secondary: "답을 내면 바로 채점되고 추가문항을 받아요", badge: "체험") { app.openDemoWorkbook() }
                        .padding(.bottom, 8)
                }
                list
            }
        }
    }

    @ViewBuilder private var list: some View {
        let records = Dictionary(NativeData.rows(app.state, "records").filter { $0["studentId"].string == app.studentId }
            .map { ($0["assignmentId"].string, $0) }, uniquingKeysWith: { _, b in b })
        let filter = app.taskFilter
        let tasks = NativeData.stableSorted(NativeData.assignments(app.state, app.studentId).filter { task in
            let record = records[task["id"].string]
            if filter == "todo" && (Work.isExam(task) || Work.done(record)) { return false }
            if filter == "done" && (Work.isExam(task) || !Work.done(record)) { return false }
            if filter == "exams" && !Work.isExam(task) { return false }
            return true
        }) { l, r in
            let a = Work.done(records[l["id"].string]), b = Work.done(records[r["id"].string])
            if a != b { return a ? 1 : -1 }
            let ld = l["due"].string, rd = r["due"].string
            return ld == rd ? 0 : (ld < rd ? -1 : 1)
        }
        if tasks.isEmpty {
            EmptyCard(message: "이 목록에 표시할 과제나 시험이 없어요.")
        } else {
            let clock = app.minute
            EntryGrid {
                ForEach(tasks, id: \.["id"].string) { task in
                    let id = task["id"].string, record = records[id]
                    ListEntry(title: task["title"].string,
                              secondary: Format.kind(task) + " · " + Format.dueLabel(task["due"].string) + " 마감",
                              tertiary: "점수  " + Work.scoreLabel(task, record),
                              badge: Work.status(task, record, clock),
                              strong: Work.done(record) || Work.scored(record)) { app.openTask(id) }
                }
            }
        }
    }
}

struct ClinicView: View {
    @EnvironmentObject var app: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ScreenHeader(title: "클리닉", subtitle: "상담 예약과 선생님 코멘트")
            if app.pending {
                EmptyCard(message: "본인 확인을 마치면 클리닉을 신청할 수 있어요.")
            } else {
                FilterBar(options: [("mine", "내 예약"), ("slots", "신청 시간대")], selected: app.showOpenSlots ? "slots" : "mine") {
                    app.showOpenSlots = $0 == "slots"
                }
                if app.showOpenSlots { openSlots } else { mine }
            }
        }
    }

    @ViewBuilder private var mine: some View {
        let clock = app.minute
        let slots = Dictionary(NativeData.rows(app.state, "slots").map { ($0["id"].string, $0) }, uniquingKeysWith: { a, _ in a })
        let all = NativeData.bookings(app.state, app.studentId).filter { slots[$0["slotId"].string] != nil }
        let key = { (b: JSON) in Work.slotKey(slots[b["slotId"].string]) }
        let upcoming = all.filter { Work.future(slots[$0["slotId"].string]!, clock) && $0["status"].string != "cancelled" }
            .sorted { key($0) < key($1) }
        let history = all.filter { !(Work.future(slots[$0["slotId"].string]!, clock) && $0["status"].string != "cancelled") }
            .sorted { key($0) > key($1) }
        SectionTitle(title: "다가오는 예약")
        if upcoming.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("신청한 클리닉이 없어요.").style(14).foregroundStyle(Palette.muted)
                Button("빈 시간 찾기") { app.showOpenSlots = true }.buttonStyle(PillButtonStyle())
            }
            .card()
        } else {
            bookingList(upcoming, slots)
        }
        if !history.isEmpty {
            SectionTitle(title: "지난 예약과 코멘트").padding(.top, 15)
            bookingList(history, slots)
        }
    }

    private func bookingList(_ list: [JSON], _ slots: [String: JSON]) -> some View {
        EntryGrid {
            ForEach(list, id: \.["id"].string) { b in
                let slot = slots[b["slotId"].string] ?? [:]
                let sub = Format.join(b["comment"].string.isEmpty ? "" : "선생님 코멘트",
                                      b["followupAssignmentId"].string.isEmpty ? "" : "후속 과제")
                ListEntry(title: Format.slotLabel(slot), secondary: slot["place"].string, tertiary: sub,
                          badge: Work.bookingState(b), strong: b["status"].string == "confirmed") { app.openBooking(b["id"].string) }
            }
        }
    }

    @ViewBuilder private var openSlots: some View {
        let clock = app.minute
        let mine = Dictionary(NativeData.bookings(app.state, app.studentId).filter { $0["status"].string != "cancelled" }
            .map { ($0["slotId"].string, $0) }, uniquingKeysWith: { a, _ in a })
        let future = NativeData.rows(app.state, "slots").filter { Work.future($0, clock) }.sorted { Work.slotKey($0) < Work.slotKey($1) }
        if future.isEmpty {
            EmptyCard(message: "개설된 클리닉 시간대가 없어요.")
        } else {
            EntryGrid {
                ForEach(future, id: \.["id"].string) { s in
                    let id = s["id"].string, booking = mine[id], remaining = s["remaining"].int
                    let open: (() -> Void)? = booking != nil ? { app.openBooking(booking!["id"].string) }
                        : remaining > 0 ? { app.sheet = .apply(id) } : nil
                    ListEntry(title: Format.slotLabel(s), secondary: s["place"].string + " · 정원 \(s["capacity"].int)명",
                              badge: booking != nil ? "내 예약" : remaining > 0 ? "잔여 \(remaining)석" : "마감",
                              strong: booking != nil, open: open)
                }
            }
        }
    }
}
