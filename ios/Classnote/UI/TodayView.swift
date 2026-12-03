import SwiftUI

struct TodayView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.wide) private var wide

    var body: some View {
        let now = app.minute
        let today = String(now.prefix(10)), month = String(today.prefix(7))
        let name = app.student?["name"].string ?? ""
        let date = NativeData.dateLabel(today)
        VStack(alignment: .leading, spacing: 0) {
            ScreenHeader(title: "오늘", subtitle: !name.isEmpty && name != "학생" ? "\(date) · \(name) 학생" : date)
            if wide {
                HStack(alignment: .top, spacing: 20) {
                    VStack(alignment: .leading, spacing: 0) { cover(now); homework(now) }
                    VStack(alignment: .leading, spacing: 0) { reportBlock(month, now); clinicBlock(now); askBlock }
                        .padding(.top, -24)
                }
            } else {
                cover(now)
                homework(now)
                reportBlock(month, now)
                clinicBlock(now)
                askBlock
            }
        }
    }

    private func cover(_ now: String) -> some View {
        LessonCover(lesson: NativeData.nextLesson(app.state, app.studentId, now), today: String(now.prefix(10)))
    }

    @ViewBuilder private func homework(_ now: String) -> some View {
        let outstanding = NativeData.stableSorted(NativeData.assignments(app.state, app.studentId).filter { task in
            let record = NativeData.record(app.state, task["id"].string, app.studentId)
            return task["kind"].string != "exam" && !(record?["completed"].bool ?? false)
        }) { a, b in a["due"].string == b["due"].string ? 0 : (a["due"].string < b["due"].string ? -1 : 1) }
        HeadingAction(title: "해야 할 과제 \(outstanding.count)", label: "전체 보기") { app.go(.tasks) }
        if outstanding.isEmpty {
            EmptyCard(message: "남은 과제가 없어요.")
        } else {
            VStack(spacing: 8) {
                ForEach(Array(outstanding.prefix(3).enumerated()), id: \.offset) { _, task in
                    HomeworkTile(task: task, now: now)
                }
            }
        }
    }

    @ViewBuilder private func reportBlock(_ month: String, _ now: String) -> some View {
        HeadingAction(title: NativeData.monthLabel(month) + " 리포트", label: "상세 보기") { app.goReport(month, "all") }
        let data = NativeData.report(app.state, app.studentId, month, now)
        MetricPair(data: data, month: month, showSelection: false)
        Text(completionSummary(data)).style(13).foregroundStyle(Palette.muted).padding(.horizontal, 4).padding(.top, 6)
    }

    @ViewBuilder private func clinicBlock(_ now: String) -> some View {
        HeadingAction(title: "내 클리닉", label: "예약 관리") { app.go(.clinic) }
        let upcoming = NativeData.bookings(app.state, app.studentId).compactMap { booking -> (JSON, JSON)? in
            guard booking["status"].string != "cancelled",
                  let slot = NativeData.byId(app.state, "slots", booking["slotId"].string),
                  slotStart(slot) >= now else { return nil }
            return (booking, slot)
        }.min { slotStart($0.1) < slotStart($1.1) }
        if let (booking, slot) = upcoming {
            let title = Format.slotLabel(slot)
            let sub = Format.join(slot["place"].string, bookingStatus(booking))
            Button { app.openBooking(booking["id"].string) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).strong(15).foregroundStyle(Palette.ink)
                    Text(sub).style(13).foregroundStyle(Palette.muted)
                }
                .card()
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel("\(title), \(sub), 예약 보기")
        } else {
            EmptyCard(message: "예정된 클리닉이 없어요.")
        }
    }

    @ViewBuilder private var askBlock: some View {
        if !app.pending {
            Button { app.openChat() } label: {
                HStack(spacing: 12) {
                    LineIcon(kind: .ask).frame(width: 22, height: 22).foregroundStyle(Palette.white)
                        .frame(width: 42, height: 42).background(Circle().fill(Palette.ink))
                    VStack(alignment: .leading, spacing: 4) {
                        Text("선생님께 질문하기").strong(15).foregroundStyle(Palette.ink)
                        Text(app.unread > 0 ? "새 답장 \(app.unread)개가 있어요" : "모르는 문제, 과제 범위 무엇이든 물어보세요")
                            .style(13).foregroundStyle(Palette.muted).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 4)
                    if app.unread > 0 {
                        Text("\(app.unread)").style(12, .medium).foregroundStyle(Palette.ink)
                            .padding(.horizontal, 8).padding(.vertical, 4).background(Capsule().fill(Palette.lime))
                    } else {
                        LineIcon(kind: .next).frame(width: 16, height: 16).foregroundStyle(Palette.muted)
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 14)
                .background(RoundedRectangle(cornerRadius: 24, style: .continuous).fill(Palette.white))
            }
            .buttonStyle(PressStyle())
            .padding(.top, 22)
            .accessibilityLabel("선생님께 질문하기")
        }
    }
}

/// Ink card with the next class, a lime "now" dot and the bundled photo fading in on the right.
struct LessonCover: View {
    @EnvironmentObject var app: AppModel
    let lesson: JSON?
    let today: String

