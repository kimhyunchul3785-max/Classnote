import SwiftUI
import WebKit

/// 선생님 모드. The teacher works in the same Classnote teacher web (/?view=teacher) as on the PC, so the
/// access-key login, 운영 홈, 학생 명단, 시간표, 과제·점수, 클리닉 and 질문함 are identical in the app and on the web.
/// The teacher session cookie stays in the default (persistent) web data store for the Classnote host, which is
/// separate from the student app's Keychain cookies. When the page switches to the student view (학생 tab on the
/// login form, or 학생 화면 체험), the app returns to its native student screens.
struct TeacherView: View {
    @EnvironmentObject var app: AppModel
    @StateObject private var page = TeacherPage()

    var body: some View {
        ZStack {
            Color.white.ignoresSafeArea()
            TeacherWebPage(page: page) { demo in app.leaveTeacher(demo: demo) }
                .opacity(page.failed ? 0 : 1)
            if page.loading && !page.failed {
                ProgressView().tint(Palette.ink)
            }
            if page.failed {
                VStack(spacing: 0) {
                    Text("선생님 화면을 열지 못했어요.\n인터넷 연결을 확인한 뒤 다시 시도해 주세요.")
                        .style(14).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                    Button("다시 시도") { page.reload() }.buttonStyle(PillButtonStyle()).padding(.top, 18)
                    Button("학생 로그인으로") { app.leaveTeacher(demo: false) }
                        .buttonStyle(PillButtonStyle(primary: false)).padding(.top, 8)
                }
                .padding(24).frame(maxWidth: 480)
            }
        }
    }
}

@MainActor
final class TeacherPage: ObservableObject {
    @Published var loading = true
    @Published var failed = false
    weak var web: WKWebView?

    func reload() {
        failed = false
        loading = true
        if let web, web.url != nil, web.url?.absoluteString != "about:blank" { web.reload() }
        else { web?.load(URLRequest(url: TeacherWebPage.start)) }
    }
}

struct TeacherWebPage: UIViewRepresentable {
    static let start = URL(string: "https://\(API.host)/?view=teacher")!
    let page: TeacherPage
    let leave: (Bool) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(page: page, leave: leave) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let web = WKWebView(frame: .zero, configuration: config)
        WebPrinter.attach(to: web)
        TeacherPush.attach(to: web)
        web.navigationDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = .white
        web.scrollView.backgroundColor = .white
        page.web = web
        context.coordinator.watch(web)
        web.load(URLRequest(url: TeacherWebPage.start))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.observation = nil
        uiView.stopLoading()
        uiView.configuration.userContentController.removeAllScriptMessageHandlers()
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        let page: TeacherPage
        let leave: (Bool) -> Void
        var observation: NSKeyValueObservation?
        private var left = false

        init(page: TeacherPage, leave: @escaping (Bool) -> Void) { self.page = page; self.leave = leave }

        private static func ours(_ url: URL?) -> Bool { url?.scheme == "https" && url?.host == API.host }
        private static func query(_ url: URL, _ name: String) -> String? {
            URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == name }?.value
        }

        /// The web app changes views with history.replaceState, which only shows up as a URL change.
        func watch(_ web: WKWebView) {
            observation = web.observe(\.url, options: [.new]) { [weak self] web, _ in
                guard let url = web.url else { return }
                DispatchQueue.main.async { self?.check(url) }
            }
        }

        @discardableResult private func check(_ url: URL) -> Bool {
            guard Coordinator.ours(url), Coordinator.query(url, "view") == "student" else { return false }
            if !left {
                left = true
                let demo = Coordinator.query(url, "demo") == "1"
                DispatchQueue.main.async { self.leave(demo) }
            }
            return true
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if let url = action.request.url, Coordinator.ours(url) {
                decisionHandler(check(url) ? .cancel : .allow); return
            }
            if let url = action.request.url, ["https", "http", "mailto", "tel"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            Task { @MainActor in page.loading = false }
        }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            failed(error)
        }
        private func failed(_ error: Error) {
            if (error as NSError).code == NSURLErrorCancelled { return }
            Task { @MainActor in page.loading = false; page.failed = true }
        }
    }
}
