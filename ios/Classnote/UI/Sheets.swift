import SwiftUI

/// Bottom sheets for a task, a booking and each clinic step. The answer and the selection stay
/// on screen when the server rejects an action, so nothing typed is lost.
struct SheetHost: View {
    @EnvironmentObject var app: AppModel
    let sheet: Sheet

    var body: some View {
        Group {
            switch sheet {
            case .task(let id): TaskSheet(id: id)
            case .booking(let id): BookingSheet(id: id)
            case .apply(let id): ApplySheet(id: id)
            case .chooseMove(let id): ChooseMoveSheet(bookingId: id)
            case .confirmMove(let b, let s): ConfirmMoveSheet(bookingId: b, slotId: s)
            case .cancel(let id): CancelSheet(bookingId: id)
            case .account: AccountSheet()
            }
        }
        .tint(Palette.ink)
        .presentationDetents(sheet == .account ? [.medium, .large] : [.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

/// Shared frame: title, scrolling fields, an inline error and close/commit buttons.
struct Panel<Content: View>: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dismiss) private var dismiss
    let title: String
    var close = "닫기"
    var submit = ""
    var sending = false
    var error = ""
    var commit: (() -> Void)?
    @ViewBuilder let content: () -> Content

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    content()
                    if !error.isEmpty {
                        Text(error).strong(14).foregroundStyle(Palette.ink).padding(.top, 8)
                            .accessibilityAddTraits(.updatesFrequently)
                    }
                }
                .padding(.horizontal, 23).padding(.top, 8).padding(.bottom, 24)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Palette.white)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(close) { dismiss() }.foregroundStyle(Palette.gray).disabled(sending)
                }
                if let commit {
                    ToolbarItem(placement: .confirmationAction) {
                        if sending { ProgressView() } else {
                            Button(submit, action: commit).fontWeight(.semibold).foregroundStyle(Palette.ink)
                        }
                    }
                }
            }
        }
        .interactiveDismissDisabled(sending)
    }
}

struct Field: View {
    let label: String
    let value: String
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).style(12).foregroundStyle(Palette.muted)
            Text(value).style(15).foregroundStyle(Palette.ink).textSelection(.enabled)
        }
        .padding(.bottom, 11)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Runs an action and maps the clinic "seat just taken" error to the same calm message as Android.
@MainActor
func send(_ app: AppModel, _ command: JSON, sending: Binding<Bool>, error: Binding<String>, success: String,
          after: (() -> Void)? = nil) {
    guard !sending.wrappedValue else { return }
    error.wrappedValue = ""
    sending.wrappedValue = true
    Task {
        let failure = await app.perform(command)
        sending.wrappedValue = false
        if let failure {
            if command["type"].string == "booking.move" && failure.contains("마감된 시간대") {
                error.wrappedValue = "선택한 시간이 방금 마감됐어요. 기존 예약은 유지됩니다."
            } else {
                error.wrappedValue = failure.isEmpty ? "요청을 처리하지 못했어요. 다시 시도해 주세요." : failure
            }
            return
        }
        app.sheet = nil
        after?()
        app.show(success)
    }
}

struct TaskSheet: View {
    @EnvironmentObject var app: AppModel
    let id: String
    @State private var answer = ""
    @State private var sending = false
    @State private var error = ""
    @State private var loaded = false
    @FocusState private var focused: Bool

