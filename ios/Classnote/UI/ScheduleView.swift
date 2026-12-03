import SwiftUI

struct AgendaItem: Identifiable {
    let id: String
    let date, start, end, place, title, status, bookingId: String
}

struct ScheduleView: View {
    @EnvironmentObject var app: AppModel
    @Environment(\.wide) private var wide
    @State private var picking = false

    var body: some View {
        let className = app.student?["className"].string ?? ""
        let monday = NativeData.weekStart(app.selectedDay)
        let sunday = NativeData.addDays(monday, 6)
        let events = agenda(monday, sunday)
        let today = String(app.minute.prefix(10))
        VStack(alignment: .leading, spacing: 0) {
            ScreenHeader(title: "수업 일정", subtitle: Format.join(className, "반 수업 · 개인 수업 · 클리닉", "한국 시간"))
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 4) {
                    Text(Format.shortDate(monday) + " – " + Format.shortDate(sunday)).strong(16).foregroundStyle(Palette.ink)
                    Spacer()
                    RoundIconButton(icon: .back, label: "이전 주", size: 40, iconSize: 16, fill: Palette.light) {
                        app.selectedDay = NativeData.addDays(app.selectedDay, -7)
                    }
                    RoundIconButton(icon: .next, label: "다음 주", size: 40, iconSize: 16, fill: Palette.light) {
                        app.selectedDay = NativeData.addDays(app.selectedDay, 7)
                    }
                }
                HStack(spacing: wide ? 8 : 2) {
                    ForEach(0..<7, id: \.self) { i in
                        let date = NativeData.addDays(monday, i)
                        let selected = app.selectedDay == date, isToday = date == today
                        let has = events.contains { $0.date == date }
                        Button { app.selectedDay = date } label: {
                            VStack(spacing: 0) {
                                Text(NativeData.weekdays[i]).style(12).foregroundStyle(selected ? Palette.onDark : Palette.muted)
                                Text("\(Int(date.suffix(2)) ?? 0)").figure(19).foregroundStyle(selected ? Palette.white : Palette.ink)
                                Circle().fill(has ? (selected ? (isToday ? Palette.lime : Palette.white) : Palette.ink) : Color.clear)
                                    .frame(width: 5, height: 5).padding(.top, 4)
                            }
                            .frame(maxWidth: .infinity).padding(.vertical, 9)
                            .background(Capsule().fill(selected ? Palette.ink : Palette.white))
                            .overlay(Capsule().stroke(isToday && !selected ? Palette.outline : Color.clear, lineWidth: 1))
                        }
                        .buttonStyle(PressStyle())
                        .accessibilityLabel(Format.join(NativeData.dateLabel(date), isToday ? "오늘" : "", has ? "일정 있음" : "일정 없음"))
                        .accessibilityAddTraits(selected ? [.isSelected] : [])
                    }
                }
            }
            .card()

