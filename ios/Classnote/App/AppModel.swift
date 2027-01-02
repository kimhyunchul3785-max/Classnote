import Foundation
import SwiftUI

enum Tab: String, CaseIterable, Identifiable {
    case today, schedule, tasks, report, clinic
    var id: String { rawValue }
    var label: String {
        switch self {
        case .today: return "오늘"
        case .schedule: return "수업 일정"
        case .tasks: return "과제"
        case .report: return "리포트"
        case .clinic: return "클리닉"
        }
    }
    var icon: LineIcon.Kind {
        switch self {
        case .today: return .today
        case .schedule: return .schedule
        case .tasks: return .tasks
        case .report: return .report
        case .clinic: return .clinic
        }
    }
}

/// Sheets opened over the home screen (the Android app uses dialogs for the same steps).
enum Sheet: Identifiable, Equatable {
    case task(String)
    case booking(String)
    case apply(String)
    case chooseMove(String)
    case confirmMove(bookingId: String, slotId: String)
    case cancel(String)
    case account
    var id: String {
        switch self {
        case .task(let id): return "task-" + id
        case .booking(let id): return "booking-" + id
        case .apply(let id): return "apply-" + id
        case .chooseMove(let id): return "choose-" + id
        case .confirmMove(let b, let s): return "move-\(b)-\(s)"
        case .cancel(let id): return "cancel-" + id
        case .account: return "account"
        }
    }
}

/// App state and server sync for the signed-in (or demo) student. Mirrors MainActivity + NativeAuth on Android.
/// 화면에 열려 있는 워크북 과제.
struct WorkbookLink: Identifiable { let id: String }

@MainActor
final class AppModel: ObservableObject {
    enum Screen: Equatable { case auth, starting, failed(String), home, teacher }
    enum AuthPhase: String { case login, join, signup, code, sms, pending, unlinked }

    nonisolated static let sharedAPI = API()
    let api = AppModel.sharedAPI

    @Published var screen: Screen = .auth
    @Published var tab: Tab = .today
    @Published var state: JSON = [:]
    @Published var studentId = ""
    @Published var demo = false
    @Published var enrollment: JSON?          // non-nil = restricted home (signed up, not yet linked)
    @Published var stale = false
    @Published var changing = false
    @Published var unread = 0
    @Published var minute = NativeData.now()   // re-renders time-based labels once a minute
    @Published var sheet: Sheet?
    @Published var chatOpen = false
    @Published var workbook: WorkbookLink?
    @Published var toast: String?

    // Auth screen
    @Published var authPhase: AuthPhase = .login
    @Published var authEnrollment: JSON = [:]
    @Published var phone = ""
    @Published var authMessage = ""
    @Published var authClasses: [JSON] = []   // 가입할 때 고를 수 있는 반
    @Published var authBusy = false

    // Per-screen selections that survive tab switches (like LearningScreens/WorkScreens fields).
    @Published var selectedDay = NativeData.today()
    @Published var selectedMonth = String(NativeData.today().prefix(7))
    @Published var reportFilter = "all"
    @Published var taskFilter = "all"
    @Published var showOpenSlots = false

    private var invite = ""
    private var version: Int = -1
    private var reading = false
    private var statusInFlight = false
    private var unreadBusy = false
    private var unreadCheckedAt = Date.distantPast
    private var generation = 0
    private var ticker: Task<Void, Never>?
    private let defaults = UserDefaults.standard

    var pending: Bool { enrollment != nil }
    var student: JSON? { NativeData.student(state) }

    init() {
        Reminders.shared.open = { [weak self] name in
            guard let self, self.screen != .teacher, !self.demo, let next = Tab(rawValue: name) else { return }
            self.go(next)
        }
        let args = ProcessInfo.processInfo.arguments
        if args.contains("-demo") {
            if let i = args.firstIndex(of: "-tab"), i + 1 < args.count, let t = Tab(rawValue: args[i + 1]) { tab = t }
            startDemo(resetStore: true)
            if args.contains("-chat") { chatOpen = true }
        } else if defaults.bool(forKey: AppModel.teacherKey) { openTeacher() }
        else if api.hasSession { startLive() }
        else { login(restore: api.hasEnrollment) }
    }

    // MARK: Lifecycle

    func setActive(_ active: Bool) {
        ticker?.cancel()
        ticker = nil
        guard active else { return }
        ticker = Task { [weak self] in
            while !Task.isCancelled {
                await self?.tick()
                try? await Task.sleep(nanoseconds: 9_000_000_000)
            }
        }
    }

