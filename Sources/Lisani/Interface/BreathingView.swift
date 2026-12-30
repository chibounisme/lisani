import SwiftUI

struct BreathingView: View {
    @State private var clock = BreathClock()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    var body: some View {
        GeometryReader { geometry in
            let size = min(448, geometry.size.width - 36, max(224, geometry.size.height - 160))
            TimelineView(
                .animation(
                    minimumInterval: reduceMotion ? 0.2 : 1.0 / 60,
                    paused: clock.paused || (reduceMotion && !clock.active))
            ) { _ in
                let timestamp = now
                let frame = clock.frame(at: timestamp)
                VStack(spacing: 14) {
                    ZStack {
                        BreathWave(
                            depth: reduceMotion ? 0.4 : frame.depth,
                            drift: clock.active || reduceMotion ? 0 : timestamp / 12.6 * .pi * 2
                        )
                        if clock.active {
                            cue(frame)
                        } else {
                            Button(
                                clock.finished ? "Again" : "Start",
                                systemImage: clock.finished
                                    ? "arrow.counterclockwise" : "play.fill"
                            ) {
                                clock.start(at: now)
                            }
                            .labelStyle(.iconOnly)
                            .font(.title2)
                            .controlSize(.extraLarge)
                            .buttonBorderShape(.circle)
                            .buttonStyle(.glassProminent)
                            .keyboardShortcut(.space, modifiers: [])
                        }
                    }
                    .frame(width: size, height: size)
                    Group {
                        if clock.active {
                            controls(frame)
                        } else {
                            choices
                        }
                    }
                    .frame(height: 106)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .onChange(of: frame.phase) {
                    if frame.phase == .finished && clock.active { clock.stop(completed: true) }
                }
            }
        }
        .onDisappear { clock.stop() }
    }

    private var choices: some View {
        VStack(spacing: 9) {
            HStack {
                Text("Duration")
                Spacer()
                Picker("Duration", selection: $clock.minutes) {
                    Text("1 minute").tag(1)
                    Text("5 minutes").tag(5)
                }
                .labelsHidden()
                .frame(width: 246)
            }
            Divider()
            HStack {
                Text("Inhale / exhale")
                Spacer()
                Picker("Inhale / exhale", selection: $clock.pace) {
                    ForEach(BreathClock.Pace.allCases, id: \.self) { pace in
                        Text("\(pace.inhale)s / \(pace.exhale)s")
                            .accessibilityLabel(
                                "Inhale \(pace.inhale) seconds, exhale \(pace.exhale) seconds"
                            )
                            .tag(pace)
                    }
                }
                .labelsHidden()
                .frame(width: 246)
            }
        }
        .pickerStyle(.segmented)
        .controlSize(.large)
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .frame(maxWidth: 438)
        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 20))
        .padding(.horizontal, 18)
    }

    private func cue(_ frame: BreathClock.Frame) -> some View {
        VStack(spacing: 6) {
            Text(frame.phase.rawValue)
                .font(.title.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            if frame.phase != .paused {
                Text("\(frame.seconds)s")
                    .font(.title2.monospacedDigit())
                    .foregroundStyle(Color.brand)
                    .accessibilityLabel("\(frame.seconds) seconds")
            }
        }
    }

    private func controls(_ frame: BreathClock.Frame) -> some View {
        VStack(spacing: 14) {
            Text(String(format: "%d:%02d", frame.remaining / 60, frame.remaining % 60))
                .font(.body.monospacedDigit())
                .foregroundStyle(.secondary)
                .accessibilityLabel("Time remaining")
                .accessibilityValue("\(frame.remaining) seconds")
            HStack(spacing: 16) {
                if frame.phase != .ready {
                    Button(
                        clock.paused ? "Resume" : "Pause",
                        systemImage: clock.paused ? "play.fill" : "pause.fill"
                    ) {
                        clock.toggle(at: now)
                    }
                    .keyboardShortcut(.space, modifiers: [])
                }
                Button("Stop", systemImage: "stop.fill") { clock.stop() }
                    .keyboardShortcut(.cancelAction)
            }
            .controlSize(.large)
            .buttonStyle(.glass)
        }
    }
}

private struct BreathWave: View {
    @Environment(\.colorScheme) private var scheme
    let depth: Double
    let drift: Double

    var body: some View {
        Canvas { context, size in
            let scale = min(size.width, size.height) / 420
            context.translateBy(x: size.width / 2, y: size.height / 2)
            context.scaleBy(x: scale, y: scale)
            let colors: [Color] =
                scheme == .dark
                ? [.cyan, Color(red: 0.50, green: 0.69, blue: 1), Color.brand]
                : [Color.brand, .blue, Color(red: 0.88, green: 0.55, blue: 0.12)]
            let radius = 122 + depth * 43
            let gradient = GraphicsContext.Shading.linearGradient(
                Gradient(colors: colors), startPoint: CGPoint(x: -85, y: -100),
                endPoint: CGPoint(x: 85, y: 100)
            )
            context.fill(
                Path(ellipseIn: CGRect(x: -210, y: -210, width: 420, height: 420)),
                with: .radialGradient(
                    Gradient(colors: [.clear, .blue.opacity(0.12), .clear]),
                    center: .zero, startRadius: radius - 54, endRadius: radius + 42
                )
            )
            for band in -6...6 {
                let k = Double(band) / 6
                var line = Path()
                for index in 0..<176 {
                    let angle = Double(index) / 176 * 2 * .pi
                    var r = radius + (11 + 4 * depth) * k
                    r += (8 + 3 * depth) * sin(angle * 2 + 1.66 + depth + 1.23 * k + 2 * drift)
                    r += (6 + 3 * depth) * cos(angle * 3 - 0.56 - 0.66 * depth - 1.47 * k - 3 * drift)
                    r += (3 + depth) * sin(angle * 5 + 1.3 * depth + 0.56 * k + 2 * drift)
                    r += (1 + depth) * sin(angle * 7 + 1.4 * k - 1.24 * depth - 4 * drift)
                    let point = CGPoint(x: r * cos(angle), y: r * sin(angle))
                    if index == 0 { line.move(to: point) } else { line.addLine(to: point) }
                }
                line.closeSubpath()
                if band == -6 {
                    context.opacity = 0.05
                    context.fill(line, with: gradient)
                }
                context.opacity = 0.76 - 0.38 * abs(k)
                context.stroke(line, with: gradient, lineWidth: 1.48 - 0.36 * abs(k))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
