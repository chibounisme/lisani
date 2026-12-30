import AVFoundation
import SwiftUI

struct CallView: View {
    let session: LiveSession
    let title: String
    let camera: CallCamera
    let end: () -> Void

    @State private var microphones: [Microphone] = []
    @State private var inputError: String?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(spacing: 18) {
            Text(title)
                .font(.headline)
                .lineLimit(1)
                .accessibilityAddTraits(.isHeader)
                .padding(.horizontal, 94)
                .frame(maxWidth: .infinity)
                .overlay(alignment: .trailing) {
                    Text(session.elapsedMs.clockTime)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                        .accessibilityLabel("Call duration")
                        .accessibilityValue(session.elapsedMs.clockTime)
                }

            HStack(spacing: 28) {
                VStack(spacing: 24) {
                    CaptionRow(
                        name: "Partner", caption: session.partnerCaption,
                        speaking: session.partnerSpeaking, color: .primary)
                    Divider()
                    CaptionRow(
                        name: "You", caption: session.userCaption,
                        speaking: session.level > 0.08, color: .brand)
                }
                .frame(maxWidth: 680)
                if camera.isOn, let image = camera.preview {
                    Image(nsImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 160, height: 120)
                        .clipShape(.rect(cornerRadius: 20))
                        .overlay { RoundedRectangle(cornerRadius: 20).strokeBorder(.quaternary) }
                        .accessibilityLabel("Camera preview")
                }
            }
            .frame(maxHeight: .infinity)

            MicWave(session: session)
                .frame(maxWidth: 390, minHeight: 48, maxHeight: 48)
            ZStack {
                if let error = inputError {
                    Text(error).foregroundStyle(.red)
                } else if let mutedAt = session.mutedSince {
                    let remaining = max(0, 180_000 - (session.elapsedMs - mutedAt))
                    Text("Mic off. The call ends in \(remaining.clockTime) if you stay muted.")
                        .monospacedDigit()
                } else if let error = camera.error {
                    Text(error).foregroundStyle(.red)
                } else if let tip = session.tip {
                    Label(tip, systemImage: "lightbulb")
                }
            }
            .font(.callout)
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
            .frame(minHeight: 34)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.16), value: session.tip)

            controls
        }
        .padding(.horizontal, 32)
        .padding(.top, 16)
        .padding(.bottom, 32)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: camera.isOn)
        .onAppear { microphones = LiveSession.microphones() }
        .onReceive(NotificationCenter.default.publisher(for: AVCaptureDevice.wasConnectedNotification)) { _ in
            microphones = LiveSession.microphones()
        }
        .onReceive(NotificationCenter.default.publisher(for: AVCaptureDevice.wasDisconnectedNotification)) {
            _ in
            microphones = LiveSession.microphones()
        }
    }

    private var controls: some View {
        HStack(spacing: 18) {
            Button(
                camera.isOn ? "Stop video" : "Start video",
                systemImage: camera.isOn ? "video.slash" : "video"
            ) {
                Task {
                    guard !session.muted else { return }
                    await camera.toggle(elapsedMs: session.elapsedMs)
                }
            }
            .buttonStyle(.glass)
            .disabled(camera.preparing || session.muted)
            .help("Record video for your call review")

            HStack(spacing: 5) {
                Button(session.muted ? "Unmute" : "Mute", systemImage: session.muted ? "mic.slash" : "mic") {
                    session.setMuted(!session.muted)
                    if session.muted { camera.stop() }
                }
                .buttonStyle(.glass)
                .tint(session.muted ? .brand : .primary)
                .disabled(session.updatingMute)
                .keyboardShortcut("m", modifiers: [.command, .shift])

                Menu {
                    Picker(
                        "Microphone",
                        selection: Binding(
                            get: { session.microphone },
                            set: { id in
                                do {
                                    try session.switchMicrophone(id)
                                    inputError = nil
                                } catch {
                                    inputError = error.localizedDescription
                                }
                            })
                    ) {
                        Text("System default").tag(String?.none)
                        ForEach(microphones) { mic in Text(mic.name).tag(Optional(mic.id)) }
                    }
                    .pickerStyle(.inline)
                } label: {
                    Label("Choose microphone", systemImage: "chevron.down").labelStyle(.iconOnly)
                }
                .menuStyle(.button)
                .menuIndicator(.hidden)
                .buttonStyle(.glass)
                .help(microphones.first { $0.id == session.microphone }?.name ?? "System microphone")
            }

            Button("End call", systemImage: "phone.down.fill", action: end)
                .buttonStyle(.glassProminent)
                .tint(.red)
        }
        .controlSize(.large)
    }
}

private struct CaptionRow: View {
    let name: String
    let caption: String
    let speaking: Bool
    let color: Color
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 18) {
            VStack(alignment: .leading, spacing: 6) {
                Text(name).font(.headline)
                Label("Speaking", systemImage: "waveform")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.brand)
                    .opacity(speaking ? 1 : 0)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: speaking)
                    .accessibilityHidden(!speaking)
            }
            .frame(width: 85, alignment: .leading)
            .foregroundStyle(.secondary)
            Text(caption.isEmpty ? "…" : caption)
                .font(.system(size: 22, weight: .medium, design: .rounded))
                .foregroundStyle(color)
                .lineSpacing(3)
                .lineLimit(3)
                .truncationMode(.head)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(height: 90, alignment: .center)
        .accessibilityElement(children: .combine)
    }
}

private struct MicWave: View {
    let session: LiveSession
    @State private var history = [Double](repeating: 0, count: 29)
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Canvas { context, size in
            let center = history.count - 1
            let stride = size.width / Double(2 * center + 1)
            let width = min(4, stride * 0.58)
            var path = Path()
            for index in 0...center * 2 {
                let age = abs(center - index)
                let sample = reduceMotion ? history[0] : history[age]
                let attenuation = 1 - Double(age) / Double(center + 1)
                let height = width + (size.height - width) * sample * sqrt(attenuation)
                let rect = CGRect(
                    x: (Double(index) + 0.5) * stride - width / 2, y: (size.height - height) / 2,
                    width: width, height: height)
                path.addRoundedRect(in: rect, cornerSize: CGSize(width: width / 2, height: width / 2))
            }
            context.fill(
                path,
                with: .linearGradient(
                    Gradient(colors: [.blue, .brand]), startPoint: .zero,
                    endPoint: CGPoint(x: size.width, y: 0)))
        }
        .opacity(session.muted ? 0.25 : 0.8)
        .onChange(of: session.elapsedMs) {
            guard session.level > 0 || history.contains(where: { $0 > 0 }) else { return }
            history.removeLast()
            history.insert(session.level, at: 0)
        }
        .onChange(of: session.muted) {
            if session.muted { history = Array(repeating: 0, count: history.count) }
        }
        .accessibilityHidden(true)
    }
}
