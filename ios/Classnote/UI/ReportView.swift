import SwiftUI

struct ReportView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.wide) private var wide

    var body: some View {
        let now = app.minute
        let month = app.selectedMonth
        let report = NativeData.report(app.state, app.studentId, month, now)
        let extra = NativeData.monthly(app.state, app.studentId, month, now)
        let items = report["items"].array
        let publicCount = items.filter { !$0["score100"].isNull }.count
        VStack(alignment: .leading, spacing: 0) {
            ScreenHeader(title: "월간 리포트", subtitle: "과제 수행률과 공개된 점수")
            HStack(spacing: 0) {
                RoundIconButton(icon: .back, label: "이전 달", size: 40, iconSize: 16, fill: Palette.light) {
                    app.selectedMonth = NativeData.addMonths(month, -1)
                }
                Text(NativeData.monthLabel(month)).strong(15).foregroundStyle(Palette.ink).frame(maxWidth: .infinity)
                    .accessibilityAddTraits(.isHeader)
                RoundIconButton(icon: .next, label: "다음 달", size: 40, iconSize: 16, fill: Palette.light) {
                    app.selectedMonth = NativeData.addMonths(month, 1)
                }
            }
            .padding(4).background(Capsule().fill(Palette.white))

            if wide {
                HStack(alignment: .top, spacing: 16) {
                    MonthHero(extra: extra).frame(maxWidth: .infinity)
                    VStack(alignment: .leading, spacing: 10) {
                        MetricPair(data: report, month: month, showSelection: true)
                        note(publicCount, report)
                    }
                    .frame(maxWidth: .infinity)
                }
                .padding(.top, 12)
                HStack(alignment: .top, spacing: 16) {
                    VStack(alignment: .leading, spacing: 0) { TrendCard(extra: extra) }.frame(maxWidth: .infinity)
                    VStack(alignment: .leading, spacing: 0) { if !items.isEmpty { KindCards(extra: extra, now: now) } }
                        .frame(maxWidth: .infinity)
                }
            } else {
                MonthHero(extra: extra).padding(.top, 12)
                MetricPair(data: report, month: month, showSelection: true).padding(.top, 10)
                note(publicCount, report).padding(.top, 10)
                TrendCard(extra: extra)
                if !items.isEmpty { KindCards(extra: extra, now: now) }
            }

            SectionTitle(title: "과제·시험별 내역")
            filters
            itemList(items).padding(.top, 10)
            if wide {
                HStack(alignment: .top, spacing: 16) {
                    VStack(alignment: .leading, spacing: 0) { LessonMonth(extra: extra, month: month, now: now) }.frame(maxWidth: .infinity)
                    VStack(alignment: .leading, spacing: 0) { ClinicMonth(extra: extra) }.frame(maxWidth: .infinity)
                }
            } else {
                LessonMonth(extra: extra, month: month, now: now)
                ClinicMonth(extra: extra)
            }
        }
    }

    private func note(_ publicCount: Int, _ report: JSON) -> some View {
        Text("공개 점수 \(publicCount)개를 100점 만점으로 환산\n" + completionSummary(report))
            .style(13).foregroundStyle(Palette.muted).padding(.horizontal, 4)
    }

    private var filters: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach([("all", "전체"), ("scores", "평균에 포함"), ("missing", "마감 후 미완료")], id: \.0) { id, label in
                    let selected = app.reportFilter == id
                    Button { app.reportFilter = id } label: {
                        Text(label).style(13).foregroundStyle(selected ? Palette.white : Palette.ink)
                            .padding(.horizontal, 15).frame(minHeight: 40)
                            .background(Capsule().fill(selected ? Palette.ink : Color.clear))
                            .overlay(Capsule().stroke(selected ? Color.clear : Palette.outline, lineWidth: 1))
                    }
                    .buttonStyle(PressStyle())
                    .accessibilityLabel(label + " 내역")
                    .accessibilityAddTraits(selected ? [.isSelected] : [])
                }
            }
            .padding(.horizontal, 1)
        }
    }

    @ViewBuilder private func itemList(_ items: [JSON]) -> some View {
        let shown = items.filter { item in
            let task = item["assignment"]
            let missing = task["kind"].string != "exam" && item["duePassed"].bool && !item["completed"].bool
            if app.reportFilter == "missing" && !missing { return false }
            if app.reportFilter == "scores" && item["score100"].isNull { return false }
            return task.isObject
        }
        if shown.isEmpty {
            EmptyCard(message: app.reportFilter == "missing" ? "마감이 지난 미완료 과제가 없어요."
                      : app.reportFilter == "scores" ? "평균에 포함할 공개 점수가 없어요." : "이달에 마감되는 과제나 시험이 없어요.")
        } else {
            let columns = wide ? [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)] : [GridItem(.flexible())]
            LazyVGrid(columns: columns, spacing: 8) {
                ForEach(Array(shown.enumerated()), id: \.offset) { _, item in ReportItemRow(item: item) }
            }
        }
    }
}

