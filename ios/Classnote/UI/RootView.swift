import SwiftUI

struct RootView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            Palette.bg.ignoresSafeArea()
            switch app.screen {
            case .auth: AuthView()
            case .starting: MessageScreen(title: "수업 기록을 불러오는 중", message: "", retry: false)
            case .failed(let message): MessageScreen(title: "수업 기록을 불러오지 못했어요", message: message, retry: true)
            case .home: HomeView()
            case .teacher: TeacherView()
            }
        }
        .overlay(alignment: .bottom) {
            if let toast = app.toast {
                Text(toast).style(14).foregroundStyle(Palette.white)
                    .padding(.horizontal, 18).padding(.vertical, 12)
                    .background(Capsule().fill(Palette.ink.opacity(0.94)))
                    .padding(.bottom, 96).padding(.horizontal, 24)
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
                    .accessibilityAddTraits(.updatesFrequently)
            }
        }
        .animation(.easeOut(duration: 0.2), value: app.toast)
        .preferredColorScheme(.light)
        .onChange(of: scenePhase) { phase in app.setActive(phase == .active) }
        .onAppear { app.setActive(scenePhase == .active) }
    }
}

struct MessageScreen: View {
    @EnvironmentObject var app: AppModel
    let title: String
    let message: String
    let retry: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ScreenHeader(title: title, subtitle: message)
            if retry {
                Button("다시 시도") { app.startLive() }.buttonStyle(PillButtonStyle())
                Button("로그인 화면으로") { app.tab = .today; app.login(restore: false) }
                    .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 8)
            } else {
                ProgressView().tint(Palette.ink)
            }
        }
        .padding(26)
        .frame(maxWidth: 520)
    }
}

/// True on iPad full width and large iPhones in landscape: sidebar navigation and two-column pages.
struct WideKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    var wide: Bool {
        get { self[WideKey.self] }
        set { self[WideKey.self] = newValue }
    }
}

struct HomeView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.horizontalSizeClass) private var sizeClass

    var body: some View {
        GeometryReader { geo in
            let wide = sizeClass == .regular && geo.size.width >= 700
            Group {
                if wide {
                    HStack(spacing: 0) {
                        Sidebar().frame(width: geo.size.width >= 1000 ? 248 : 212)
                        VStack(spacing: 0) {
                            TopBar(showBrand: false)
                            page(maxWidth: 940, horizontal: 28)
                        }
                    }
                } else {
                    VStack(spacing: 0) {
                        TopBar(showBrand: true)
                        page(maxWidth: 640, horizontal: 16)
                            .safeAreaInset(edge: .bottom, spacing: 0) {
                                PillNav().padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 6)
                            }
                    }
                }
            }
            .environment(\.wide, wide)
        }
        .sheet(item: $app.sheet) { sheet in
            SheetHost(sheet: sheet).environmentObject(app)
        }
        .fullScreenCover(isPresented: $app.chatOpen) {
            ChatView(demo: app.demo).environmentObject(app)
        }
        .fullScreenCover(item: $app.workbook) { link in
            WorkbookView(assignmentId: link.id).environmentObject(app)
        }
    }

    private func page(maxWidth: CGFloat, horizontal: CGFloat) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if app.stale {
                    Button("최신 기록을 불러오지 못했어요 · 다시 시도") { app.retrySync() }
                        .buttonStyle(PillButtonStyle(primary: false)).padding(.bottom, 12)
                }
                if app.pending && app.tab == .today { EnrollmentCard().padding(.bottom, 22) }
                switch app.tab {
                case .today: TodayView()
                case .schedule: ScheduleView()
                case .tasks: TasksView()
                case .report: ReportView()
                case .clinic: ClinicView()
                }
            }
            .frame(maxWidth: maxWidth, alignment: .leading)
            .padding(.horizontal, horizontal)
            .padding(.top, 22).padding(.bottom, 24)
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .id(app.tab)
        .refreshable { if !app.demo && !app.pending { await app.sync(initial: false) } }
    }
}

struct TopBar: View {
    @EnvironmentObject var app: AppModel
    let showBrand: Bool
    var body: some View {
        HStack(spacing: 8) {
            if showBrand {
                Text("Classnote").style(17, .medium, tracking: -0.03).foregroundStyle(Palette.ink)
                    .accessibilityLabel("차현종 영어 Classnote")
            }
            if app.demo {
                Text("체험").style(11).foregroundStyle(Palette.muted)
                    .padding(.horizontal, 8).padding(.vertical, 3).background(Capsule().fill(Palette.white))
            }
            Spacer()
            if !app.pending {
                RoundIconButton(icon: .ask, label: app.unread > 0 ? "선생님께 질문 · 새 답장 \(app.unread)개" : "선생님께 질문",
                                badge: app.unread > 0) { app.openChat() }
            }
            RoundIconButton(icon: .user, label: "내 계정") { app.sheet = .account }
        }
        .padding(.leading, 20).padding(.trailing, 16).frame(height: 60)
    }
}

