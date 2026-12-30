import Foundation

struct ReviewResponse: Decodable {
    private struct Message: Decodable {
        struct Item: Decodable {
            let type: String
            let text: String?
        }
        let type: String
        let role: String?
        let phase: String?
        let status: String?
        let content: [Item]?
    }

    private struct Usage: Decodable {
        struct Details: Decodable {
            struct Writes: Decodable {
                let ttl30MTokens: Int
                let ttl12HTokens: Int
            }
            let cachedTokens: Int
            let cacheWriteTokens: Int?
            let cacheWriteTokensDetails: Writes?
        }
        let inputTokens: Int
        let inputTokensDetails: Details?
        let outputTokens: Int
    }

    private let id: String
    private let model: String
    private let status: String
    private let serviceTier: String?
    private let usage: Usage?
    private let output: [Message]

    static func decode(_ data: Data, model: Reviewer) throws -> ReviewResponse {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        guard data.count <= 4_194_304, let response = try? decoder.decode(Self.self, from: data),
            !response.id.isEmpty, response.model.hasPrefix(model.rawValue)
        else { throw ReviewError.unusable }
        let suffix = response.model.dropFirst(model.rawValue.count)
        guard suffix.isEmpty || suffix.wholeMatch(of: /-[0-9]{4}-[0-9]{2}-[0-9]{2}/) != nil
        else { throw ReviewError.unusable }
        return response
    }

    func feedback() throws -> FeedbackReport {
        let messages = output.filter { $0.type != "reasoning" && $0.phase != "commentary" }
        guard status == "completed", messages.count == 1, let message = messages.first,
            message.type == "message", message.status == "completed", message.role == "assistant",
            message.phase == nil || message.phase == "final_answer",
            let content = message.content, content.allSatisfy({ $0.type == "output_text" && $0.text != nil })
        else { throw ReviewError.unusable }
        let bytes = Data(content.compactMap(\.text).joined().utf8)
        guard bytes.count <= 100_000,
            let report = try? JSONDecoder().decode(FeedbackReport.self, from: bytes),
            report.findings.count <= 12
        else { throw ReviewError.unusable }
        return report
    }

    func recordUsage(model: Reviewer, item: inout UsageItem) {
        guard let usage else { return }
        let input = usage.inputTokens
        let output = usage.outputTokens
        guard (0...100_000_000).contains(input), (0...100_000_000).contains(output) else { return }
        item.inputTokens = input
        item.outputTokens = output
        guard let details = usage.inputTokensDetails else { return }
        let cached = details.cachedTokens
        let written = details.cacheWriteTokens ?? 0
        guard (0...input).contains(cached), (0...(input - cached)).contains(written) else { return }
        var extended = 0
        if let durations = details.cacheWriteTokensDetails {
            extended = durations.ttl12HTokens
            guard (0...written).contains(extended), durations.ttl30MTokens == written - extended else {
                return
            }
        }
        let tier: Double
        switch serviceTier {
        case "default": tier = 1
        case "fast", "priority": tier = 2
        default: return
        }
        let inputRate = model == .astra ? 8.0 : 0.1
        let cacheRate = model == .astra ? 0.40 : 0.01
        let uncached = Double(input - cached - written) + 1.25 * Double(written + extended)
        let long = input > 272_000
        let inputCost = (uncached * inputRate + Double(cached) * cacheRate) * (long ? 2 : 1)
        let outputCost = Double(output) * inputRate * 5 * (long ? 1.5 : 1)
        item.costUSD = (inputCost + outputCost) * tier / 1_000_000
    }
}
