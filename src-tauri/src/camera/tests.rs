use super::*;
fn frame(at_ms: u32) -> Frame {
    Frame {
        at_ms,
        jpeg: include_bytes!("gray.jpg").to_vec(),
    }
}

#[test]
fn reject_missing_stale_malformed_and_oversized_frames() {
    assert!(!valid_frames(&[], 100));
    assert!(!valid_frames(&[frame(0), frame(0)], 100));
    assert!(!valid_frames(&[frame(10), frame(5)], 100));
    assert!(!valid_frames(&[frame(100)], 100));
    assert!(!valid_frames(&vec![frame(0); MAX_FRAMES + 1], 1000));
    let mut image = frame(0);
    image.jpeg.pop();
    assert!(!valid_frames(&[image], 100));
    let mut image = frame(0);
    image.jpeg.resize(MAX_FRAME_BYTES - 2, 0);
    image.jpeg.extend([0xff, 0xd9]);
    let frames: Vec<_> = (0..=MAX_CLIP_BYTES / MAX_FRAME_BYTES)
        .map(|at| Frame {
            at_ms: at as u32,
            jpeg: image.jpeg.clone(),
        })
        .collect();
    assert!(valid_frames(&frames[..frames.len() - 1], 1000));
    assert!(!valid_frames(&frames, 1000));
    image.jpeg.insert(10, 0);
    assert!(!valid_frames(&[image], 100));
}
