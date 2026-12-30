import Foundation

enum UsagePeriod: String, CaseIterable {
    case week = "7 days"
    case month = "30 days"
    case current = "This month"
    case all = "All time"

    func interval(ending now: Date, calendar: Calendar) -> Range<Date> {
        let today = calendar.startOfDay(for: now)
        let start: Date?
        switch self {
        case .week: start = calendar.date(byAdding: .day, value: -6, to: today)
        case .month: start = calendar.date(byAdding: .day, value: -29, to: today)
        case .current: start = calendar.dateInterval(of: .month, for: today)?.start
        case .all: start = nil
        }
        let end = calendar.date(byAdding: .day, value: 1, to: today) ?? .distantFuture
        return (start ?? .distantPast)..<end
    }
}

struct UsageTotals {
    let cost: Double?
    let incomplete: Bool
    let durationMs: Int
    let inputTokens: Int
    let outputTokens: Int
    let calls: Int

    init(_ rows: [UsageItem]) {
        let estimates = rows.compactMap(\.costUSD)
        cost = estimates.isEmpty ? nil : estimates.reduce(0, +)
        incomplete = estimates.count < rows.count
        durationMs = rows.reduce(0) { $0 + $1.durationMs }
        inputTokens = rows.compactMap(\.inputTokens).reduce(0, +)
        outputTokens = rows.compactMap(\.outputTokens).reduce(0, +)
        calls = rows.count { $0.kind == "Call" }
    }

    var estimate: String {
        guard let cost else { return "Unavailable" }
        let precision = FloatingPointFormatStyle<Double>.Currency(code: "USD").precision(
            .fractionLength(2...5))
        let amount =
            cost > 0 && cost < 0.00001 ? "<" + 0.00001.formatted(precision) : cost.formatted(precision)
        return incomplete ? "\(amount) (partial)" : amount
    }
}

struct UsageGroup<Key: Hashable>: Identifiable {
    let id: Key
    let created: Date
    let totals: UsageTotals

    init(_ id: Key, _ rows: [UsageItem]) {
        self.id = id
        created = rows.map(\.created).min() ?? .distantPast
        totals = UsageTotals(rows)
    }
}

struct UsageReport {
    let totals: UsageTotals
    let sessions: [UsageGroup<String>]
    let models: [UsageGroup<String>]
    let trend: [UsageGroup<Date>]
    let unit: Calendar.Component

    init(
        rows: [UsageItem], period: UsagePeriod, now: Date = .now, calendar: Calendar = .current
    ) {
        let interval = period.interval(ending: now, calendar: calendar)
        let filtered = rows.filter { interval.contains($0.created) }
        totals = UsageTotals(filtered)
        sessions = Dictionary(grouping: filtered, by: \.callID).map(UsageGroup.init).sorted {
            $0.created == $1.created ? $0.id < $1.id : $0.created > $1.created
        }
        models = Dictionary(grouping: filtered, by: \.model).map(UsageGroup.init).sorted {
            $0.id < $1.id
        }
        let first = filtered.map(\.created).min() ?? now
        let span = calendar.dateComponents([.day], from: first, to: now).day ?? 0
        let bucket: Calendar.Component = span > 60 ? .month : .day
        unit = bucket
        trend = Dictionary(grouping: filtered) {
            calendar.dateInterval(of: bucket, for: $0.created)?.start ?? $0.created
        }.map(UsageGroup.init).sorted { $0.id < $1.id }
    }
}