/// Floating ink pill: the current tab is a white pill with its label, the rest are icons.
struct PillNav: View {
    @EnvironmentObject var app: AppModel
    var body: some View {
        HStack(spacing: 0) {
            ForEach(Tab.allCases) { tab in
                let selected = tab == app.tab
                Button { app.go(tab) } label: {
                    HStack(spacing: 6) {
                        LineIcon(kind: tab.icon).frame(width: 20, height: 20)
                        if selected { Text(tab.label).style(13, .medium).lineLimit(1).fixedSize() }
                    }
                    .foregroundStyle(selected ? Palette.ink : Palette.navIdle)
                    .padding(.leading, selected ? 14 : 0).padding(.trailing, selected ? 16 : 0)
                    .frame(maxWidth: selected ? nil : .infinity, minHeight: 52)
                    .background(Capsule().fill(selected ? Palette.white : Color.clear))
                    .contentShape(Capsule())
                }
                .buttonStyle(PressStyle())
                .accessibilityLabel(tab.label)
                .accessibilityAddTraits(selected ? [.isSelected] : [])
            }
        }
        .padding(6)
        .background(Capsule().fill(Palette.ink))
        .shadow(color: .black.opacity(0.12), radius: 14, y: 6)
        .animation(.easeOut(duration: 0.18), value: app.tab)
    }
}

/// iPad: the same ink surface as a tall rounded rail on the left.
struct Sidebar: View {
    @EnvironmentObject var app: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) {
                LineIcon(kind: .book).frame(width: 18, height: 18).foregroundStyle(Palette.ink)
                    .frame(width: 34, height: 34).background(Circle().fill(Palette.white))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Classnote").style(17, .medium, tracking: -0.03).foregroundStyle(Palette.white)
                    Text("차현종 영어").style(12).foregroundStyle(Palette.onDark)
                }
            }
            .padding(.horizontal, 10).padding(.bottom, 22)
            .accessibilityElement(children: .combine)
            ForEach(Tab.allCases) { tab in
                let selected = tab == app.tab
                Button { app.go(tab) } label: {
                    HStack(spacing: 12) {
                        LineIcon(kind: tab.icon).frame(width: 20, height: 20)
                        Text(tab.label).style(15, selected ? .medium : .regular)
                        Spacer()
                        if selected { Circle().fill(Palette.lime).frame(width: 7, height: 7) }
                    }
                    .foregroundStyle(selected ? Palette.ink : Palette.onDark)
                    .padding(.horizontal, 16).frame(minHeight: 50)
                    .background(Capsule().fill(selected ? Palette.white : Color.clear))
                    .contentShape(Capsule())
                }
                .buttonStyle(PressStyle())
                .accessibilityAddTraits(selected ? [.isSelected] : [])
            }
            Spacer()
            if !app.pending {
                Button { app.openChat() } label: {
                    HStack(spacing: 10) {
                        LineIcon(kind: .ask).frame(width: 20, height: 20)
                        Text("선생님께 질문").style(14, .medium)
                        Spacer()
                        if app.unread > 0 {
                            Text("\(app.unread)").style(12, .medium).foregroundStyle(Palette.ink)
                                .padding(.horizontal, 8).padding(.vertical, 3).background(Capsule().fill(Palette.lime))
                        }
                    }
                    .foregroundStyle(Palette.white)
                    .padding(.horizontal, 16).frame(minHeight: 48)
                    .overlay(Capsule().stroke(Color.white.opacity(0.28), lineWidth: 1))
                    .contentShape(Capsule())
                }
                .buttonStyle(PressStyle())
            }
        }
        .padding(14).padding(.vertical, 10)
        .frame(maxHeight: .infinity, alignment: .top)
        .background(RoundedRectangle(cornerRadius: 30, style: .continuous).fill(Palette.ink))
        .padding(.leading, 16).padding(.vertical, 12)
    }
}

struct EnrollmentCard: View {
    @EnvironmentObject var app: AppModel
    var body: some View {
        let info = app.enrollment ?? [:]
        let unlinked = info["status"].string == "unlinked"
        VStack(alignment: .leading, spacing: 0) {
            Text(unlinked ? "수업 기록을 연결해 주세요" : "선생님 확인을 기다리고 있어요").strong(17).foregroundStyle(Palette.ink)
            Text(unlinked ? "가입한 번호로 연결을 신청하면 미리 등록된 수업과 과제를 볼 수 있어요."
                 : "선생님이 본인을 확인하면 이곳에 내 수업과 과제가 표시돼요.")
                .style(14).foregroundStyle(Palette.muted).padding(.top, 6)
            if !info["phrase"].string.isEmpty {
                Text("기기 확인 문구").style(12).foregroundStyle(Palette.muted).padding(.top, 10)
                Text(info["phrase"].string).strong(19).foregroundStyle(Palette.ink).textSelection(.enabled)
            }
            if let local = try? NativeData.kstDateTime(info["expires"].string), !info["expires"].string.isEmpty {
                Text("확인 기한  " + local.prefix(16).replacingOccurrences(of: "T", with: " "))
                    .style(13).foregroundStyle(Palette.muted).padding(.top, 6)
            }
            Button(unlinked ? "수업 기록 연결 신청" : "연결 상태 확인") {
                Task { await app.checkEnrollment(link: unlinked, manual: true) }
            }
            .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 12)
        }
        .card()
    }
}