    private func tick() async {
        if screen == .auth, authPhase == .pending || authPhase == .sms { await readStatus(manual: false, initial: false) }
        if screen == .home && !changing {
            if pending { await checkEnrollment(link: false, manual: false) }
            else if !demo { await sync(initial: false) }
            let now = NativeData.now()
            if now != minute { minute = now }
            await checkUnread(force: false)
        }
    }

    func show(_ message: String) {
        toast = message
        let shown = message
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_400_000_000)
            if self?.toast == shown { self?.toast = nil }
        }
    }

    private func clearIdentity() {
        generation += 1
        reading = false; changing = false; stale = false
        sheet = nil; chatOpen = false; workbook = nil
        unread = 0; unreadCheckedAt = .distantPast
        state = [:]; studentId = ""; enrollment = nil; demo = false
        version = -1
    }

    func login(restore: Bool) {
        clearIdentity()
        Reminders.shared.clear()
        screen = .auth
        resetAuth()
        if restore { Task { await self.restoreEnrollment() } }
    }

    func startLive() {
        clearIdentity()
        screen = .starting
        Task { await sync(initial: true) }
    }

    // MARK: Teacher mode

    static let teacherKey = "teacherMode"

    /// 선생님 모드: the same teacher web as on the PC (TeacherView), remembered for the next launch.
    func openTeacher() {
        clearIdentity()
        Reminders.shared.clear()
        resetAuth()
        defaults.set(true, forKey: AppModel.teacherKey)
        screen = .teacher
    }

    /// The teacher page switched to the student view: back to the native student screens.
    func leaveTeacher(demo: Bool) {
        guard screen == .teacher else { return }
        defaults.set(false, forKey: AppModel.teacherKey)
        tab = .today
        if demo { startDemo() }
        else if api.hasSession { startLive() }
        else { login(restore: api.hasEnrollment) }
    }

    func startDemo(resetStore: Bool = false) {
        clearIdentity()
        resetAuth()
        do {
            let data = try DemoStore.state(reset: resetStore)
            guard let pupil = NativeData.student(data) else { throw NativeDemo.Failure("체험 학생이 없습니다.") }
            studentId = pupil["id"].string
            state = data
            demo = true
            enterHome()
        } catch {
            login(restore: false)
            show("체험용 수업을 불러오지 못했어요.")
        }
    }

    private func enterPending(_ info: JSON) {
        clearIdentity()
        enrollment = info
        studentId = "pending"
        state = ["students": [["id": "pending", "name": "학생"]], "assignments": [], "lessons": [], "records": [], "slots": [], "bookings": []]
        enterHome()
    }

    private func enterHome() {
        screen = .home
        minute = NativeData.now()
        if !demo && !pending { Reminders.shared.ask() }
        Task { await checkUnread(force: true) }
    }

    // MARK: Sync

    func sync(initial: Bool) async {
        if reading || changing { return }
        reading = true
        let ticket = generation
        let path = !initial && version >= 0 ? "state?since=\(version)" : "state"
        do {
            let result = try await api.get(path)
            guard ticket == generation else { return }
            reading = false
            stale = false
            if result["unchanged"].bool { return }
            guard accept(result) else { return }
            if initial { enterHome() }
        } catch let error as API.Failure {
            guard ticket == generation else { return }
            reading = false
            if error.status == 401 { tab = .today; login(restore: api.hasEnrollment) }
            else if initial { screen = .failed(error.message) }
            else { stale = true }
        } catch {
            guard ticket == generation else { return }
            reading = false
        }
    }

    func retrySync() { Task { await sync(initial: false) } }

    private func accept(_ result: JSON) -> Bool {
        let actor = result["actor"], data = result["state"]
        let id = actor["studentId"].string
        let pupil = NativeData.student(data)
        if pupil == nil || actor["role"].string != "student" || id.isEmpty || id != pupil?["id"].string
            || data.rows("students").count != 1 || (!studentId.isEmpty && id != studentId) {
            login(restore: false)
            show("학생 계정으로 다시 접속해 주세요.")
            return false
        }
        state = data
        version = result["version"].double.map { Int($0) } ?? -1
        studentId = id
        Reminders.shared.update(NativeReminders.plan(data, id, NativeData.now()))
        return true
    }

    /// Teacher replies: one small request per minute shows a dot without a live connection.
    func checkUnread(force: Bool) async {
        if demo || pending || screen != .home || unreadBusy { return }
        if !force && Date().timeIntervalSince(unreadCheckedAt) < 60 { return }
        unreadCheckedAt = Date()
        unreadBusy = true
        let ticket = generation
        let result = try? await api.post("chat/unread")
        guard ticket == generation else { return }
        unreadBusy = false
        guard let result else { return }
        unread = result["enabled"].bool ? max(0, result["unread"].int) : 0
    }

    // MARK: Actions

    /// Sends a student action (or applies it to the demo). Returns an error message, or nil on success.
    func perform(_ command: JSON) async -> String? {
        if screen != .home || pending { return "먼저 수업 기록을 연결해 주세요." }
        if changing { return "앞선 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요." }
        if demo {
            do { state = try DemoStore.apply(command) } catch { return "\(error)" }
            return nil
        }
        changing = true
        let ticket = generation
        do {
            let result = try await api.post("action", command)
            guard ticket == generation else { return "요청을 처리하지 못했어요." }
            changing = false
            guard accept(result) else { return "다시 로그인해 주세요." }
            stale = false
            return nil
        } catch let error as API.Failure {
            guard ticket == generation else { return error.message }
            changing = false
            if error.status == 401 {
                tab = .today; login(restore: false); show("다시 로그인해 주세요.")
            } else {
                Task { await sync(initial: false) }
            }
            return error.message
        } catch {
            changing = false
            return "요청을 처리하지 못했어요. 다시 시도해 주세요."
        }
    }

    func signOut(forget: Bool) {
        if demo { tab = .today; login(restore: false); return }
        guard !changing else { return }
        changing = true
        let ticket = generation
        Task {
            do {
                _ = try await api.post(forget ? "auth/forget" : "auth/logout")
                guard ticket == generation else { return }
                changing = false
                tab = .today
                defaults.set(true, forKey: "pause_restore")
                login(restore: false)
            } catch {
                guard ticket == generation else { return }
                changing = false
                show(error.localizedDescription)
            }
        }
    }

    // MARK: Navigation helpers

    func go(_ next: Tab) { sheet = nil; tab = next }
    func goDay(_ day: String) { selectedDay = day; go(.schedule) }
    func goReport(_ month: String, _ filter: String) {
        selectedMonth = month
        reportFilter = ["scores", "missing"].contains(filter) ? filter : "all"
        go(.report)
    }
    func openTask(_ id: String) {
        guard !pending else { return }
        // 워크북과 추가문항의 풀이·채점은 학생 웹 화면을 그대로 쓴다.
        if let task = NativeData.byId(state, "assignments", id), !task["workbook"].isNull {
            if demo || changing { return }
            sheet = nil
            workbook = WorkbookLink(id: id)
        } else { sheet = .task(id) }
    }
    /// 체험 워크북은 학생 웹의 체험 화면을 열며 결과는 저장하지 않는다.
    func openDemoWorkbook() { if demo { sheet = nil; workbook = WorkbookLink(id: "demo") } }
    func closeWorkbook() {
        guard workbook != nil else { return }
        workbook = nil
        if !demo { Task { await sync(initial: false) } }
    }
    func openBooking(_ id: String) { if !pending { sheet = .booking(id) } }
    func openChat() {
        guard screen == .home, !pending, !changing else { return }
        sheet = nil
        unread = 0
        chatOpen = true
    }
    func closeChat() {
        chatOpen = false
        Task { await checkUnread(force: true) }
    }

    // MARK: Restricted home (signed up, waiting for the teacher)

    func checkEnrollment(link: Bool, manual: Bool) async {
        guard let current = enrollment, !reading, !changing else { return }
        reading = true
        let ticket = generation
        var body: JSON = [:]
        if link {
            let number = current["phone"].string
            if number.isEmpty { reading = false; login(restore: true); return }
            body["phone"] = .string(number)
        }
        do {
            let updated = try await api.post(link ? "auth/enroll" : "auth/enroll-status", body)
            guard ticket == generation else { return }
            reading = false
            let status = updated["status"].string
            if status == "ready" { startLive(); return }
            if status == "pending" || status == "unlinked" {
                enrollment = updated
                if manual { show(status == "pending" ? "선생님의 확인을 기다리고 있어요." : "연결된 수업 기록이 아직 없어요.") }
            } else {
                login(restore: false)
                showEnrollment(updated)
            }
        } catch {
            guard ticket == generation else { return }
            reading = false
            if manual { show(error.localizedDescription) }
        }
    }

    // MARK: Auth (port of NativeAuth)

    func resetAuth() {
        authBusy = false
        statusInFlight = false
        phone = ""
        authEnrollment = [:]
        authPhase = .login
        authMessage = ""
    }

    static func normalize(_ value: String) -> String {
        var stripped = value.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "[\\s().-]", with: "", options: .regularExpression)
        stripped = stripped.replacingOccurrences(of: "^\\+820?", with: "0", options: .regularExpression)
        return stripped.range(of: "^01[016789][0-9]{7,8}$", options: .regularExpression) != nil ? stripped : ""
    }

    var displayPhone: String {
        guard phone.range(of: "^[0-9]{10,11}$", options: .regularExpression) != nil else { return phone }
        return phone.replacingOccurrences(of: "^(01[0-9])([0-9]{3,4})([0-9]{4})$", with: "$1-$2-$3", options: .regularExpression)
    }

    /// 선생님이 보낸 가입 초대 링크(classnote://join/토큰). 이미 로그인한 학생이나 선생님 화면은 그대로 둔다.
    func openInvite(_ url: URL) {
        let token = url.lastPathComponent
        guard url.scheme == "classnote", url.host == "join",
              token.range(of: "^[0-9a-f]{32}$", options: .regularExpression) != nil else { return }
        if screen == .teacher { show("선생님 화면을 로그아웃한 뒤 초대 링크를 열어 주세요."); return }
        if !demo && !pending && api.hasSession { show("이미 로그인되어 있어요."); return }
        tab = .today
        login(restore: false)
        generation += 1
        let request = generation
        invite = token
        authPhase = .join
        Task {
            do {
                let response = try await api.post("auth/join", ["token": .string(token), "check": .bool(true)])
                guard request == generation else { return }
                authEnrollment = response
            } catch {
                guard request == generation else { return }
                resetAuth()
                authMessage = error.localizedDescription
            }
        }
    }

    func acceptInvite() { submit("auth/join", ["token": .string(invite)], freshDeviceCheck: false) }

    /// 가입 화면에 보일 반을 불러온다. 고를 반이 없으면 예전처럼 가입 코드를 받는다.
    func openSignup() {
        guard !authBusy else { return }
        if phone.isEmpty { resetAuth(); authMessage = "휴대폰 번호를 입력해 주세요."; return }
        generation += 1
        let request = generation
        statusInFlight = false
        authMessage = ""
        authBusy = true
        Task {
            do {
                let list = try await api.post("auth/classes")["classes"].array
                guard request == generation else { return }
                authBusy = false
                authClasses = list
                authPhase = list.isEmpty ? .code : .signup
                if list.isEmpty { authMessage = "지금 고를 수 있는 반이 없어요. 가입 코드를 입력하거나 선생님께 확인해 주세요." }
            } catch {
                guard request == generation else { return }
                authBusy = false
                authMessage = error.localizedDescription
            }
        }
    }

    func signup(name typed: String, className: String) {
        let name = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty { authMessage = "이름을 입력해 주세요."; return }
        if className.isEmpty { authMessage = "소속 반을 골라 주세요."; return }
        submit("auth/signup", ["phone": .string(phone), "name": .string(name), "className": .string(className)], freshDeviceCheck: false)
    }

    func showCode() {
        generation += 1
        statusInFlight = false
        authMessage = ""
        authPhase = phone.isEmpty ? .login : .code
    }

    func useCode(_ typed: String) {
        let code = typed.trimmingCharacters(in: .whitespaces)
        guard code.range(of: "^[0-9]{6}$", options: .regularExpression) != nil else {
            authMessage = "가입 코드 6자리를 입력해 주세요."; return
        }
        submit("auth/join", ["phone": .string(phone), "code": .string(code)], freshDeviceCheck: false)
    }

    private func restoreEnrollment() async {
        if authBusy || statusInFlight || defaults.bool(forKey: "pause_restore") { return }
        await readStatus(manual: false, initial: true)
    }

    func showEnrollment(_ result: JSON) {
        generation += 1
        statusInFlight = false
        authBusy = false
        defaults.removeObject(forKey: "pause_restore")
        acceptAuth(result, initial: false)
    }

    func loginWithPhone(_ typed: String) {
        let normalized = AppModel.normalize(typed)
        if normalized.isEmpty { authMessage = "휴대폰 번호를 다시 확인해 주세요."; return }
        phone = normalized
        submit("auth/student", ["phone": .string(phone)], freshDeviceCheck: true)
    }

    func enroll() {
        if phone.isEmpty { resetAuth(); authMessage = "휴대폰 번호를 입력해 주세요."; return }
        submit("auth/enroll", ["phone": .string(phone)], freshDeviceCheck: false)
    }

    func verify(_ code: String) {
        let trimmed = code.trimmingCharacters(in: .whitespaces)
        guard trimmed.range(of: "^[0-9]{4,10}$", options: .regularExpression) != nil else {
            authMessage = "문자로 받은 인증번호를 확인해 주세요."; return
        }
        submit("auth/enroll-verify", ["code": .string(trimmed)], freshDeviceCheck: false)
    }

    func switchNumber() {
        defaults.set(true, forKey: "pause_restore")
        generation += 1
        resetAuth()
    }

    func refreshStatus() { Task { await readStatus(manual: true, initial: false) } }

    func leaveRestricted() {
        generation += 1
        statusInFlight = false
        enterPending(authEnrollment)
    }

    private func submit(_ path: String, _ body: JSON, freshDeviceCheck: Bool) {
        guard !authBusy else { return }
        generation += 1
        let request = generation
        statusInFlight = false
        authMessage = ""
        authBusy = true
        Task {
            do {
                let response = try await api.post(path, body)
                guard request == generation else { return }
                authBusy = false
                defaults.removeObject(forKey: "pause_restore")
                acceptAuth(response, initial: false)
            } catch let error as API.Failure {
                guard request == generation else { return }
                authBusy = false
                if freshDeviceCheck && error.status == 401 && error.reason == "ENROLL_REQUIRED" { openSignup() }
                else if error.reason == "ALREADY_REGISTERED" { authPhase = .code; authMessage = error.message }
                else { authMessage = error.message }
            } catch {
                guard request == generation else { return }
                authBusy = false
                authMessage = "요청을 처리하지 못했어요."
            }
        }
    }

    private func readStatus(manual: Bool, initial: Bool) async {
        if authBusy || statusInFlight { return }
        let request = generation
        statusInFlight = true
        if manual { authBusy = true }
        do {
            let response = try await api.post("auth/enroll-status")
            guard request == generation else { return }
            statusInFlight = false
            if manual { authBusy = false }
            acceptAuth(response, initial: initial)
        } catch {
            guard request == generation else { return }
            statusInFlight = false
            if manual { authBusy = false }
            if manual || !initial { authMessage = error.localizedDescription }
        }
    }

    private func acceptAuth(_ response: JSON, initial: Bool) {
        let status = response["status"].string
        if status == "ready" || (status.isEmpty && response["ok"].bool) {
            defaults.removeObject(forKey: "pause_restore")
            generation += 1
            startLive()
            return
        }
        if status == "unlinked" || status == "pending" || status == "sms" {
            if !response["phone"].string.isEmpty { phone = response["phone"].string }
            authEnrollment = response
            authPhase = AuthPhase(rawValue: status) ?? .login
            authMessage = ""
            return
        }
        if initial && status == "none" { return }
        resetAuth()
        if status == "denied" { authMessage = "기기 확인 요청이 거절됐어요. 번호를 확인하고 다시 신청해 주세요." }
        else if status == "expired" { authMessage = "확인 기한이 지났어요. 번호를 입력해 다시 신청해 주세요." }
        else if status != "none" { authMessage = "신청 상태를 확인하지 못했어요. 다시 시도해 주세요." }
    }
}

/// The offline demo student, saved on this device only.
enum DemoStore {
    private static let key = "student_projection_v1"

    static func state(reset: Bool = false) throws -> JSON {
        if reset { UserDefaults.standard.removeObject(forKey: key) }
        if let saved = UserDefaults.standard.data(forKey: key), let state = try? JSON.parse(saved) { return state }
        guard let url = Bundle.main.url(forResource: "native_demo", withExtension: "json") else {
            throw NativeDemo.Failure("체험 자료가 없습니다.")
        }
        let initial = NativeDemo.seed(try JSON.parse(try Data(contentsOf: url)), today: NativeData.today())
        UserDefaults.standard.set(initial.data(), forKey: key)
        return initial
    }

    static func apply(_ command: JSON) throws -> JSON {
        var current = try state()
        try NativeDemo.mutate(&current, command, clock: NativeData.now(), timestamp: NativeDemo.utc(Date()))
        UserDefaults.standard.set(current.data(), forKey: key)
        return current
    }
}