struct ReportItemRow: View {
    @EnvironmentObject var app: AppModel
    let item: JSON
    var body: some View {
        let task = item["assignment"], record = item["record"]
        let passed = item["duePassed"].bool, exam = task["kind"].string == "exam"
        let performance = exam ? (passed ? "" : "예정")
            : item["completed"].bool ? (passed ? "완료" : "완료 · 마감 전") : (passed ? "미완료" : "마감 전")
        let hasScore = !item["score100"].isNull && record.isObject && !record["score"].isNull
        let raw = hasScore ? NativeData.num(record["score"].double ?? 0) + " / " + NativeData.num(task["maxScore"].double ?? 0) : ""
        let converted = hasScore ? NativeData.num(((item["score100"].double ?? 0) * 10).rounded() / 10) : ""
        let score = hasScore ? "점수 \(raw)점 · 환산 \(converted)점" : (record.isObject ? "미채점" : "기록 없음")
        let description = Format.join(Format.kind(task), Format.dueLabel(task["due"].string) + " 마감", performance)
        Button { app.openTask(task["id"].string) } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(task["title"].string).strong(15).foregroundStyle(Palette.ink).multilineTextAlignment(.leading)
                    Text(description).style(13).foregroundStyle(Palette.muted).multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if hasScore {
                    VStack(alignment: .trailing, spacing: 3) {
                        Text(converted).figure(26).foregroundStyle(Palette.ink)
                        Text(raw).style(12).foregroundStyle(Palette.muted)
                    }
                } else {
                    Pill(label: performance == "미완료" ? "미완료" : score, strong: performance == "미완료")
                }
            }
            .padding(.leading, 18).padding(.trailing, 16).padding(.vertical, 15)
            .frame(maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Palette.white))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(Format.join(task["title"].string, description, score, "상세 보기"))
    }
}

struct MonthHero: View {
    let extra: JSON
    var body: some View {
        let left = extra["remaining"]["count"].int
        var chips: [String] = []
        if let prev = extra["previousAverage"].double { chips.append("지난달 평균 \(NativeData.num(prev))점") }
        chips.append(left == 0 ? "남은 마감 없음" : "남은 마감 \(left)개")
        if left > 0, !extra["remaining"]["next"].isNull {
            chips.append("다음 마감 " + Format.shortDate(String(extra["remaining"]["next"].string.prefix(10))))
        }
        return VStack(alignment: .leading, spacing: 0) {
            Text("이번 달 한눈에").style(13).foregroundStyle(Palette.onDark)
            Text(extra["summary"].string).style(18).foregroundStyle(Palette.white).lineSpacing(5).padding(.top, 12)
                .fixedSize(horizontal: false, vertical: true)
            FlowRow(spacing: 6) { ForEach(chips, id: \.self) { DarkPill(label: $0) } }.padding(.top, 16)
        }
        .padding(.horizontal, 22).padding(.top, 20).padding(.bottom, 22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 28, style: .continuous).fill(Palette.ink))
        .accessibilityElement(children: .combine)
    }
}

