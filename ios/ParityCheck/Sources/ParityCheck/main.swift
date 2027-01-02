import Foundation
import ClassnoteCore

// Usage:
//   ParityCheck data <case.json>              → events/next/report/monthly/slots/kst (see qa/ios-data-parity.mjs)
//   ParityCheck demo <fixture.json> <in.json> → initial/success/final (see qa/ios-demo-parity.mjs)
func read(_ path: String) -> JSON {
    try! JSON.parse(try! Data(contentsOf: URL(fileURLWithPath: path)))
}
func emit(_ value: JSON) {
    FileHandle.standardOutput.write(value.data(sorted: true))
    FileHandle.standardOutput.write(Data("\n".utf8))
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "data":
    let input = read(args[2])
    let state = input["state"], id = input["studentId"].string, now = input["now"].string
    let month = input["month"].string
    var out: JSON = [:]
    out["events"] = .array(NativeData.occurrences(state, input["from"].string, input["to"].string, id))
    out["next"] = NativeData.nextLesson(state, id, now).json
    out["report"] = NativeData.report(state, id, month, now)
    out["monthly"] = NativeData.monthly(state, id, month, now)
    out["slots"] = .array(NativeData.availableSlots(state, id, now, nil))
    out["kst"] = .string(try! NativeData.kstDateTime(now))
    out["reminders"] = .array(NativeReminders.plan(state, id, now))
    emit(out)
case "demo":
    let input = read(args[3])
    let date = input["date"].string, clock = date + "T12:00", timestamp = date + "T03:00:00.000Z"
    var state = NativeDemo.seed(read(args[2]), today: date)
    var result: JSON = ["initial": state]
    if var full = NativeData.byId(state, "slots", "demo-slot-03") {
        full["remaining"] = 0
        full["reserved"] = full["capacity"]
        state["slots"] = .array(state["slots"].array.map { $0["id"].string == "demo-slot-03" ? full : $0 })
    }
    var success: [JSON] = []
    for command in input["commands"].array {
        let before = state
        do { try NativeDemo.mutate(&state, command, clock: clock, timestamp: timestamp); success.append(true) }
        catch {
            success.append(false)
            if before != state { fatalError("Failed mutation changed state") }
        }
    }
    result["final"] = state
    result["success"] = .array(success)
    emit(result)
default:
    // Small self-check of date helpers.
    precondition(NativeData.dateLabel("2026-12-03") == "12월 3일 (목)")
    precondition(NativeData.weekStart("2026-12-06") == "2026-11-30")
    precondition(NativeData.monthEnd("2028-02") == "2028-02-29")
    precondition(try! NativeData.kstDateTime("2026-12-01T15:00:00.123Z") == "2026-12-02T00:00")
    precondition(NativeData.num(53.3) == "53.3" && NativeData.num(90) == "90")
    print("core self-check ok")
}