            HeadingAction(title: NativeData.dateLabel(app.selectedDay), label: "날짜 선택") { picking = true }
            let day = events.filter { $0.date == app.selectedDay }
            if day.isEmpty {
                EmptyCard(message: "이날은 예정된 수업과 클리닉이 없어요.")
            } else {
                VStack(spacing: 8) {
                    ForEach(day) { item in row(item) }
                }
            }
        }
        .sheet(isPresented: $picking) { DayPicker(isPresented: $picking) }
    }

    private func row(_ item: AgendaItem) -> some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .trailing, spacing: 4) {
                Text(item.start).figure(21).foregroundStyle(Palette.ink)
                Text(item.end).style(12).foregroundStyle(Palette.muted)
            }
            .frame(width: 58, alignment: .trailing).padding(.top, 14)
            let content = VStack(alignment: .leading, spacing: 4) {
                Text(item.title).strong(15).foregroundStyle(Palette.ink)
                let detail = Format.join(item.place, item.status)
                if !detail.isEmpty { Text(detail).style(13).foregroundStyle(Palette.muted) }
            }
            .card(padding: EdgeInsets(top: 15, leading: 18, bottom: 15, trailing: 18), radius: 22)
            if item.bookingId.isEmpty {
                content.accessibilityElement(children: .combine)
            } else {
                Button { app.openBooking(item.bookingId) } label: { content }
                    .buttonStyle(PressStyle())
                    .accessibilityLabel(Format.join(item.title, item.start + "–" + item.end, item.place, item.status, "예약 보기"))
            }
        }
    }

    private func agenda(_ from: String, _ to: String) -> [AgendaItem] {
        var items: [AgendaItem] = []
        for (n, lesson) in NativeData.occurrences(app.state, from, to, app.studentId).enumerated() {
            var label = lesson["targetType"].string == "student" ? "개인 수업" : "반 수업"
            let original = lesson["originalDate"].string
            let series = NativeData.byId(app.state, "lessons", lesson["lessonId"].string)
            if lesson["cancelled"].bool { label = Format.join(label, "휴강") }
            else if !original.isEmpty && original != lesson["date"].string { label = Format.join(label, Format.shortDate(original) + "에서 변경") }
            else if series?["overrides"][original].isNull == false { label = Format.join(label, "일정 변경") }
            items.append(AgendaItem(id: "l\(n)-" + lesson["lessonId"].string + original, date: lesson["date"].string,
                                    start: lesson["start"].string, end: lesson["end"].string, place: lesson["place"].string,
                                    title: lesson["title"].string, status: label, bookingId: ""))
        }
        for booking in NativeData.bookings(app.state, app.studentId) {
            guard let slot = NativeData.byId(app.state, "slots", booking["slotId"].string) else { continue }
            let date = slot["date"].string
            if date < from || date > to { continue }
            items.append(AgendaItem(id: "b-" + booking["id"].string, date: date, start: slot["start"].string, end: slot["end"].string,
                                    place: slot["place"].string, title: "클리닉", status: bookingStatus(booking),
                                    bookingId: booking["id"].string))
        }
        return items.enumerated().sorted { l, r in
            let a = l.element, b = r.element
            if a.date != b.date { return a.date < b.date }
            if a.start != b.start { return a.start < b.start }
            if a.title != b.title { return a.title < b.title }
            return l.offset < r.offset
        }.map { $0.element }
    }
}

/// Graphical date picker in Korean time; the chosen day opens in the week strip.
struct DayPicker: View {
    @EnvironmentObject var app: AppModel
    @Binding var isPresented: Bool
    @State private var date = Date()

    private static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Seoul")!
        c.locale = Locale(identifier: "ko_KR")
        return c
    }

    var body: some View {
        NavigationStack {
            DatePicker("날짜", selection: $date, displayedComponents: .date)
                .datePickerStyle(.graphical)
                .tint(Palette.ink)
                .environment(\.calendar, DayPicker.calendar)
                .environment(\.timeZone, DayPicker.calendar.timeZone)
                .environment(\.locale, Locale(identifier: "ko_KR"))
                .padding()
                .navigationTitle("날짜 선택")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("닫기") { isPresented = false }.tint(Palette.gray) }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("이동") {
                            let p = DayPicker.calendar.dateComponents([.year, .month, .day], from: date)
                            app.selectedDay = String(format: "%04d-%02d-%02d", p.year ?? 1970, p.month ?? 1, p.day ?? 1)
                            isPresented = false
                        }
                        .tint(Palette.ink)
                    }
                }
        }
        .presentationDetents([.medium, .large])
        .onAppear {
            var parts = DateComponents()
            parts.year = Int(app.selectedDay.prefix(4)); parts.month = Int(app.selectedDay.dropFirst(5).prefix(2))
            parts.day = Int(app.selectedDay.suffix(2)); parts.hour = 12
            date = DayPicker.calendar.date(from: parts) ?? Date()
        }
    }
}
