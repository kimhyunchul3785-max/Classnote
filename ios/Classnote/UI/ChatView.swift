import SwiftUI
import VisionKit
import WebKit

/// 질문 메신저. With the server's built-in store (the current setup) the conversation is drawn natively
/// over chat/messages, chat/send and chat/read. If the server switches to Stream Chat, the same web page
/// the Android app uses is shown instead. The demo keeps a local conversation that is never sent.
struct ChatMessage: Identifiable, Equatable {
    var id: String
    var mine: Bool
    var text: String
    var at: Double            // ms since 1970
    var sending = false
    var failed = false
}

@MainActor
final class ChatModel: ObservableObject {
    enum Mode: Equatable { case loading, builtin, stream, demo, unavailable(String) }
    @Published var mode: Mode = .loading
    @Published var messages: [ChatMessage] = []
    @Published var teacherRead: Double = 0
    @Published var hasMore = false
    @Published var error = ""
    private let api: API
    private var poller: Task<Void, Never>?
    private var loadingMore = false

    init(api: API, demo: Bool) {
        self.api = api
        if demo {
            let now = Date().timeIntervalSince1970 * 1000
            messages = [
                ChatMessage(id: "d1", mine: true, text: "선생님, 오늘 과제 3번에서 관계대명사 what이 왜 주어 자리에 오는지 헷갈려요.", at: now - 95 * 60000),
                ChatMessage(id: "d2", mine: false, text: "좋은 질문이에요. what이 이끄는 절 전체가 명사 역할을 해서 문장의 주어가 될 수 있어요. 수업 때 예문 두 개 더 같이 볼게요.", at: now - 80 * 60000),
            ]
            teacherRead = now - 80 * 60000
            mode = .demo
        }
    }

    func start() {
        guard mode == .loading || mode == .builtin else { return }
        poller?.cancel()
        poller = Task { [weak self] in
            guard let self else { return }
            if self.mode == .loading {
                do {
                    let probe = try await self.api.post("chat/unread")
                    if !probe["enabled"].bool { self.mode = .unavailable("메신저가 아직 준비되지 않았어요."); return }
                    self.mode = probe["mode"].string == "stream" ? .stream : .builtin
                } catch {
                    self.mode = .unavailable(error.localizedDescription); return
                }
            }
            guard self.mode == .builtin else { return }
            while !Task.isCancelled {
                await self.refresh()
                try? await Task.sleep(nanoseconds: 4_000_000_000)
            }
        }
    }

    func stop() { poller?.cancel(); poller = nil }

    private static func parse(_ row: JSON) -> ChatMessage {
        ChatMessage(id: row["id"].string, mine: row["sender"].string == "student", text: row["text"].string, at: row["at"].double ?? 0)
    }

    func refresh() async {
        do {
            let result = try await api.post("chat/messages")
            let latest = result["messages"].array.map(ChatModel.parse)
            let pendingLocal = messages.filter { $0.sending || $0.failed }
            // Keep older pages already loaded; replace the newest page with the server's copy.
            let oldest = latest.first?.at ?? .infinity
            let older = messages.filter { !$0.sending && !$0.failed && $0.at < oldest }
            if messages.isEmpty { hasMore = result["hasMore"].bool }
            let merged = older + latest + pendingLocal
            if merged != messages { messages = merged }
            teacherRead = result["read"]["teacher"].double ?? teacherRead
            error = ""
            if latest.contains(where: { !$0.mine }) { _ = try? await api.post("chat/read") }
        } catch {
            if messages.isEmpty { self.error = error.localizedDescription }
        }
    }

    func loadMore() async {
        guard mode == .builtin, hasMore, !loadingMore, let first = messages.first(where: { !$0.sending }) else { return }
        loadingMore = true
        defer { loadingMore = false }
        if let result = try? await api.post("chat/messages", ["before": .number(first.at)]) {
            messages = result["messages"].array.map(ChatModel.parse) + messages
            hasMore = result["hasMore"].bool
        }
    }

