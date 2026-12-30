import Testing

@testable import Lisani

@Test func breathingCountdownAndPhaseBoundaries() {
    var clock = BreathClock()
    #expect(clock.pace == .extended)
    clock.start(at: 12)
    #expect(clock.frame(at: 12).phase == .ready)
    #expect(clock.frame(at: 12).seconds == 4)
    clock.toggle(at: 14)
    #expect(!clock.paused)
    #expect(clock.frame(at: 16).phase == .inhale)
    #expect(clock.frame(at: 16).seconds == 4)
    #expect(clock.frame(at: 18).depth > 0.49)
    #expect(clock.frame(at: 20).phase == .exhale)
    #expect(clock.frame(at: 20).seconds == 6)
    #expect(clock.frame(at: 20).depth == 1)
    #expect(clock.frame(at: 26).depth == 0)
    #expect(clock.frame(at: 26).remaining == 50)
}

@Test func breathingPausesFreezeTheWaveAndTimer() {
    var clock = BreathClock()
    clock.start(at: 0)
    clock.toggle(at: 11.5)
    let paused = clock.frame(at: 220)
    #expect(paused.phase == .paused)
    #expect(paused.remaining == 53)
    clock.toggle(at: 220)
    let resumed = clock.frame(at: 220)
    #expect(resumed.depth == paused.depth)
    #expect(resumed.seconds == paused.seconds)
    #expect(resumed.phase == .exhale)
    clock.stop()
    #expect(clock.frame(at: 229).phase == .idle)
}

@Test(arguments: BreathClock.Pace.allCases, [1, 5])
func breathingEndsOnACompleteCycle(pace: BreathClock.Pace, minutes: Int) {
    var clock = BreathClock()
    clock.pace = pace
    clock.minutes = minutes
    clock.start(at: 0)
    let finish = Double(minutes * 60 + 4)
    let before = clock.frame(at: finish - 0.01)
    #expect(before.phase == .exhale)
    #expect(before.depth < 0.001)
    #expect(before.remaining == 1)
    #expect(clock.frame(at: finish).phase == .finished)
    clock.stop(completed: true)
    #expect(clock.finished && !clock.active)
    clock.start(at: finish + 2)
    #expect(clock.frame(at: finish + 2).phase == .ready)
}
