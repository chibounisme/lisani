use super::*;
use crate::reviewer::tests::request;

#[test]
fn a_window_with_only_playback_cannot_produce_an_audio_item() {
    let mut req = request();
    req.start_ms = 1000;
    req.end_ms = 1010;
    let meta = json!({
        "status":"complete","measures":[],"gaps":[],
        "ranges":{"you":[[0,2000]]},
        "recoveredRanges":{"you":[[0,2000]]},
        "playbackMatches":[[1000,1010]]
    });
    let coverage = req.protect_media(&meta).unwrap();
    let mut audio = Audio::for_review(&req, &coverage);
    let chunk = Chunk {
        track: "you".into(),
        at_ms: 1000,
        duration_ms: 10,
        data: STANDARD.encode([47; BYTES_MS * 10]),
    };
    audio.add(chunk, 1000, 1010).unwrap();
    assert!(matches!(audio.finish(), Err(MEDIA)));
}

#[test]
fn masks_verified_playback_in_place_without_silencing_mixed_speech() {
    let mut req = request();
    req.start_ms = 1000;
    req.end_ms = 1010;
    let meta = json!({
        "status":"complete",
        "review":{
            "checked":[[0,1000],[1010,2000]],
            "missing":[[1000,1010]],
            "audioRanges":[[0,990],[1020,2000]]
        },
        "ranges":{"you":[[0,2000]],"partner":[[0,2000]]},
        "recoveredRanges":{"you":[[0,2000]],"partner":[[0,2000]]},
        "playbackMatches":[[990,1002],[1004,1006],[1007,1020]],
        "measures":[{"kind":"overlap","startMs":1002,"endMs":1004}],
        "gaps":[]
    });
    let coverage = req.protect_media(&meta).unwrap();
    let mut audio = Audio::for_review(&req, &coverage);
    let bytes: Vec<u8> = (1..=10).flat_map(|v| [v; BYTES_MS]).collect();
    let chunk = Chunk {
        track: "you".into(),
        at_ms: 1000,
        duration_ms: 10,
        data: STANDARD.encode(bytes),
    };
    audio.add(chunk, 1000, 1010).unwrap();
    let mic = audio.finish().unwrap();
    assert_eq!(mic.ranges, [[1002, 1004], [1006, 1007]]);
    assert!(coverage.complete(&req, &mic.ranges));
    assert!(!coverage.complete(&req, &[[1002, 1004]]));
    let item = mic.item.unwrap();
    let url = item["audio_url"].as_str().unwrap();
    let sent = STANDARD.decode(url.split_once(',').unwrap().1).unwrap();
    let expected: Vec<u8> = [0, 0, 3, 4, 0, 0, 7, 0, 0, 0]
        .into_iter()
        .flat_map(|v| [v; BYTES_MS])
        .collect();
    assert_eq!(sent, expected);
}
