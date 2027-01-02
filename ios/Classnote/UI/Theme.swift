import SwiftUI

/// Mono soft palette (same values as android Ui.java): fog ground, white cards, one ink and a single lime point.
enum Palette {
    static let ink = Color(hex: 0x141414)
    static let white = Color.white
    static let gray = Color(hex: 0x414141)
    static let muted = Color(hex: 0x5E5E5B)
    static let light = Color(hex: 0xF4F4F2)
    static let line = Color(hex: 0xDCDCD8)
    static let bg = Color(hex: 0xECECEA)
    static let outline = Color(hex: 0xC4C4C0)
    static let onDark = Color(hex: 0xC9C9C5)
    static let navIdle = Color(hex: 0xA3A39F)
    static let dim = Color(hex: 0xB5B5B1)
    static let faint = Color(hex: 0x8A8A86)
    static let lime = Color(hex: 0xD6F25C)
}

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255, opacity: opacity)
    }
}

/// Type scale from the design rules: title 32–34 Light, figures 44–56 Thin/ExtraLight, section 16 SemiBold,
/// card title 15 Medium, body 14, secondary 12–13 gray. Sizes scale with Dynamic Type.
struct TextStyle: ViewModifier {
    let size: CGFloat
    let weight: Font.Weight
    let tracking: CGFloat
    func body(content: Content) -> some View {
        content
            .font(.system(size: size, weight: weight))
            .tracking(size * tracking)
    }
}

extension View {
    func style(_ size: CGFloat, _ weight: Font.Weight = .regular, tracking: CGFloat = -0.012) -> some View {
        modifier(TextStyle(size: size, weight: weight, tracking: tracking))
    }
    func strong(_ size: CGFloat) -> some View { style(size, .medium, tracking: -0.02) }
    func figure(_ size: CGFloat) -> some View {
        style(size, size >= 40 ? .thin : .light, tracking: -0.05).monospacedDigit()
    }
    func card(padding: EdgeInsets = EdgeInsets(top: 16, leading: 18, bottom: 16, trailing: 18),
              radius: CGFloat = 24, fill: Color = Palette.white) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: radius, style: .continuous).fill(fill))
    }
}

struct ScreenHeader: View {
    let title: String
    var subtitle: String = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).style(32, .light, tracking: -0.035).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
            if !subtitle.isEmpty { Text(subtitle).style(14).foregroundStyle(Palette.muted) }
        }
        .padding(.horizontal, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.bottom, 20)
    }
}