    func send(_ raw: String) {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        let local = ChatMessage(id: "local-" + UUID().uuidString, mine: true, text: text, at: Date().timeIntervalSince1970 * 1000, sending: true)
        messages.append(local)
        if mode == .demo {
            messages[messages.count - 1].sending = false
            Task {
                try? await Task.sleep(nanoseconds: 1_400_000_000)
                let now = Date().timeIntervalSince1970 * 1000
                teacherRead = now
                messages.append(ChatMessage(id: "r\(Int(now))", mine: false,
                                            text: "(체험용 자동 답장) 질문 잘 받았어요. 실제 앱에서는 선생님이 PC에서 직접 답장해요.", at: now))
            }
            return
        }
        Task {
            do {
                let result = try await api.post("chat/send", ["text": .string(text)])
                if let i = messages.firstIndex(where: { $0.id == local.id }) { messages[i] = ChatModel.parse(result["message"]) }
            } catch {
                if let i = messages.firstIndex(where: { $0.id == local.id }) {
                    messages[i].sending = false
                    messages[i].failed = true
                }
                self.error = error.localizedDescription
            }
        }
    }

    func retry(_ message: ChatMessage) {
        messages.removeAll { $0.id == message.id }
        send(message.text)
    }
}

struct ChatView: View {
    @EnvironmentObject var app: AppModel
    @StateObject private var chat: ChatModel
    @State private var draft = ""
    @FocusState private var focused: Bool
    let demo: Bool

