// swift-tools-version:5.9
// Host-only package: compiles the app's Foundation-only core (Classnote/Core) so its calculations can be
// checked against lib/domain.mjs on Linux or macOS. The iOS app itself is built from project.yml.
import PackageDescription

let package = Package(
    name: "ClassnoteCore",
    targets: [
        .target(name: "ClassnoteCore", path: "Classnote/Core"),
        .executableTarget(name: "ParityCheck", dependencies: ["ClassnoteCore"], path: "ParityCheck/Sources/ParityCheck"),
    ]
)