struct SectionTitle: View {
    let title: String
    var body: some View {
        Text(title).style(16, .semibold, tracking: -0.02).foregroundStyle(Palette.ink)
            .padding(.horizontal, 4).padding(.top, 22).padding(.bottom, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Section heading with a small white pill action on the right.
struct HeadingAction: View {
    let title: String
    let label: String
    let action: () -> Void
    var body: some View {
        HStack {
            Text(title).style(16, .semibold, tracking: -0.02).foregroundStyle(Palette.ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            Button(action: action) {
                Text(label).style(13).foregroundStyle(Palette.ink)
                    .padding(.horizontal, 14).frame(minHeight: 34)
                    .background(Capsule().fill(Palette.white))
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel("\(title) · \(label)")
        }
        .padding(.leading, 4).padding(.top, 24).padding(.bottom, 10)
    }
}

struct Pill: View {
    let label: String
    var strong = false
    var body: some View {
        Text(label).style(12).lineLimit(1)
            .foregroundStyle(strong ? Palette.white : Palette.ink)
            .padding(.horizontal, 11).padding(.vertical, 6)
            .background(Capsule().fill(strong ? Palette.ink : Palette.light))
            .fixedSize()
    }
}

struct DarkPill: View {
    let label: String
    var body: some View {
        Text(label).style(12).lineLimit(1).foregroundStyle(Palette.white)
            .padding(.horizontal, 11).padding(.vertical, 6)
            .overlay(Capsule().stroke(Color.white.opacity(0.28), lineWidth: 1))
            .fixedSize()
    }
}

/// Pill buttons: primary = ink fill, secondary = outline.
struct PillButtonStyle: ButtonStyle {
    var primary = true
    var compact = false
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .style(15, .medium, tracking: -0.015)
            .foregroundStyle(primary ? Palette.white : Palette.ink)
            .padding(.horizontal, 20)
            .frame(maxWidth: compact ? nil : .infinity, minHeight: compact ? 44 : 50)
            .background(
                Capsule().fill(primary ? Palette.ink : Color.clear)
                    .overlay(Capsule().stroke(primary ? Color.clear : Palette.outline, lineWidth: 1))
            )
            .opacity(enabled ? (configuration.isPressed ? 0.78 : 1) : 0.55)
            .contentShape(Capsule())
    }
}

/// Subtle press feedback for whole cards.
struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.72 : 1)
            .scaleEffect(configuration.isPressed ? 0.985 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct EmptyCard: View {
    let message: String
    var body: some View {
        Text(message).style(14).foregroundStyle(Palette.muted).card()
    }
}

/// Small round icon button (top bar, month arrows).
struct RoundIconButton: View {
    let icon: LineIcon.Kind
    let label: String
    var size: CGFloat = 44
    var iconSize: CGFloat = 20
    var fill: Color = Palette.white
    var badge = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            LineIcon(kind: icon).frame(width: iconSize, height: iconSize).foregroundStyle(Palette.ink)
                .frame(width: size, height: size)
                .background(Circle().fill(fill))
                .overlay(alignment: .topTrailing) {
                    if badge {
                        Circle().fill(Palette.lime).overlay(Circle().stroke(Palette.ink, lineWidth: 1))
                            .frame(width: 10, height: 10).padding(size * 0.2)
                    }
                }
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(label)
    }
}

enum Format {
    static func join(_ values: String...) -> String { join(values) }
    static func join(_ values: [String]) -> String { values.filter { !$0.isEmpty }.joined(separator: " · ") }

    static func shortDate(_ day: String) -> String {
        guard day.count == 10, let m = Int(day.dropFirst(5).prefix(2)), let d = Int(day.suffix(2)) else { return day }
        return "\(m).\(d)."
    }

    static func dueLabel(_ due: String) -> String {
        guard due.count >= 16 else { return due }
        return NativeData.dateLabel(String(due.prefix(10))) + " " + due.dropFirst(11).prefix(5)
    }

    static func shortDue(_ due: String, now: String) -> String {
        guard due.count >= 16 else { return dueLabel(due) }
        let date = String(due.prefix(10)), today = String(now.prefix(10))
        let label = date == today ? "오늘" : date == NativeData.addDays(today, 1) ? "내일" : shortDate(date)
        return label + " " + due.dropFirst(11).prefix(5)
    }

    static func slotLabel(_ slot: JSON) -> String {
        NativeData.dateLabel(slot["date"].string) + " " + slot["start"].string + "–" + slot["end"].string
    }

    static func kind(_ task: JSON) -> String {
        if !task["workbook"].isNull {
            // check = 과제 제출, words = 단어시험, 나머지는 예전 워크북
            return ["check": "과제", "words": "단어시험", "extra": "추가문항"][task["workbook"]["stage"].string] ?? "워크북"
        }
        switch task["kind"].string {
        case "paper": return "종이 과제"
        case "exam": return "시험"
        default: return "앱 제출 과제"
        }
    }

    /// Worker timestamps (Date#toISOString) → "yyyy. M. d. HH:mm" in Korean time.
    static func submittedAt(_ iso: String) -> String {
        guard !iso.isEmpty, let local = try? NativeData.kstDateTime(iso) else { return iso }
        let y = local.prefix(4), m = Int(local.dropFirst(5).prefix(2)) ?? 0, d = Int(local.dropFirst(8).prefix(2)) ?? 0
        return "\(y). \(m). \(d). " + local.dropFirst(11).prefix(5)
    }
}