struct TrendCard: View {
    let extra: JSON
    var body: some View {
        let trend = extra["trend"].array
        if !trend.isEmpty {
            SectionTitle(title: "점수 흐름")
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("최근 4개월 평균").style(13).foregroundStyle(Palette.muted)
                    Spacer()
                    Text("100점 환산").style(12).foregroundStyle(Palette.muted)
                }
                HStack(alignment: .bottom, spacing: 12) {
                    ForEach(Array(trend.enumerated()), id: \.offset) { i, point in
                        let current = i == trend.count - 1, previous = i == trend.count - 2
                        let value = point["average"].double
                        VStack(spacing: 6) {
                            Text(value.map { NativeData.num($0) } ?? "—").style(12, current ? .medium : .regular)
                                .foregroundStyle(current ? Palette.ink : Palette.muted)
                            let height = value.map { max(16, (min(100, max(0, $0)) * 1.04).rounded()) } ?? 8
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .fill(current ? Palette.ink : previous ? Palette.line : Palette.light)
                                .frame(height: height)
                                .overlay(alignment: .top) {
                                    if current && value != nil && height >= 28 {
                                        Circle().fill(Palette.lime).frame(width: 8, height: 8).padding(.top, 10)
                                    }
                                }
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                    }
                }
                .frame(height: 132).padding(.top, 14)
                HStack(spacing: 12) {
                    ForEach(Array(trend.enumerated()), id: \.offset) { i, point in
                        Text(monthName(point)).style(12, i == trend.count - 1 ? .medium : .regular)
                            .foregroundStyle(i == trend.count - 1 ? Palette.ink : Palette.muted).frame(maxWidth: .infinity)
                    }
                }
                .padding(.top, 8)
            }
            .card(padding: EdgeInsets(top: 18, leading: 18, bottom: 16, trailing: 18), radius: 26)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("최근 4개월 평균 점수, " + Format.join(trend.map { p in
                monthName(p) + " " + (p["average"].double.map { NativeData.num($0) + "점" } ?? "기록 없음")
            }))
        }
    }
    private func monthName(_ point: JSON) -> String { "\(Int(point["month"].string.suffix(2)) ?? 0)월" }
}

struct KindCards: View {
    let extra: JSON
    let now: String
    var body: some View {
        SectionTitle(title: "과제 종류별")
        VStack(spacing: 8) {
            ForEach(["online", "paper", "exam"], id: \.self) { key in
                let k = extra["kinds"][key]
                if k.isObject && k["total"].int > 0 { card(key, k) }
            }
        }
    }

    private func card(_ key: String, _ k: JSON) -> some View {
        let exam = key == "exam"
        let total = k["total"].int, due = k["due"].int, done = exam ? k["scored"].int : k["completed"].int
        let name = exam ? "시험" : key == "paper" ? "종이 과제" : "앱 제출 과제"
        let average = k["average"].double.map { "평균 " + NativeData.num($0) } ?? ""
        let summary = exam ? (due == 0 ? "예정 \(total)회" : done > 0 ? "\(done)회 · \(average)점" : "점수 공개 전")
            : (due == 0 ? "마감 전 \(total)개" : Format.join("\(done) / \(due) 완료", average))
        var notes: [String] = []
        let next = k["next"]
        if exam {
            if due > done { notes.append("점수 공개 전 \(due - done)회") }
            if next.isObject { notes.append("다음 시험 " + Format.shortDue(next["due"].string, now: now) + " " + next["title"].string) }
        } else {
            if due > done { notes.append("마감 지난 미완료 \(due - done)개") }
            if total > due { notes.append("남은 \(total - due)개" + (next.isObject ? " (" + Format.shortDue(next["due"].string, now: now) + " 마감)" : "")) }
        }
        return VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(name).strong(15).foregroundStyle(Palette.ink)
                Spacer()
                Text(summary).style(13).foregroundStyle(Palette.muted)
            }
            HStack(spacing: 4) {
                ForEach(0..<total, id: \.self) { i in
                    Capsule().fill(i < done ? Palette.ink : i < due ? Palette.white : Palette.light)
                        .overlay(Capsule().stroke(i >= done && i < due ? Palette.ink : Color.clear, lineWidth: 1))
                }
            }
            .frame(height: 6).padding(.top, 10)
            if !notes.isEmpty { Text(Format.join(notes)).style(12).foregroundStyle(Palette.muted).padding(.top, 8) }
        }
        .card(padding: EdgeInsets(top: 14, leading: 18, bottom: 14, trailing: 18), radius: 22)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Format.join(name, summary, Format.join(notes)))
    }
}