    var body: some View {
        if let task = NativeData.byId(app.state, "assignments", id) {
            let record = NativeData.record(app.state, id, app.studentId)
            let clock = app.minute
            let online = task["kind"].string == "online"
            let saved = record?["submission"].string ?? ""
            let late = task["due"].string <= clock
            let commit: (() -> Void)? = online ? { submit() } : nil
            Panel(title: task["title"].string, submit: saved.isEmpty ? (late ? "마감 후 제출" : "과제 제출") : "수정해서 제출",
                  sending: sending, error: error, commit: commit) {
                let target = task["targetType"].string == "class" ? task["targetId"].string : "개인 과제"
                Field(label: "종류·대상", value: Format.kind(task) + " · " + target)
                Field(label: "마감 (한국 시간)", value: Format.dueLabel(task["due"].string) + " · " + Work.status(task, record, clock))
                if !task["description"].string.isEmpty { Field(label: "안내", value: task["description"].string) }
                Field(label: "점수", value: Work.scoreLabel(task, record))
                let stamp = Format.submittedAt(record?["submittedAt"].string ?? "")
                if !stamp.isEmpty { Field(label: "마지막 제출", value: stamp) }
                if !online {
                    if !saved.isEmpty { Field(label: "제출한 답안", value: saved) }
                    Text(Work.isExam(task) ? "시험 기록은 선생님이 입력해요." : "종이 과제는 선생님이 수행 여부를 기록해요.")
                        .style(14).foregroundStyle(Palette.muted)
                } else {
                    Text("제출할 답안").strong(14).foregroundStyle(Palette.ink).padding(.bottom, 6)
                    ZStack(alignment: .topLeading) {
                        if answer.isEmpty {
                            Text("답안이나 과제 링크를 입력하세요.").style(15).foregroundStyle(Palette.muted)
                                .padding(.horizontal, 15).padding(.vertical, 17).allowsHitTesting(false)
                        }
                        TextEditor(text: $answer)
                            .font(.system(size: 15)).foregroundStyle(Palette.ink)
                            .scrollContentBackground(.hidden)
                            .focused($focused)
                            .disabled(sending)
                            .padding(.horizontal, 10).padding(.vertical, 8)
                            .frame(minHeight: 120, maxHeight: 220)
                            .accessibilityLabel("제출할 답안")
                            .onChange(of: answer) { value in if value.utf16.count > 16000 { answer = String(value.prefix(16000)) } }
                    }
                    .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Palette.light))
                    .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Palette.line, lineWidth: 1))
                    if late {
                        Text("마감 후 제출하면 실제 제출 시각이 기록돼요.").style(13).foregroundStyle(Palette.muted).padding(.top, 6)
                    }
                }
            }
            .onAppear { if !loaded { answer = saved; loaded = true } }
        } else {
            Panel(title: "과제") { Text("과제를 찾을 수 없어요.").style(14).foregroundStyle(Palette.muted) }
        }
    }

    private func submit() {
        let text = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { error = "답안을 입력해 주세요."; focused = true; return }
        focused = false
        send(app, ["type": "record.submit", "assignmentId": .string(id), "text": .string(text)],
             sending: $sending, error: $error, success: "과제를 제출했어요.")
    }
}

struct BookingSheet: View {
    @EnvironmentObject var app: AppModel
    let id: String
    var body: some View {
        if let b = NativeData.byId(app.state, "bookings", id), b["studentId"].string == app.studentId,
           let s = NativeData.byId(app.state, "slots", b["slotId"].string) {
            let clock = app.minute
            Panel(title: "내 클리닉 예약") {
                Field(label: "예약 상태", value: Work.bookingState(b))
                Field(label: "날짜·시간", value: Format.slotLabel(s))
                Field(label: "장소", value: s["place"].string)
                if b["status"].string != "cancelled" && Work.future(s, clock) {
                    Field(label: "변경·취소 기한", value: Format.dueLabel(s["changeUntil"].string))
                    if Work.changeable(s, clock) {
                        Button("예약 시간 변경") { app.sheet = .chooseMove(id) }.buttonStyle(PillButtonStyle())
                        Button("예약 취소") { app.sheet = .cancel(id) }.buttonStyle(PillButtonStyle(primary: false)).padding(.top, 6)
                            .padding(.bottom, 12)
                    } else {
                        Text("변경 기한이 지났어요. 일정 조정은 선생님에게 문의해 주세요.").style(14).foregroundStyle(Palette.muted)
                            .padding(.bottom, 12)
                    }
                }
                if !b["comment"].string.isEmpty { Field(label: "선생님 코멘트", value: b["comment"].string) }
                let followup = b["followupAssignmentId"].string
                if let linked = NativeData.byId(app.state, "assignments", followup) {
                    Button("후속 과제  ·  " + linked["title"].string) { app.openTask(followup) }
                        .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 8)
                }
            }
        } else {
            Panel(title: "내 클리닉 예약") { Text("내 예약을 찾을 수 없어요.").style(14).foregroundStyle(Palette.muted) }
        }
    }
}

