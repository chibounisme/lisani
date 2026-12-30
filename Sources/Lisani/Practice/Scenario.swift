import Foundation

struct Scenario: Identifiable, Equatable {
    let title: String
    let icon: String
    let situation: String

    var id: String { title }

    static let choices = [
        Scenario(
            title: "Just talk", icon: "bubble.left.and.bubble.right",
            situation:
                "Your role is Conversation partner. A casual conversation. I want to share what is on my mind and find out what you think. Let me choose the topic."
        ),
        Scenario(
            title: "Order a coffee", icon: "cup.and.saucer",
            situation:
                "Your role is Barista. I’m at the café counter. I want to order a coffee and specify my preferences."
        ),
        Scenario(
            title: "Reschedule an appointment", icon: "calendar",
            situation:
                "Your role is Receptionist. I’m calling the front desk. I want to move my Tuesday appointment to another day and confirm the new time."
        ),
        Scenario(
            title: "Introduce yourself to a new coworker", icon: "hand.wave",
            situation:
                "Your role is New coworker. We are meeting for the first time at work. I want to introduce myself and get to know my new coworker."
        ),
        Scenario(
            title: "Ask your manager for more time", icon: "clock",
            situation:
                "Your role is My manager. My manager is checking on a report due Friday. I want to explain the delay and ask for more time."
        ),
        Scenario(
            title: "Interview for a job", icon: "briefcase",
            situation:
                "Your role is Job interviewer. I’m in a job interview. I want to explain my interest in the role and give examples of relevant experience."
        ),
    ]

    static func custom(listener: String, goal: String) throws -> Self {
        let role = listener.trimmingCharacters(in: .whitespacesAndNewlines)
        let topic = goal.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !role.containsSecret, !topic.containsSecret else { throw InputError.credential }
        guard (1...120).contains(role.count), role.contains(where: \.isLetter),
            role.rangeOfCharacter(from: .controlCharacters) == nil
        else { throw InputError.listener }
        guard (1...600).contains(topic.count), topic.contains(where: \.isLetter) else {
            throw InputError.topic
        }
        return Scenario(
            title: role, icon: "person", situation: "Your role is \(role). My situation is \(topic)")
    }
}

enum InputError: LocalizedError {
    case credential, listener, topic, key
    var errorDescription: String? {
        switch self {
        case .credential: "Remove the API key from this text."
        case .listener: "Enter one person’s role in up to 120 characters."
        case .topic: "Describe the situation in up to 600 characters."
        case .key: "Enter an OpenAI project key beginning with sk-."
        }
    }
}

extension String {
    var containsSecret: Bool {
        range(of: #"(?i)(?:sk-[a-z0-9_-]{9,}|bearer\s+[a-z0-9_./-]{12,})"#, options: .regularExpression)
            != nil
    }
}
