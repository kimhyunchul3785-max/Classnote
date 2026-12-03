import Foundation

/// A small dynamic JSON value. The server state is passed around as-is (like org.json on Android),
/// so the iOS calculations can be checked one-to-one against lib/domain.mjs.
public enum JSON: Equatable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSON])
    case object([String: JSON])

    public static let emptyObject = JSON.object([:])

    // MARK: Reading

    public subscript(key: String) -> JSON {
        get { if case .object(let o) = self { return o[key] ?? .null }; return .null }
        set {
            if case .object(var o) = self { o[key] = newValue; self = .object(o) }
        }
    }

    public subscript(index: Int) -> JSON {
        if case .array(let a) = self, index >= 0, index < a.count { return a[index] }
        return .null
    }

    public var isNull: Bool { if case .null = self { return true }; return false }

    /// Like optString: strings as-is, numbers/bools rendered, null → "".
    public var string: String {
        switch self {
        case .string(let s): return s
        case .number(let n): return NativeData.num(n)
        case .bool(let b): return b ? "true" : "false"
        default: return ""
        }
    }

    public var bool: Bool {
        switch self {
        case .bool(let b): return b
        case .string(let s): return s.lowercased() == "true"
        default: return false
        }
    }

    public var double: Double? {
        switch self {
        case .number(let n): return n
        case .string(let s): return Double(s)
        default: return nil
        }
    }

    public var int: Int {
        guard let d = double, d.isFinite else { return 0 }
        return Int(d)
    }

    public var array: [JSON] { if case .array(let a) = self { return a }; return [] }
    public var object: [String: JSON]? { if case .object(let o) = self { return o }; return nil }
    public var isObject: Bool { object != nil }

    /// Non-null object rows of an array field, like NativeData.rows().
    public func rows(_ key: String) -> [JSON] { self[key].array.filter { $0.isObject } }

    public mutating func append(_ value: JSON, to key: String) {
        var list = self[key].array
        list.append(value)
        self[key] = .array(list)
    }

    // MARK: Conversion

    public static func parse(_ data: Data) throws -> JSON {
        try JSONDecoder().decode(JSON.self, from: data)
    }

    public func data(sorted: Bool = false) -> Data {
        let encoder = JSONEncoder()
        if sorted { encoder.outputFormatting = [.sortedKeys] }
        return (try? encoder.encode(self)) ?? Data("null".utf8)
    }
}

extension JSON: Codable {
    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let n = try? c.decode(Double.self) { self = .number(n) }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else if let a = try? c.decode([JSON].self) { self = .array(a) }
        else { self = .object(try c.decode([String: JSON].self)) }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .number(let n):
            if n.rounded() == n, abs(n) < 9.0e15 { try c.encode(Int64(n)) } else { try c.encode(n) }
        case .string(let s): try c.encode(s)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }
}

extension JSON: ExpressibleByStringLiteral, ExpressibleByBooleanLiteral, ExpressibleByFloatLiteral,
                ExpressibleByIntegerLiteral, ExpressibleByDictionaryLiteral, ExpressibleByArrayLiteral, ExpressibleByNilLiteral {
    public init(stringLiteral value: String) { self = .string(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(floatLiteral value: Double) { self = .number(value) }
    public init(integerLiteral value: Int) { self = .number(Double(value)) }
    public init(dictionaryLiteral elements: (String, JSON)...) {
        self = .object(Dictionary(elements, uniquingKeysWith: { _, b in b }))
    }
    public init(arrayLiteral elements: JSON...) { self = .array(elements) }
    public init(nilLiteral: ()) { self = .null }
}

public extension Optional where Wrapped == JSON {
    /// nil → JSON null.
    var json: JSON { self ?? .null }
}
