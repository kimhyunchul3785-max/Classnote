import SwiftUI

/// Student login, first-device proof and unlinked accounts (port of NativeAuth).
struct AuthView: View {
    @EnvironmentObject var app: AppModel
    @State private var input = ""
    @State private var picked = ""
    @FocusState private var focused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                brand.padding(.bottom, 56)
                content
                if !app.authMessage.isEmpty {
                    Text(app.authMessage).strong(14).foregroundStyle(Palette.ink).padding(.top, 12)
                        .accessibilityAddTraits(.updatesFrequently)
                }
                Rectangle().fill(Palette.line).frame(height: 1).padding(.top, 22)
                Button("학생 화면 체험하기") {
                    if !app.authBusy { focused = false; app.startDemo() }
                }
                .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 8)
                Button("선생님 로그인") {
                    if !app.authBusy { focused = false; app.openTeacher() }
                }
                .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 8)
            }
            .padding(.horizontal, 20).padding(.top, 26).padding(.bottom, 28)
            .frame(maxWidth: 480)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .onChange(of: app.authPhase) { _ in input = "" }
    }

    private var brand: some View {
        HStack(spacing: 8) {
            LineIcon(kind: .book).frame(width: 20, height: 20).foregroundStyle(Palette.white)
                .frame(width: 32, height: 32).background(Circle().fill(Palette.ink))
            Text("Classnote").style(20, .medium, tracking: -0.03).foregroundStyle(Palette.ink)
            Text("차현종 영어").style(14).foregroundStyle(Palette.muted).padding(.leading, 1)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var content: some View {
        switch app.authPhase {
        case .join:
            let name = app.authEnrollment["name"].string
            if app.authEnrollment["status"].string == "invited" {
                ScreenHeader(title: (name.isEmpty ? "" : name + " 학생, ") + "반가워요",
                             subtitle: "아래 버튼을 누르면 가입이 끝나요. 번호나 비밀번호를 입력하지 않아도 돼요.")
                primary("바로 시작하기") { app.acceptInvite() }
            } else {
                ScreenHeader(title: "초대를 확인하고 있어요", subtitle: "잠시만 기다려 주세요.")
            }
        case .signup:
            ScreenHeader(title: "처음 오셨네요", subtitle: "이름과 소속 반만 고르면 가입이 끝나고, 반 수업이 바로 보여요.")
            field(label: "이름", hint: "본인 이름", keyboard: .default, content: .name) { focused = false }
            Text("휴대폰 번호").strong(14).foregroundStyle(Palette.ink).padding(.top, 18).padding(.bottom, 8)
            numberCard
            Text("소속 반").strong(14).foregroundStyle(Palette.ink).padding(.top, 18)
            ForEach(app.authClasses.map { ClassChoice(name: $0["name"].string, schedule: $0["schedule"].string) }) { choice($0) }
            primary("가입하고 시작하기") { app.signup(name: input, className: picked) }
            secondary("가입 코드가 있어요") { app.showCode() }
            switchNumber
        case .code:
            ScreenHeader(title: "가입 코드를 입력하세요", subtitle: "이미 명단에 있는 번호는 선생님께 받은 숫자 6자리로 확인해요. 이 기기에서 한 번만 입력하면 돼요.")
            numberCard.padding(.bottom, 18)
            field(label: "가입 코드", hint: "숫자 6자리", keyboard: .numberPad, content: .oneTimeCode) { app.useCode(input) }
                // 여섯 자리를 다 넣으면 버튼을 누르지 않아도 바로 확인한다.
                .onChange(of: input) { typed in
                    if typed.count > 6 { input = String(typed.prefix(6)) }
                    else if typed.count == 6 && !app.authBusy { app.useCode(typed) }
                }
            primary("시작하기") { app.useCode(input) }
            secondary("코드가 없어요") { app.enroll() }
            secondary("이름과 소속 반으로 가입") { app.openSignup() }
            switchNumber
        case .sms:
            ScreenHeader(title: "휴대폰 인증", subtitle: "문자로 받은 인증번호를 입력해 주세요.")
            field(label: "인증번호", hint: "인증번호", keyboard: .numberPad, content: .oneTimeCode) { app.verify(input) }
            primary("인증하기") { app.verify(input) }
            switchNumber
        case .pending:
            let manual = app.authEnrollment["method"].string != "sms"
            ScreenHeader(title: "가입이 완료됐어요", subtitle: manual
                         ? "선생님께 아래 기기 확인 문구를 보여주세요. 확인 후 수업과 과제가 연결돼요."
                         : "휴대폰 인증을 마쳤어요. 선생님이 명단을 확인하면 수업과 과제가 연결돼요.")
            if manual && !app.authEnrollment["phrase"].string.isEmpty {
                VStack(alignment: .leading, spacing: 5) {
                    Text("기기 확인 문구").style(14).foregroundStyle(Palette.muted)
                    Text(app.authEnrollment["phrase"].string).strong(20).foregroundStyle(Palette.ink).textSelection(.enabled)
                }
                .card()
            }
            let until = expiry(app.authEnrollment["expires"].string)
            if !until.isEmpty { Text("신청 기한 · " + until).style(14).foregroundStyle(Palette.muted).padding(.top, 10) }
            primary("내 홈 열기") { app.leaveRestricted() }
            secondary("연결 상태 새로고침") { app.refreshStatus() }
            secondary("이름과 소속 반으로 가입") { app.openSignup() }
            secondary("가입 코드 입력") { app.showCode() }
            switchNumber
        case .unlinked:
            ScreenHeader(title: "내 계정으로 접속했어요", subtitle: "내 홈을 바로 열 수 있어요. 배정된 수업이 있으면 기록 연결을 신청하세요.")
            numberCard
            primary("내 홈 열기") { app.leaveRestricted() }
            secondary("수업 기록 연결 신청") { app.enroll() }
            secondary("이름과 소속 반으로 가입") { app.openSignup() }
            secondary("가입 코드 입력") { app.showCode() }
            switchNumber
        case .login:
            ScreenHeader(title: "학생 로그인", subtitle: "내 휴대폰 번호로 수업 일정과 과제를 확인하세요.")
            field(label: "학생 휴대폰 번호", hint: "010-0000-0000", keyboard: .phonePad, content: .telephoneNumber) {
                app.loginWithPhone(input)
            }
            .onAppear { if input.isEmpty && !app.phone.isEmpty { input = app.displayPhone } }
            Text("처음이면 다음 화면에서 이름과 소속 반을 골라 가입해요.").style(14).foregroundStyle(Palette.muted).padding(.top, 8)
            primary("내 번호로 시작") { app.loginWithPhone(input) }
        }
    }

    private struct ClassChoice: Identifiable {
        let name: String, schedule: String
        var id: String { name }
    }

    /// 반 하나. 고른 반은 검정으로 채운다.
    private func choice(_ item: ClassChoice) -> some View {
        let on = picked == item.name
        return Button {
            focused = false
            if !app.authBusy { picked = item.name }
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.name).strong(16).foregroundStyle(on ? Palette.white : Palette.ink)
                Text(item.schedule).style(14).foregroundStyle(on ? Color(white: 0.84) : Palette.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20).padding(.vertical, 13)
            .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(on ? Palette.ink : Palette.white))
        }
        .buttonStyle(.plain)
        .padding(.top, 8)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var numberCard: some View {
        Text(app.displayPhone).strong(18).foregroundStyle(Palette.ink).card()
    }

    private func field(label: String, hint: String, keyboard: UIKeyboardType, content: UITextContentType,
                       submit: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).strong(14).foregroundStyle(Palette.ink)
            TextField(hint, text: $input)
                .keyboardType(keyboard)
                .textContentType(content)
                .font(.system(size: 16))
                .foregroundStyle(Palette.ink)
                .focused($focused)
                .submitLabel(.done)
                .onSubmit { if !app.authBusy { submit() } }
                .disabled(app.authBusy)
                .padding(.horizontal, 20).frame(minHeight: 52)
                .background(Capsule().fill(Palette.white))
                .accessibilityLabel(label)
        }
    }

    private func primary(_ label: String, action: @escaping () -> Void) -> some View {
        Button(app.authBusy ? "확인 중…" : label) {
            focused = false
            if !app.authBusy { action() }
        }
        .buttonStyle(PillButtonStyle())
        .disabled(app.authBusy)
        .padding(.top, 18)
    }

    private func secondary(_ label: String, action: @escaping () -> Void) -> some View {
        Button(label) { if !app.authBusy { action() } }
            .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 8)
    }

    private var switchNumber: some View {
        secondary("다른 번호로 시작") { input = ""; app.switchNumber() }
    }

    private func expiry(_ iso: String) -> String {
        guard !iso.isEmpty, let local = try? NativeData.kstDateTime(iso) else { return "" }
        let m = Int(local.dropFirst(5).prefix(2)) ?? 0, d = Int(local.dropFirst(8).prefix(2)) ?? 0
        return "\(m)월 \(d)일 " + local.dropFirst(11).prefix(5) + "까지"
    }
}
