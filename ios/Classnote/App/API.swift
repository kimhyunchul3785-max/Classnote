import Foundation
import Security

/// HTTPS client for the Classnote student API (same server and rules as android/.../NativeApi.java).
/// Only this server's four __Host- cookies are kept, in the Keychain (this device only).
actor API {
    static let host = "cha-english-classnote.ditton.chatgpt.site"
    static let cookieNames = ["__Host-cn_session", "__Host-cn_device", "__Host-cn_enroll", "__Host-cn_signup"]
    private static let maxResponseBytes = 8 * 1024 * 1024

    struct Failure: Error, LocalizedError {
        let status: Int
        let reason: String
        let message: String
        var errorDescription: String? { message }
    }

    private let session: URLSession
    private let jar = CookieJar()

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 14
        config.waitsForConnectivity = false
        session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    private static let allowed = try! NSRegularExpression(pattern:
        "^(state(\\?since=[0-9]+)?|action|chat/(unread|messages|send|read)|auth/(student|join|signup|classes|enroll|enroll-status|enroll-verify|logout|forget))$")

    func get(_ path: String) async throws -> JSON { try await request(path, body: nil) }
    func post(_ path: String, _ body: JSON = [:]) async throws -> JSON { try await request(path, body: body) }

    private func request(_ path: String, body: JSON?) async throws -> JSON {
        let ns = path as NSString
        guard API.allowed.firstMatch(in: path, range: NSRange(location: 0, length: ns.length)) != nil,
              let url = URL(string: "https://\(API.host)/api/\(path)") else {
            throw Failure(status: 0, reason: "ROUTE", message: "지원하지 않는 수업 요청입니다.")
        }
        var req = URLRequest(url: url)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        let cookies = jar.header()
        if !cookies.isEmpty { req.setValue(cookies, forHTTPHeaderField: "Cookie") }
        if let body {
            req.httpMethod = "POST"
            req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
            req.httpBody = body.data()
        }
        let data: Data, response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch let error as URLError where error.code == .timedOut {
            throw Failure(status: 0, reason: "TIMEOUT", message: "서버 응답이 늦어지고 있어요. 다시 시도해 주세요.")
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw Failure(status: 0, reason: "NETWORK", message: "수업 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.")
        }
        guard let http = response as? HTTPURLResponse else {
            throw Failure(status: 0, reason: "RESPONSE", message: "수업 서버의 응답을 읽지 못했어요. 다시 시도해 주세요.")
        }
        let status = http.statusCode
        if (300..<400).contains(status) {
            throw Failure(status: status, reason: "SITE_ACCESS", message: "수업 서버 주소에서 로그인을 요청했어요. 선생님께 앱 접속 주소를 확인해 주세요.")
        }
        let type = (http.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
        guard type.hasPrefix("application/json") else {
            throw Failure(status: status, reason: "SITE_ACCESS", message: "수업 서버에서 앱 접속을 허용하지 않았어요. 선생님께 확인해 주세요.")
        }
        jar.accept(http.value(forHTTPHeaderField: "Set-Cookie"))
        if data.count > API.maxResponseBytes {
            throw Failure(status: status, reason: "RESPONSE_SIZE", message: "수업 자료가 너무 커서 불러오지 못했어요.")
        }
        guard let result = try? JSON.parse(data), result.isObject else {
            throw Failure(status: status, reason: "RESPONSE", message: "수업 서버의 응답을 읽지 못했어요. 다시 시도해 주세요.")
        }
        if !(200..<300).contains(status) {
            let message = result["error"].string
            throw Failure(status: status, reason: result["reason"].string,
                          message: message.isEmpty ? "요청을 처리하지 못했어요." : message)
        }
        return result
    }

    nonisolated var hasSession: Bool { CookieJar().has("__Host-cn_session") }
    nonisolated var hasEnrollment: Bool { let j = CookieJar(); return j.has("__Host-cn_enroll") || j.has("__Host-cn_signup") }

    /// The signed-in session cookie for the messenger web view on the same host. Nil when signed out.
    nonisolated var sessionCookie: (name: String, value: String)? {
        let j = CookieJar()
        guard let value = j.value("__Host-cn_session") else { return nil }
        return ("__Host-cn_session", value)
    }
}

/// Server credentials, stored as one Keychain item that never leaves this device.
final class CookieJar: @unchecked Sendable {
    private struct Entry: Codable { var value: String; var expires: Date }
    private static let service = "kr.chaenglish.student.api"
    private static let account = "cookies"
    private static let lock = NSLock()

    private func load() -> [String: Entry] {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: CookieJar.service,
            kSecAttrAccount as String: CookieJar.account, kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data,
              let entries = try? JSONDecoder().decode([String: Entry].self, from: data) else { return [:] }
        return entries
    }

    private func save(_ entries: [String: Entry]) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: CookieJar.service,
            kSecAttrAccount as String: CookieJar.account,
        ]
        let data = (try? JSONEncoder().encode(entries)) ?? Data()
        let update: [String: Any] = [kSecValueData as String: data,
                                     kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(base as CFDictionary, update as CFDictionary) == errSecItemNotFound {
            SecItemAdd(base.merging(update) { $1 } as CFDictionary, nil)
        }
    }

    private static func valid(_ value: String) -> Bool {
        value.count == 64 && value.allSatisfy { ("0"..."9").contains($0) || ("a"..."f").contains($0) }
    }

    func value(_ name: String) -> String? {
        CookieJar.lock.lock(); defer { CookieJar.lock.unlock() }
        guard let e = load()[name], e.expires > Date(), CookieJar.valid(e.value) else { return nil }
        return e.value
    }

    func has(_ name: String) -> Bool { value(name) != nil }

    func header() -> String {
        CookieJar.lock.lock(); defer { CookieJar.lock.unlock() }
        let entries = load(), now = Date()
        return API.cookieNames.compactMap { name in
            guard let e = entries[name], e.expires > now, CookieJar.valid(e.value) else { return nil }
            return name + "=" + e.value
        }.joined(separator: "; ")
    }

    /// Accept only this server's host-only, Secure, HttpOnly, Path=/ cookies with Max-Age.
    func accept(_ headerValue: String?) {
        guard let headerValue, !headerValue.isEmpty else { return }
        CookieJar.lock.lock(); defer { CookieJar.lock.unlock() }
        var entries = load()
        var changed = false
        // Some HTTP stacks combine repeat headers. Split only before this server's cookie names.
        let splitter = try! NSRegularExpression(pattern: ",\\s*(?=__Host-cn_[a-z]+=)")
        let marked = splitter.stringByReplacingMatches(in: headerValue, range: NSRange(location: 0, length: (headerValue as NSString).length),
                                                       withTemplate: "\u{1F}")
        for cookie in marked.split(separator: "\u{1F}") {
            let bits = cookie.split(separator: ";", omittingEmptySubsequences: false).map { String($0) }
            guard let first = bits.first, let eq = first.firstIndex(of: "="), eq != first.startIndex else { continue }
            let name = first[..<eq].trimmingCharacters(in: .whitespaces)
            let value = first[first.index(after: eq)...].trimmingCharacters(in: .whitespaces)
            guard API.cookieNames.contains(name) else { continue }
            var root = false, secure = false, httpOnly = false, domain = false
            var maxAge: Int64 = -1
            for part in bits.dropFirst() {
                let p = part.trimmingCharacters(in: .whitespaces).lowercased()
                if p == "secure" { secure = true }
                if p == "httponly" { httpOnly = true }
                if p == "path=/" { root = true }
                if p.hasPrefix("domain=") { domain = true }
                if p.hasPrefix("max-age=") { maxAge = Int64(p.dropFirst(8)) ?? -2 }
            }
            if domain || !root || !secure || !httpOnly || maxAge < 0 { continue }
            if maxAge == 0 {
                entries[name] = nil
            } else {
                guard CookieJar.valid(value) else { continue }
                entries[name] = Entry(value: value, expires: Date().addingTimeInterval(TimeInterval(min(maxAge, 366 * 86400))))
            }
            changed = true
        }
        if changed { save(entries) }
    }
}
