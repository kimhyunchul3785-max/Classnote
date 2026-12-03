import SwiftUI

@main
struct ClassnoteApp: App {
    @StateObject private var app = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(app)
                .tint(Palette.ink)
        }
    }
}