    var body: some View {
        let date = lesson?["date"].string ?? today
        let when = lesson == nil ? "" : date == today ? "오늘" : date == NativeData.addDays(today, 1) ? "내일" : Format.shortDate(date)
        let title = lesson?["title"].string ?? "예정된 수업이 없어요"
        Button { app.goDay(date) } label: {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 7) {
                    Circle().fill(Palette.lime).frame(width: 7, height: 7)
                    Text(when.isEmpty ? "다음 수업" : "다음 수업 · \(when)").style(13).foregroundStyle(Palette.white)
                }
                .padding(.leading, 12).padding(.trailing, 14).padding(.vertical, 7)
                .background(Capsule().fill(Color.white.opacity(0.12)))
                if let lesson {
                    HStack(alignment: .lastTextBaseline, spacing: 8) {
                        Text(lesson["start"].string).figure(50).foregroundStyle(Palette.white)
                        Text("– " + lesson["end"].string).style(15).foregroundStyle(Palette.dim)
                    }
                    .padding(.top, 20)
                }
                Text(title).strong(18).foregroundStyle(Palette.white).padding(.top, lesson == nil ? 18 : 12)
                    .multilineTextAlignment(.leading)
                if let lesson {
                    HStack(spacing: 6) {
                        DarkPill(label: NativeData.dateLabel(date))
                        if !lesson["place"].string.isEmpty { DarkPill(label: lesson["place"].string) }
                    }
                    .padding(.top, 12)
                }
                Text("수업 일정 보기  ›").style(13).foregroundStyle(Palette.dim).padding(.top, 14)
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 20)
            .frame(maxWidth: .infinity, minHeight: 210, alignment: .topLeading)
            .background(
                ZStack(alignment: .trailing) {
                    Palette.ink
                    GeometryReader { geo in
                        if let image = UIImage(named: "classnote-cover.webp") ?? Bundle.main.path(forResource: "classnote-cover", ofType: "webp").flatMap(UIImage.init(contentsOfFile:)) {
                            Image(uiImage: image).resizable().scaledToFill().grayscale(1)
                                .frame(width: geo.size.width * 0.55, height: geo.size.height)
                                .clipped()
                                .overlay(LinearGradient(stops: [
                                    .init(color: Palette.ink, location: 0),
                                    .init(color: Palette.ink.opacity(0.78), location: 0.51),
                                    .init(color: Palette.ink.opacity(0.5), location: 1),
                                ], startPoint: .leading, endPoint: .trailing))
                                .frame(maxWidth: .infinity, alignment: .trailing)
                        }
                    }
                }
            )
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(Format.join("다음 수업", title, lesson.map { Format.join(Format.slotLabel($0), $0["place"].string) } ?? "", "수업 일정 보기"))
    }
}

struct HomeworkTile: View {
    @EnvironmentObject var app: AppModel
    let task: JSON
    let now: String
    var body: some View {
        let due = task["due"].string
        let overdue = !due.isEmpty && due <= now
        Button { app.openTask(task["id"].string) } label: {
            HStack(spacing: 12) {
                LineIcon(kind: task["kind"].string == "online" ? .tasks : .edit).frame(width: 18, height: 18)
                    .foregroundStyle(Palette.ink).frame(width: 42, height: 42).background(Circle().fill(Palette.light))
                VStack(alignment: .leading, spacing: 3) {
                    Text(task["title"].string).strong(15).foregroundStyle(Palette.ink).lineLimit(2)
                        .multilineTextAlignment(.leading)
                    Text(Format.kind(task)).style(12).foregroundStyle(Palette.muted)
                }
                Spacer(minLength: 8)
                Pill(label: overdue ? "마감 지남" : Format.shortDue(due, now: now), strong: overdue)
            }
            .padding(.leading, 12).padding(.trailing, 14).padding(.vertical, 12)
            .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Palette.white))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(Format.join(task["title"].string, overdue ? "마감 지남" : "과제", Format.dueLabel(due), "상세 보기"))
    }
}

/// Average score and completion rate. Tapping opens the report filtered to the numbers behind it.
struct MetricPair: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.dynamicTypeSize) private var typeSize
    let data: JSON
    let month: String
    let showSelection: Bool

    var body: some View {
        let layout = typeSize >= .accessibility2 ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
        layout {
            metric("평균 점수", key: "average", unit: "점", filter: "scores")
            metric("과제 수행률", key: "completionRate", unit: "%", filter: "missing")
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func metric(_ label: String, key: String, unit: String, filter: String) -> some View {
        let selected = showSelection && app.reportFilter == filter
        let ink = selected ? Palette.white : Palette.ink, quiet = selected ? Palette.onDark : Palette.muted
        let value = data[key].double
        return Button { app.goReport(month, filter) } label: {
            VStack(alignment: .leading, spacing: 0) {
                Text(label).style(13).foregroundStyle(quiet)
                Group {
                    if let value {
                        HStack(alignment: .lastTextBaseline, spacing: 3) {
                            Text(NativeData.num(value)).figure(44).foregroundStyle(ink)
                            Text(unit).style(14).foregroundStyle(quiet)
                        }
                    } else {
                        Text("기록 없음").style(15).foregroundStyle(quiet).frame(minHeight: 44, alignment: .bottomLeading)
                    }
                }
                .padding(.top, 22)
            }
            .padding(.leading, 18).padding(.trailing, 16).padding(.vertical, 16)
            .frame(maxWidth: .infinity, minHeight: 120, alignment: .topLeading)
            .background(RoundedRectangle(cornerRadius: 26, style: .continuous).fill(selected ? Palette.ink : Palette.white))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(Format.join(label, value.map { NativeData.num($0) + unit } ?? "기록 없음",
                                        filter == "scores" ? "환산 점수 보기" : "마감 후 미완료 과제 보기"))
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }
}

func completionSummary(_ data: JSON) -> String {
    "마감된 과제 \(data["dueCount"].int)개 중 \(data["completedCount"].int)개 완료"
}

func bookingStatus(_ booking: JSON) -> String {
    switch booking["status"].string {
    case "confirmed": return "예약 확정"
    case "cancelled": return "예약 취소"
    default: return "확정 대기"
    }
}

func slotStart(_ slot: JSON) -> String { slot["date"].string + "T" + slot["start"].string }
