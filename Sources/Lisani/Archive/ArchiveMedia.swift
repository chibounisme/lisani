import Foundation
import ImageIO

private let maxAudioBytes = 7_200_000 * 32
private let maxFrameBytes = 256 * 1024
private let frameBudget = 256 * 1024 * 1024

private func validFrame(_ data: Data) -> Bool {
    guard data.count <= maxFrameBytes, data.starts(with: [0xff, 0xd8]), data.suffix(2) == Data([0xff, 0xd9]),
        let source = CGImageSourceCreateWithData(data as CFData, nil),
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
        let width = properties[kCGImagePropertyPixelWidth] as? Int,
        let height = properties[kCGImagePropertyPixelHeight] as? Int
    else { return false }
    return (1...2048).contains(width) && (1...2048).contains(height)
}

extension ArchiveDatabase {
    func replaceMedia(_ media: CallMedia, for id: String) throws {
        try write("DELETE FROM native_media WHERE call_id=?", [.text(id)])
        func save(_ track: String, _ at: Int, _ bytes: Data) throws {
            try write(
                "INSERT INTO native_media(call_id,track,at_ms,bytes) VALUES(?,?,?,?)",
                [.text(id), .text(track), .integer(at), .bytes(bytes)]
            )
        }
        for (track, pcm) in [("you", media.you), ("partner", media.partner)] where !pcm.isEmpty {
            guard pcm.count <= 1_800_000 * 32, pcm.count.isMultiple(of: 2) else {
                throw ArchiveError.invalidRecord
            }
            try save(track, 0, pcm)
        }
        guard media.frames.count <= 7_200 else { throw ArchiveError.invalidRecord }
        var last = -1
        for frame in media.frames {
            guard frame.atMs > last, frame.atMs <= 1_800_000, frame.jpeg.count <= 32 * 1024,
                validFrame(frame.jpeg)
            else { throw ArchiveError.invalidRecord }
            try save("camera", frame.atMs, frame.jpeg)
            last = frame.atMs
        }
    }

    func nativeMedia(_ id: String) throws -> CallMedia {
        var media = CallMedia()
        var remaining = frameBudget
        try query(
            "SELECT track,at_ms,bytes FROM native_media WHERE call_id=? ORDER BY track,at_ms", [.text(id)]
        ) { row in
            if row.text(0) == "camera" {
                try media.appendFrame(
                    row.data(2, limit: maxFrameBytes), at: row.int(1), remaining: &remaining)
            } else {
                guard let pcm = row.data(2, limit: maxAudioBytes), pcm.count.isMultiple(of: 2) else {
                    throw ArchiveError.damaged
                }
                switch row.text(0) {
                case "you": media.you = pcm
                case "partner": media.partner = pcm
                default: throw ArchiveError.damaged
                }
            }
        }
        return media
    }

    func legacyMedia(_ id: String) throws -> CallMedia {
        guard try hasTable("archive_chunks") else { return CallMedia() }
        var media = CallMedia()
        var remaining = frameBudget
        var damaged = false
        try query(
            """
            SELECT track,at_ms,duration_ms,data FROM archive_chunks
            WHERE call_id=? AND track IN ('you','partner','camera') ORDER BY track,at_ms
            """, [.text(id)]
        ) { row in
            let at = row.int(1)
            let duration = row.int(2)
            if row.text(0) == "camera" {
                do {
                    try media.appendFrame(row.data(3, limit: maxFrameBytes), at: at, remaining: &remaining)
                } catch { damaged = true }
                return
            }
            guard (1...120_000).contains(duration), (0...(7_200_000 - duration)).contains(at),
                let pcm = row.data(3, limit: 120_000 * 32), pcm.count.isMultiple(of: 2),
                abs(pcm.count - duration * 32) < 32
            else {
                damaged = true
                return
            }
            if row.text(0) == "you" {
                media.you.place(pcm, at: at)
            } else {
                media.partner.place(pcm, at: at)
            }
        }
        if damaged && media.you.isEmpty && media.partner.isEmpty && media.frames.isEmpty {
            throw ArchiveError.damaged
        }
        return media
    }
}

extension CallMedia {
    mutating func appendFrame(_ jpeg: Data?, at: Int, remaining: inout Int) throws {
        guard (0...7_200_000).contains(at), let jpeg, jpeg.count <= remaining, validFrame(jpeg) else {
            throw ArchiveError.damaged
        }
        remaining -= jpeg.count
        frames.append(TimedFrame(atMs: at, jpeg: jpeg))
    }
}

extension Data {
    mutating func place(_ pcm: Data, at milliseconds: Int) {
        let offset = milliseconds * 32
        if count < offset + pcm.count { count = offset + pcm.count }
        replaceSubrange(offset..<(offset + pcm.count), with: pcm)
    }
}
