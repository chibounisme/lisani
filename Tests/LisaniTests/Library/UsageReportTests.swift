import Foundation
import Testing

@testable import Lisani

struct UsageReportTests {
    @Test func calendarRangesFollowLocalMidnightAcrossDaylightSaving() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try #require(TimeZone(identifier: "America/New_York"))
        let now = try #require(calendar.date(from: DateComponents(year: 2026, month: 3, day: 9, hour: 11)))
        let week = UsagePeriod.week.interval(ending: now, calendar: calendar)
        #expect(calendar.component(.day, from: week.lowerBound) == 3)
        #expect(calendar.component(.hour, from: week.lowerBound) == 0)
        #expect(calendar.component(.day, from: week.upperBound) == 10)
        #expect(calendar.component(.hour, from: week.upperBound) == 0)
        #expect(week.upperBound.timeIntervalSince(week.lowerBound) == 167 * 3600)
        let current = UsagePeriod.current.interval(ending: now, calendar: calendar)
        #expect(calendar.component(.day, from: current.lowerBound) == 1)
        let month = UsagePeriod.month.interval(ending: now, calendar: calendar)
        #expect(calendar.dateComponents([.day], from: month.lowerBound, to: month.upperBound).day == 30)
    }

    @Test func estimatesKeepUnknownCostsDistinctFromZeroAndGroupRepeatedReviews() throws {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let week = UsagePeriod.week.interval(ending: now, calendar: .current)
        let first = UsageItem(
            callID: "first", created: week.lowerBound, model: "Voice", kind: "Call",
            durationMs: 42_000, costUSD: 0.05
        )
        let review = UsageItem(
            callID: "first", created: now, model: "Review", kind: "Review",
            inputTokens: 1000, outputTokens: 80, costUSD: 0.002
        )
        let later = UsageItem(
            callID: "first", created: now, model: "Review", kind: "Review",
            inputTokens: 200, outputTokens: 50
        )
        let last = UsageItem(callID: "last", created: now, model: "Voice", kind: "Call", costUSD: 0)
        let old = UsageItem(
            callID: "past", created: week.lowerBound.addingTimeInterval(-1), model: "Voice", kind: "Call",
            costUSD: 1
        )
        let report = UsageReport(rows: [old, review, last, first, later], period: .week, now: now)
        #expect(report.totals.incomplete)
        #expect(report.totals.estimate.contains("partial"))
        let total = try #require(report.totals.cost)
        #expect(abs(total - 0.052) < 0.00000001)
        #expect(report.totals.calls == 2)
        #expect(report.totals.durationMs == 42_000)
        #expect(report.sessions.map(\.id) == ["last", "first"])
        #expect(report.sessions.first?.totals.cost == 0)
        #expect(report.sessions.first?.totals.incomplete == false)
        #expect(report.models.map(\.id) == ["Review", "Voice"])
        #expect(report.models.first?.totals.inputTokens == 1200)
        #expect(report.models.first?.totals.outputTokens == 130)
        #expect(report.trend.count == 2)
        #expect(report.trend.first?.totals.cost == 0.05)
        #expect(report.trend.last?.totals.incomplete == true)
        #expect(UsageTotals([later]).estimate == "Unavailable")
        #expect(UsageTotals([later]).cost == nil)
    }

    @Test func longHistoriesUseCalendarMonthsAndTinyNonzeroChargesStayVisible() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let charge = UsageItem(
            callID: "test", created: now.addingTimeInterval(-100 * 86_400), model: "Voice",
            kind: "Test", costUSD: 0.0000001
        )
        let report = UsageReport(rows: [charge], period: .all, now: now)
        #expect(report.unit == .month)
        #expect(report.totals.estimate.hasPrefix("<"))
        #expect(UsageReport(rows: [charge], period: .month, now: now).sessions.isEmpty)
    }

    @Test func historySearchCombinesTitlesNotesAndBothSpeakers() {
        let call = PracticeCall(
            title: "Café", situation: "Order a drink",
            turns: [
                SpeechTurn(speaker: .partner, startMs: 0, endMs: 800, text: "Hot or iced?"),
                SpeechTurn(speaker: .you, startMs: 900, endMs: 1500, text: "Cold, please."),
            ],
            notes: "Ask about milk."
        )
        #expect(call.matches("  cafe   MILK cold iced "))
        #expect(call.matches("Drink"))
        #expect(call.matches("   "))
        #expect(!call.matches("milk train"))
    }
}
