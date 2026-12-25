// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SpokenKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "SpokenKit", targets: ["SpokenKit"])
    ],
    targets: [
        .target(name: "SpokenKit"),
        .testTarget(name: "SpokenKitTests", dependencies: ["SpokenKit"])
    ]
)
