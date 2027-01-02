import SwiftUI

@main
struct ClassnoteApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var app = AppModel()

    @ViewBuilder private var content: some View {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-printcheck") { PrintCheck() } else { RootView() }
        #else
        RootView()
        #endif
    }

    var body: some Scene {
        WindowGroup {
            content
                .environmentObject(app)
                .tint(Palette.ink)
                .onOpenURL { app.openInvite($0) }
        }
    }
}
