import Charts
import SwiftUI

struct UsageView: View {
    let model: Workspace
    @State private var period = UsagePeriod.month

    var body: some View {
        ScrollPage(title: "Usage") {
            if model.usage.isEmpty {
                Text("No activity yet.").foregroundStyle(.secondary)
            } else {
                let report = UsageReport(rows: model.usage, period: period)
                Picker("Date range", selection: $period) {
                    ForEach(UsagePeriod.allCases, id: \.self) { period in
                        Text(period.rawValue).tag(period)
                    }
                }
                .labelsHidden()
                .pickerStyle(.segmented)
                .controlSize(.large)
                if report.sessions.isEmpty {
                    Text("No activity in this period.").foregroundStyle(.secondary)
                    Button("Show all usage") { period = .all }.buttonStyle(.glass)
                } else {
                    overview(report)
                    breakdown(report.models)
                    sessions(report.sessions)
                }
                HStack {
                    Link("OpenAI usage", destination: URL(string: "https://platform.openai.com/usage")!)
                    Spacer()
                    InlineRemoval(
                        label: "Clear usage",
                        warning:
                            "Clear usage for all dates on this Mac? Saved calls and OpenAI charges stay unchanged."
                    ) {
                        await model.remove(.usage)
                    }
                }
            }
        }
        .disabled(model.editing)
    }

    @ViewBuilder
    private func overview(_ report: UsageReport) -> some View {
        let totals = report.totals
        VStack(alignment: .leading, spacing: 10) {
            LabeledContent("Estimated cost", value: totals.estimate)
                .font(.title3.weight(.semibold))
            if totals.calls > 0 {
                LabeledContent("Calls", value: totals.calls.formatted())
            }
            if totals.durationMs > 0 {
                LabeledContent("Recorded time", value: totals.durationMs.clockTime)
            }
            if totals.incomplete {
                Text("Some costs are unavailable. Check OpenAI usage for the full amount.")
                    .foregroundStyle(.secondary)
            }
        }
        .labeledContentStyle(UsageLabel())
        .monospacedDigit()
        if report.trend.count > 1, let total = totals.cost, total > 0 {
            Chart(report.trend) { point in
                if let cost = point.totals.cost {
                    BarMark(
                        x: .value("Date", point.id, unit: report.unit),
                        y: .value("Estimated cost (USD)", cost)
                    )
                    .foregroundStyle(Color.brand)
                    .cornerRadius(3)
                    .accessibilityValue(point.totals.estimate)
                }
            }
            .chartYAxis {
                AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) {
                    AxisGridLine()
                    AxisValueLabel(
                        format: FloatingPointFormatStyle<Double>.Currency(code: "USD").precision(
                            .fractionLength(2...5)))
                }
            }
            .frame(height: 136)
        }
    }

    private func breakdown(_ groups: [UsageGroup<String>]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("By model").font(.headline).accessibilityAddTraits(.isHeader)
            ForEach(groups) { group in
                let totals = group.totals
                LabeledContent {
                    Text(totals.estimate).monospacedDigit()
                } label: {
                    Text(modelName(group.id))
                    if totals.inputTokens + totals.outputTokens > 0 {
                        Text("\(totals.inputTokens) input · \(totals.outputTokens) output tokens")
                    } else if totals.durationMs > 0 {
                        Text(totals.durationMs.clockTime).monospacedDigit()
                    }
                }
            }
        }
        .labeledContentStyle(UsageLabel())
    }

    private func sessions(_ groups: [UsageGroup<String>]) -> some View {
        let saved = Dictionary(model.calls.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return LazyVStack(alignment: .leading, spacing: 0) {
            Text("By session").font(.headline).accessibilityAddTraits(.isHeader)
                .padding(.bottom, 6)
            ForEach(groups) { group in
                if let call = saved[group.id] {
                    Button {
                        model.open(call)
                    } label: {
                        session(group, title: call.title)
                    }
                    .buttonStyle(.plain)
                } else {
                    session(group, title: nil)
                }
                Divider()
            }
        }
    }

    private func session(_ group: UsageGroup<String>, title: String?) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                if let title { Text(title).font(.headline).lineLimit(2) }
                Text(group.created, format: .dateTime.month().day().year().hour().minute())
                    .foregroundStyle(.secondary)
            }
            Spacer()
            if group.totals.durationMs > 0 {
                Text(group.totals.durationMs.clockTime).foregroundStyle(.secondary)
            }
            Text(group.totals.estimate)
            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                .opacity(title == nil ? 0 : 1)
                .accessibilityHidden(true)
        }
        .monospacedDigit()
        .padding(.vertical, 13)
        .contentShape(Rectangle())
    }

    private func modelName(_ id: String) -> String {
        id == LiveProtocol.model ? "GPT-Live 1.2" : Reviewer(rawValue: id)?.label ?? id
    }
}

private struct UsageLabel: LabeledContentStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack {
            VStack(alignment: .leading) { configuration.label }
            Spacer()
            configuration.content
        }
        .accessibilityElement(children: .combine)
    }
}