struct ApplySheet: View {
    @EnvironmentObject var app: AppModel
    let id: String
    @State private var sending = false
    @State private var error = ""
    var body: some View {
        if let s = NativeData.byId(app.state, "slots", id), Work.future(s, app.minute) || sending {
            Panel(title: "클리닉을 신청할까요?", close: "돌아가기", submit: "신청하기", sending: sending, error: error, commit: {
                send(app, ["type": "booking.create", "slotId": .string(id)], sending: $sending, error: $error,
                     success: "클리닉을 신청했어요.") { app.showOpenSlots = false; app.go(.clinic) }
            }) {
                Field(label: "날짜·시간", value: Format.slotLabel(s))
                Field(label: "장소", value: s["place"].string + " · 잔여 \(s["remaining"].int)석")
                Field(label: "변경·취소 기한", value: Format.dueLabel(s["changeUntil"].string))
                Text("신청하면 선생님이 예약을 확인해요.").style(14).foregroundStyle(Palette.muted)
            }
        } else {
            Panel(title: "클리닉 신청") { Text("신청할 수 있는 빈 시간이 없어요.").style(14).foregroundStyle(Palette.muted) }
        }
    }
}

/// The booking that may still be changed, or nil with the reason.
@MainActor
private func modifiableSlot(_ app: AppModel, _ bookingId: String) -> (JSON?, String) {
    guard let b = NativeData.byId(app.state, "bookings", bookingId), b["studentId"].string == app.studentId,
          b["status"].string != "cancelled" else { return (nil, "변경할 수 있는 내 예약이 없어요.") }
    guard let s = NativeData.byId(app.state, "slots", b["slotId"].string), Work.changeable(s, NativeData.now()) else {
        return (nil, "변경 기한이 지났어요. 선생님에게 문의해 주세요.")
    }
    return (s, "")
}

struct ChooseMoveSheet: View {
    @EnvironmentObject var app: AppModel
    let bookingId: String
    var body: some View {
        let (current, reason) = modifiableSlot(app, bookingId)
        Panel(title: "옮길 시간 선택") {
            if let current {
                Field(label: "현재 예약", value: Format.slotLabel(current) + " · " + current["place"].string)
                let choices = NativeData.availableSlots(app.state, app.studentId, app.minute, current["id"].string)
                if choices.isEmpty {
                    Text("옮길 수 있는 빈 시간이 없어요. 현재 예약은 유지됩니다.").style(15).foregroundStyle(Palette.muted)
                } else {
                    Text("빈 시간대").strong(14).foregroundStyle(Palette.ink).padding(.bottom, 8)
                    VStack(spacing: 8) {
                        ForEach(choices, id: \.["id"].string) { choice in
                            ListEntry(title: Format.slotLabel(choice), secondary: choice["place"].string,
                                      badge: "잔여 \(choice["remaining"].int)석", fill: Palette.light) {
                                app.sheet = .confirmMove(bookingId: bookingId, slotId: choice["id"].string)
                            }
                        }
                    }
                }
            } else {
                Text(reason).style(14).foregroundStyle(Palette.muted)
            }
        }
    }
}