    init(demo: Bool) {
        self.demo = demo
        _chat = StateObject(wrappedValue: ChatModel(api: AppModel.sharedAPI, demo: demo))
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            switch chat.mode {
            case .loading:
                Spacer(); ProgressView().tint(Palette.ink); Spacer()
            case .unavailable(let message):
                Spacer()
                Text("메신저를 열지 못했어요.\n" + message).style(14).foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center).padding(24)
                Spacer()
            case .stream:
                StreamChatPage()
            case .builtin, .demo:
                conversation
                compose
            }
        }
        .frame(maxWidth: 760)
        .frame(maxWidth: .infinity)
        .background(Palette.bg.ignoresSafeArea())
        .onAppear { chat.start() }
        .onDisappear { chat.stop() }
    }

    private var header: some View {
        HStack(spacing: 10) {
            RoundIconButton(icon: .back, label: "뒤로", iconSize: 22) { app.closeChat() }
            Text("차").style(14, .medium).foregroundStyle(Palette.white)
                .frame(width: 38, height: 38).background(Circle().fill(Palette.ink))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text("차현종 선생님").style(16, .medium).foregroundStyle(Palette.ink)
                Text(demo ? "체험 대화 · 실제로 전송되지 않아요" : "수업·과제 질문을 남기면 확인 후 답장해요")
                    .style(12).foregroundStyle(Palette.muted)
            }
            Spacer()
        }
        .padding(.leading, 10).padding(.trailing, 16).padding(.vertical, 8)
    }

    private var conversation: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    if chat.hasMore {
                        Button("이전 메시지 보기") { Task { await chat.loadMore() } }
                            .buttonStyle(PillButtonStyle(primary: false, compact: true)).padding(.vertical, 8)
                    }
                    if chat.messages.isEmpty {
                        Text(chat.error.isEmpty ? "모르는 문제나 과제 범위를 편하게 물어보세요.\n선생님이 확인 후 답장해요." : chat.error)
                            .style(14).foregroundStyle(Palette.muted).multilineTextAlignment(.center).padding(.top, 60)
                    }
                    ForEach(Array(chat.messages.enumerated()), id: \.element.id) { index, message in
                        let next = index + 1 < chat.messages.count ? chat.messages[index + 1] : nil
                        let tail = next == nil || next!.mine != message.mine || next!.at - message.at > 5 * 60000
                        bubble(message, tail: tail).id(message.id)
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: chat.messages.last?.id) { id in
                if let id { withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(id, anchor: .bottom) } }
            }
            .onAppear { if let id = chat.messages.last?.id { proxy.scrollTo(id, anchor: .bottom) } }
        }
    }

    private func bubble(_ m: ChatMessage, tail: Bool) -> some View {
        VStack(alignment: m.mine ? .trailing : .leading, spacing: 4) {
            Text(m.text).style(15).foregroundStyle(m.mine ? Palette.white : Palette.ink)
                .textSelection(.enabled)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(m.mine ? Palette.ink : Palette.white))
            if tail {
                if m.failed {
                    Button("전송 실패 · 다시 보내기") { chat.retry(m) }.font(.system(size: 12)).foregroundStyle(Palette.ink)
                } else {
                    Text(m.sending ? "보내는 중" : ((m.mine && chat.teacherRead >= m.at ? "읽음 · " : "") + timeLabel(m.at)))
                        .style(11).foregroundStyle(Palette.muted)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: m.mine ? .trailing : .leading)
        .padding(m.mine ? .leading : .trailing, 48)
        .accessibilityElement(children: .combine)
        .accessibilityLabel((m.mine ? "나: " : "선생님: ") + m.text)
    }

    private func timeLabel(_ ms: Double) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ko_KR")
        f.timeZone = TimeZone(identifier: "Asia/Seoul")
        let date = Date(timeIntervalSince1970: ms / 1000)
        f.dateFormat = NativeData.kst(date).prefix(10) == NativeData.today() ? "a h:mm" : "M월 d일 a h:mm"
        return f.string(from: date)
    }

    private var compose: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("궁금한 점을 적어 보세요", text: $draft, axis: .vertical)
                .lineLimit(1...5)
                .font(.system(size: 15))
                .focused($focused)
                .padding(.horizontal, 18).padding(.vertical, 13)
                .background(RoundedRectangle(cornerRadius: 24, style: .continuous).fill(Palette.white))
                .onChange(of: draft) { value in if value.count > 2000 { draft = String(value.prefix(2000)) } }
                .accessibilityLabel("메시지")
            Button {
                chat.send(draft)
                draft = ""
            } label: {
                LineIcon(kind: .send).frame(width: 20, height: 20).foregroundStyle(Palette.white)
                    .frame(width: 48, height: 48).background(Circle().fill(Palette.ink))
            }
            .buttonStyle(PressStyle())
            .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .opacity(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.5 : 1)
            .accessibilityLabel("보내기")
        }
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 10)
    }
}

/// 워크북 풀이와 채점 결과. The student web page is shown so grading and extras match the web exactly.
struct WorkbookView: View {
    @EnvironmentObject var app: AppModel
    let assignmentId: String
    @State private var page = PageHandle()
    @State private var closing = false
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                RoundIconButton(icon: .back, label: "뒤로", iconSize: 22) { close() }
                VStack(alignment: .leading, spacing: 3) {
                    Text("워크북").strong(16).foregroundStyle(Palette.ink)
                    Text("제출하면 바로 채점하고 추가문항을 받아요").style(12).foregroundStyle(Palette.muted)
                }
                Spacer(minLength: 0)
            }
            .padding(.leading, 10).padding(.trailing, 16).padding(.vertical, 8)
            StreamChatPage(query: [URLQueryItem(name: "workbook", value: assignmentId)] + (app.demo ? [URLQueryItem(name: "demo", value: "1")] : []), page: page)
        }
        .background(Palette.bg.ignoresSafeArea())
    }

    /// 방금 쓴 답까지 서버에 저장한 뒤 닫는다. 연결이 느리면 2초 뒤에 그대로 닫는다.
    private func close() {
        if closing { return }
        closing = true
        page.web?.callAsyncJavaScript("if (window.cnSaveWorkbook) { await window.cnSaveWorkbook(); } return true;",
                                      arguments: [:], in: nil, in: .page) { _ in app.closeWorkbook() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { app.closeWorkbook() }
    }
}