struct LessonMonth: View {
    @EnvironmentObject var app: AppModel
    let extra: JSON
    let month: String
    let now: String
    var body: some View {
        let lessons = extra["lessons"]
        let total = lessons["total"].int
        let detail = Format.join("지난 수업 \(lessons["past"].int)", "변경 \(lessons["changed"].int)", "휴강 \(lessons["cancelled"].int)")
        let dates = Set(lessons["dates"].array.map { $0.string })
        let today = String(now.prefix(10)), first = month + "-01"
        let lead = NativeData.weekdayIndex(first)
        let days = Int(NativeData.monthEnd(month).suffix(2)) ?? 30
        let cells = Int(ceil(Double(lead + days) / 7)) * 7
        SectionTitle(title: "이번 달 수업")
        Button { app.go(.schedule) } label: {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    Text("\(total)").figure(44).foregroundStyle(Palette.ink)
                    Text("회 · " + detail).style(13).foregroundStyle(Palette.muted)
                }
                HStack(spacing: 0) {
                    ForEach(NativeData.weekdays, id: \.self) { Text($0).style(11).foregroundStyle(Palette.muted).frame(maxWidth: .infinity) }
                }
                .padding(.top, 14)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 4) {
                    ForEach(0..<cells, id: \.self) { cell in
                        let d = cell - lead + 1
                        if d < 1 || d > days {
                            Color.clear.frame(height: 30)
                        } else {
                            let date = month + String(format: "-%02d", d)
                            let lesson = dates.contains(date), isToday = date == today, past = date < today
                            let filled = lesson && (past || isToday)
                            Text("\(d)").style(12)
                                .foregroundStyle(filled ? Palette.white : lesson ? Palette.ink : Palette.faint)
                                .frame(width: 30, height: 30)
                                .background(Circle().fill(filled ? Palette.ink : lesson ? Palette.white : Color.clear))
                                .overlay(Circle().stroke(lesson ? (filled ? (isToday ? Palette.lime : Color.clear) : Palette.ink)
                                                         : (isToday ? Palette.lime : Color.clear), lineWidth: 1))
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
                .padding(.top, 4)
                Text(total == 0 && lessons["cancelled"].int == 0 ? "이달에 잡힌 수업이 없어요." : "검은 원 지난 수업 · 테두리 남은 수업")
                    .style(12).foregroundStyle(Palette.muted).frame(maxWidth: .infinity).padding(.top, 10)
            }
            .card(padding: EdgeInsets(top: 18, leading: 18, bottom: 16, trailing: 18), radius: 26)
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(Format.join("이번 달 수업 \(total)회", detail, "수업 일정 보기"))
    }
}

struct ClinicMonth: View {
    @EnvironmentObject var app: AppModel
    let extra: JSON
    var body: some View {
        let clinic = extra["clinic"]
        let total = clinic["total"].int
        var chips: [String] = []
        if total == 0 { chips.append("이번 달 신청 없음") } else {
            chips.append("신청 \(total)회")
            if clinic["confirmed"].int > 0 { chips.append("확정 \(clinic["confirmed"].int)") }
            if clinic["pending"].int > 0 { chips.append("대기 \(clinic["pending"].int)") }
        }
        let comment = clinic["comment"]
        let date = comment["date"].string
        let label = comment.isObject ? "선생님 코멘트 · \(Int(date.dropFirst(5).prefix(2)) ?? 0)월 \(Int(date.suffix(2)) ?? 0)일 클리닉" : ""
        return Group {
            SectionTitle(title: "클리닉")
            Button { app.go(.clinic) } label: {
                VStack(alignment: .leading, spacing: 14) {
                    FlowRow(spacing: 6) { ForEach(chips, id: \.self) { Pill(label: $0) } }
                    if comment.isObject {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(label).style(12).foregroundStyle(Palette.muted)
                            Text(comment["text"].string).style(14).foregroundStyle(Palette.ink).lineSpacing(4)
                                .multilineTextAlignment(.leading)
                        }
                        .card(padding: EdgeInsets(top: 14, leading: 16, bottom: 14, trailing: 16), radius: 20, fill: Palette.light)
                    } else {
                        Text("아직 받은 코멘트가 없어요.").style(13).foregroundStyle(Palette.muted)
                    }
                }
                .card(padding: EdgeInsets(top: 18, leading: 18, bottom: 18, trailing: 18), radius: 26)
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel(Format.join("클리닉", Format.join(chips),
                                            comment.isObject ? label + ", " + comment["text"].string : "아직 받은 코멘트가 없어요.", "클리닉 보기"))
        }
    }
}

/// Wraps chips onto new lines when they do not fit (large text, narrow phones).
struct FlowRow: Layout {
    var spacing: CGFloat = 6
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width { y += line + spacing; x = 0; line = 0 }
            x += size.width + (x > 0 || size.width > 0 ? spacing : 0)
            line = max(line, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: min(widest, width), height: y + line)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, line: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX { y += line + spacing; x = bounds.minX; line = 0 }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            line = max(line, size.height)
        }
    }
}