struct ConfirmMoveSheet: View {
    @EnvironmentObject var app: AppModel
    let bookingId: String
    let slotId: String
    @State private var sending = false
    @State private var error = ""
    var body: some View {
        let (current, reason) = modifiableSlot(app, bookingId)
        let target = NativeData.byId(app.state, "slots", slotId)
        if let current, let target, target["remaining"].int > 0 || sending, Work.future(target, app.minute) {
            Panel(title: "예약 시간을 변경할까요?", close: "예약 유지", submit: "시간 변경", sending: sending, error: error, commit: {
                send(app, ["type": "booking.move", "bookingId": .string(bookingId), "slotId": .string(slotId)],
                     sending: $sending, error: $error, success: "예약 시간을 변경했어요.")
            }) {
                Field(label: "현재 예약", value: Format.slotLabel(current) + " · " + current["place"].string)
                Field(label: "변경할 예약", value: Format.slotLabel(target) + " · " + target["place"].string)
                Field(label: "새 변경·취소 기한", value: Format.dueLabel(target["changeUntil"].string))
                Text("변경한 예약은 선생님의 확정을 기다려요.").style(14).foregroundStyle(Palette.muted)
            }
        } else {
            Panel(title: "예약 시간 변경") {
                Text(current == nil ? reason : "선택한 시간이 마감됐어요. 기존 예약은 유지됩니다.").style(14).foregroundStyle(Palette.muted)
                if current != nil {
                    Button("다른 시간 고르기") { app.sheet = .chooseMove(bookingId) }.buttonStyle(PillButtonStyle()).padding(.top, 12)
                }
            }
        }
    }
}

struct CancelSheet: View {
    @EnvironmentObject var app: AppModel
    let bookingId: String
    @State private var sending = false
    @State private var error = ""
    var body: some View {
        let (slot, reason) = modifiableSlot(app, bookingId)
        if let slot {
            Panel(title: "예약을 취소할까요?", close: "예약 유지", submit: "예약 취소", sending: sending, error: error, commit: {
                send(app, ["type": "booking.cancel", "bookingId": .string(bookingId)], sending: $sending, error: $error,
                     success: "예약을 취소했어요.")
            }) {
                Field(label: "취소할 예약", value: Format.slotLabel(slot) + " · " + slot["place"].string)
            }
        } else {
            Panel(title: "예약 취소") { Text(reason).style(14).foregroundStyle(Palette.muted) }
        }
    }
}

struct AccountSheet: View {
    @EnvironmentObject var app: AppModel
    @State private var confirmForget = false
    @State private var reminders = Reminders.shared.enabled
    var body: some View {
        let name = app.demo ? "학생 체험" : app.pending ? "연결 대기 중" : (app.student?["name"].string ?? "학생")
        Panel(title: name) {
            if app.demo {
                Button("체험 종료") { app.signOut(forget: false) }.buttonStyle(PillButtonStyle())
            } else {
                Button("로그아웃") { app.signOut(forget: false) }.buttonStyle(PillButtonStyle()).disabled(app.changing)
                Button("이 기기 연결 해제") { confirmForget = true }.buttonStyle(PillButtonStyle(primary: false))
                    .disabled(app.changing).padding(.top, 8)
                if !app.pending {
                    Toggle(isOn: $reminders) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("수업·마감 알림").strong(15).foregroundStyle(Palette.ink)
                            Text("수업 1시간 전, 과제 마감 전 저녁에 알려요").style(12).foregroundStyle(Palette.muted)
                        }
                    }
                    .tint(Palette.ink).padding(.top, 16)
                    .onChange(of: reminders) { on in Task { await Reminders.shared.turn(on: on) } }
                }
                Link("개인정보·계정 삭제 안내", destination: URL(string: "https://\(API.host)/privacy")!)
                    .font(.system(size: 13)).foregroundStyle(Palette.ink).padding(.top, 14)
                Text("일반 로그아웃은 이 기기 확인을 유지해요. 연결을 해제하면 다음 로그인 때 본인 확인이 다시 필요해요.")
                    .style(13).foregroundStyle(Palette.muted).padding(.top, 12)
            }
        }
        .confirmationDialog("이 기기 연결을 해제할까요?", isPresented: $confirmForget, titleVisibility: .visible) {
            Button("연결 해제", role: .destructive) { app.signOut(forget: true) }
            Button("취소", role: .cancel) {}
        } message: {
            Text("다음에 로그인할 때 본인 확인이 필요해요.")
        }
    }
}