final class PageHandle { weak var web: WKWebView? }

/// Stream mode: the Classnote student web messenger, with only this app's session cookie for the same host.
struct StreamChatPage: UIViewRepresentable {
    var query = [URLQueryItem(name: "chat", value: "1")]
    var page: PageHandle?

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let web = WKWebView(frame: .zero, configuration: config)
        page?.web = web
        web.navigationDelegate = context.coordinator
        if page != nil { WebPrinter.attach(to: web) }
        // 워크북의 '사진 찍기'가 iPhone 문서 스캔 화면을 열게 한다. 웹은 window.cnScan이 있으면 카메라 대신 이것을 쓴다.
        if page != nil, VNDocumentCameraViewController.isSupported {
            let scripts = web.configuration.userContentController
            scripts.addScriptMessageHandler(context.coordinator.scanner, contentWorld: .page, name: "cnScan")
            scripts.addUserScript(WKUserScript(source: "window.cnScan = () => window.webkit.messageHandlers.cnScan.postMessage(null);",
                                               injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        web.isOpaque = false
        web.backgroundColor = UIColor(Palette.bg)
        var parts = URLComponents(string: "https://\(API.host)/")!
        parts.queryItems = [URLQueryItem(name: "view", value: "student")] + query
        let url = parts.url!
        if let session = AppModel.sharedAPI.sessionCookie,
           let cookie = HTTPCookie(properties: [.name: session.name, .value: session.value, .domain: API.host, .path: "/",
                                                .secure: "TRUE", HTTPCookiePropertyKey("HttpOnly"): "TRUE"]) {
            config.websiteDataStore.httpCookieStore.setCookie(cookie) { web.load(URLRequest(url: url)) }
        } else {
            web.load(URLRequest(url: url))
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.stopLoading()
        uiView.configuration.userContentController.removeAllScriptMessageHandlers()
        uiView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            for c in cookies { uiView.configuration.websiteDataStore.httpCookieStore.delete(c) }
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        let scanner = SheetScanner()
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if let url = action.request.url, url.scheme == "https", url.host == API.host { decisionHandler(.allow); return }
            if let url = action.request.url, ["https", "http", "mailto", "tel"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }
}

/// 답안지 문서 스캔. Shows the system document camera, which finds the paper's edges and flattens it,
/// and answers the page with base64 JPEGs. An empty list means the student cancelled.
final class SheetScanner: NSObject, WKScriptMessageHandlerWithReply, VNDocumentCameraViewControllerDelegate {
    private var reply: ((Any?, String?) -> Void)?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == API.host, reply == nil,
              var top = message.webView?.window?.rootViewController else { replyHandler(nil, "unavailable"); return }
        while let next = top.presentedViewController { top = next }
        reply = replyHandler
        let camera = VNDocumentCameraViewController()
        camera.delegate = self
        top.present(camera, animated: true)
    }

    private func finish(_ controller: UIViewController, _ pages: [String]?, _ error: String? = nil) {
        controller.dismiss(animated: true)
        reply?(pages, error)
        reply = nil
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
        var pages: [String] = []
        for index in 0..<min(scan.pageCount, 4) {
            autoreleasepool {
                if let jpeg = SheetScanner.jpeg(scan.imageOfPage(at: index)) { pages.append(jpeg.base64EncodedString()) }
            }
        }
        finish(controller, pages)
    }
    func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) { finish(controller, []) }
    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
        finish(controller, nil, "failed")
    }

    /// The page works at 3600 px on the long side, so a larger picture only costs time.
    private static func jpeg(_ image: UIImage) -> Data? {
        let width = image.size.width * image.scale, height = image.size.height * image.scale
        let ratio = min(1, 3600 / max(width, height, 1))
        let size = CGSize(width: (width * ratio).rounded(), height: (height * ratio).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.88) { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }
}
