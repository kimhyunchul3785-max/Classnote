import SwiftUI

/// The app's thin line icons, drawn from the same 24×24 paths as android Ui.LineIcon.
struct LineIcon: View {
    enum Kind: String {
        case today, schedule, tasks, report, clinic, user, clock, pin, book, edit, back, next, plus, close, check, ask, send
    }
    let kind: Kind
    var lineWidth: CGFloat = 1.7

    var body: some View {
        LineIconShape(kind: kind)
            .stroke(style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round))
            .aspectRatio(1, contentMode: .fit)
            .accessibilityHidden(true)
    }
}

struct LineIconShape: Shape {
    let kind: LineIcon.Kind

    func path(in rect: CGRect) -> Path {
        var p = Path()
        func line(_ xy: CGFloat...) {
            p.move(to: CGPoint(x: xy[0], y: xy[1]))
            var i = 2
            while i + 1 < xy.count { p.addLine(to: CGPoint(x: xy[i], y: xy[i + 1])); i += 2 }
        }
        func rrect(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ radius: CGFloat) {
            p.addRoundedRect(in: CGRect(x: l, y: t, width: r - l, height: b - t), cornerSize: CGSize(width: radius, height: radius))
        }
        func circle(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
            p.addEllipse(in: CGRect(x: cx - r, y: cy - r, width: 2 * r, height: 2 * r))
        }
        /// Android drawArc: oval bounds, start angle and clockwise sweep in degrees.
        func arc(_ l: CGFloat, _ t: CGFloat, _ r: CGFloat, _ b: CGFloat, _ start: Double, _ sweep: Double) {
            var unit = Path()
            unit.addArc(center: .zero, radius: 1, startAngle: .degrees(start), endAngle: .degrees(start + sweep), clockwise: false)
            let transform = CGAffineTransform(translationX: (l + r) / 2, y: (t + b) / 2).scaledBy(x: (r - l) / 2, y: (b - t) / 2)
            p.addPath(unit, transform: transform)
        }
        switch kind {
        case .today: line(3, 11, 12, 3.5, 21, 11); line(5, 10, 5, 20, 10, 20, 10, 14, 14, 14, 14, 20, 19, 20, 19, 10)
        case .schedule: rrect(3.5, 5.5, 20.5, 20.5, 2); line(4, 10, 20, 10); line(8, 3, 8, 7); line(16, 3, 16, 7)
        case .tasks: rrect(5, 4, 19, 21, 2); line(9, 9, 15, 9); line(9, 13, 15, 13); line(9, 17, 13, 17)
        case .report: line(4, 4, 4, 20, 21, 20); line(8, 16, 8, 12); line(13, 16, 13, 6); line(18, 16, 18, 9)
        case .clinic: rrect(3, 4, 21, 17, 3); line(7, 17, 7, 21, 12, 17); line(8, 10, 16, 10); line(12, 7, 12, 13)
        case .user: circle(12, 8, 3.5); arc(4, 13, 20, 25, 190, 160)
        case .clock: circle(12, 12, 8.5); line(12, 7, 12, 12, 15.5, 14)
        case .pin: arc(5, 3, 19, 17, 155, 230); line(5.6, 13, 12, 21, 18.4, 13); circle(12, 9, 2)
        case .book: line(3, 5, 8, 5, 12, 7, 16, 5, 21, 5, 21, 18, 16, 18, 12, 20, 8, 18, 3, 18, 3, 5); line(12, 7, 12, 20)
        case .edit: line(4, 20, 6, 14, 16, 4, 20, 8, 10, 18, 4, 20); line(14, 6, 18, 10)
        case .back: line(15, 5, 8, 12, 15, 19)
        case .plus: line(5, 12, 19, 12); line(12, 5, 12, 19)
        case .close: line(6, 6, 18, 18); line(6, 18, 18, 6)
        case .check: line(4, 12, 9, 17, 20, 6)
        case .ask:
            arc(3.5, 3.5, 20.5, 20.5, 120, 330); line(6.6, 18.4, 4, 20.5, 8.6, 19.8)
            arc(9.6, 6.8, 14.4, 11.6, 180, 250); line(12.8, 11.4, 12, 12.4, 12, 13.6)
            line(12, 16.4, 12, 16.45)
        case .send: line(4, 12, 20, 4, 14, 20, 11, 13, 4, 12); line(11, 13, 20, 4)
        case .next: line(9, 5, 16, 12, 9, 19)
        }
        let scale = min(rect.width, rect.height) / 24
        return p.applying(CGAffineTransform(translationX: rect.midX - 12 * scale, y: rect.midY - 12 * scale).scaledBy(x: scale, y: scale))
    }
}
