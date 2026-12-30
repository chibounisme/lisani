import SwiftUI

extension Color {
    static let success = Color(
        nsColor: NSColor(name: nil) { appearance in
            if appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua {
                return NSColor(srgbRed: 0.48, green: 0.87, blue: 0.74, alpha: 1)
            }
            return NSColor(srgbRed: 0.06, green: 0.39, blue: 0.29, alpha: 1)
        })

    static let brand = Color(
        nsColor: NSColor(name: nil) { appearance in
            if appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua {
                return NSColor(srgbRed: 1, green: 0.815, blue: 0.48, alpha: 1)
            }
            return NSColor(srgbRed: 0.12, green: 0.28, blue: 0.55, alpha: 1)
        })
}

struct Backdrop: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceTransparency) private var solid

    var body: some View {
        let dark = scheme == .dark
        ZStack {
            Rectangle().fill(.ultraThinMaterial)
            LinearGradient(
                colors: dark
                    ? [Color(red: 0.13, green: 0.19, blue: 0.30), Color(red: 0.05, green: 0.085, blue: 0.15)]
                    : [Color(red: 0.91, green: 0.95, blue: 1), .white],
                startPoint: .topLeading, endPoint: .bottomTrailing
            ).opacity(solid ? 1 : dark ? 0.83 : 0.76)
            if !solid {
                Canvas { context, size in
                    for i in 0..<32 {
                        let t = Double(i) / 31
                        var line = Path()
                        let y = size.height * 0.9
                        line.move(to: CGPoint(x: 0, y: y - 40 + t * 84))
                        line.addCurve(
                            to: CGPoint(x: size.width, y: y + 18 - 64 * t),
                            control1: CGPoint(x: size.width * 0.36, y: y + 160 - 330 * t),
                            control2: CGPoint(x: size.width * 0.62, y: y - 115 + 310 * t)
                        )
                        context.stroke(
                            line,
                            with: .linearGradient(
                                Gradient(colors: [.blue, .indigo, .orange]),
                                startPoint: .zero, endPoint: CGPoint(x: size.width, y: 0)
                            ), lineWidth: 0.8)
                    }
                }
                .opacity(dark ? 0.20 : 0.12)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .ignoresSafeArea()
    }
}

struct ScrollPage<Content: View>: View {
    let title: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                Text(title).font(.title.bold()).accessibilityAddTraits(.isHeader)
                content()
            }
            .frame(maxWidth: 860, alignment: .leading)
            .padding(.horizontal, 32)
            .padding(.vertical, 24)
            .frame(maxWidth: .infinity)
        }
        .scrollContentBackground(.hidden)
    }
}

struct InlineRemoval: View {
    let label: String
    let warning: String
    let remove: () async -> Void
    @State private var confirming = false
    @State private var removing = false

    var body: some View {
        if confirming {
            VStack(alignment: .leading) {
                Text(warning).fixedSize(horizontal: false, vertical: true)
                HStack {
                    Button("Cancel") { confirming = false }
                    Button(label, role: .destructive) {
                        removing = true
                        Task {
                            await remove()
                            removing = false
                            confirming = false
                        }
                    }
                }
                .disabled(removing)
            }
        } else {
            Button(label, role: .destructive) { confirming = true }
                .buttonStyle(.link)
        }
    }
}
