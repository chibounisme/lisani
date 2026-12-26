use super::*;
use crate::reviewer::tests::request;
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{Rgb, RgbImage, codecs::jpeg::JpegEncoder};

fn read() -> Read {
    serde_json::from_value(json!({
        "modalities":["frames"],"start_seconds":0.3,"end_seconds":1.8,
        "frames":{"fps":2.0, "size":{"width":8,"height":4},
            "crop":{"x":16,"y":0,"width":16,"height":16}},
        "compression":0.05
    }))
    .unwrap()
}

fn jpeg() -> String {
    let image = RgbImage::from_fn(32, 16, |x, _| {
        if x < 16 {
            Rgb([0, 0, 255])
        } else {
            Rgb([255, 0, 0])
        }
    });
    let mut bytes = Vec::new();
    JpegEncoder::new(&mut bytes).encode_image(&image).unwrap();
    STANDARD.encode(bytes)
}

#[test]
fn source_crop_precedes_resize_and_cannot_cross_bounds() {
    let mut options = read().options(&request(), BUDGET).unwrap();
    let url = frames::render(jpeg(), options).unwrap();
    let bytes = STANDARD
        .decode(url.strip_prefix("data:image/jpeg;base64,").unwrap())
        .unwrap();
    let result = image::load_from_memory(&bytes).unwrap().to_rgb8();
    assert_eq!(result.dimensions(), (8, 4));
    assert!(result.pixels().all(|p| p.0[0] > 245 && p.0[2] < 10));
    options.crop.as_mut().unwrap().x = u32::MAX;
    assert!(frames::render(jpeg(), options).is_err());
    options.crop = None;
    options.size.as_mut().unwrap().height = u32::MAX;
    assert!(frames::render(jpeg(), options).is_err());
    assert!(frames::dimensions("bad-data".into()).is_err());
}

#[test]
fn invalid_intervals_audio_only_and_excessive_frame_counts_have_no_output() {
    let mut read = read();
    assert!(read.options(&request(), 2).is_err());
    read.modalities = vec!["audio".into()];
    assert!(read.options(&request(), BUDGET).is_err());
    read.modalities.push("frames".into());
    assert!(read.options(&request(), BUDGET).is_ok());
    for (start, end) in [(2., 2.1), (-0.1, 1.), (0.5, 0.5), (1., 0.5)] {
        read.start_seconds = start;
        read.end_seconds = end;
        assert!(read.options(&request(), BUDGET).is_err());
    }
}

#[test]
fn sampling_keeps_original_capture_timestamps_without_fabricating_missing_frames() {
    let read = read();
    let mut last = None;
    let frames = [0, 299, 300, 300, 400, 799, 800, 900, 1330, 1799, 1800, 2000]
        .into_iter()
        .filter_map(|ms| read.sample(ms, 2., &mut last))
        .collect::<Vec<_>>();
    assert_eq!(frames, [0.3, 0.8, 1.33]);
    let mut req = request();
    req.start_ms = 1000;
    req.measurements = serde_json::from_value(json!([
        {"kind":"cameraOff","startMs":1250,"endMs":1475}
    ]))
    .unwrap();
    let mut chunk = Chunk {
        at_ms: 1350,
        duration_ms: 0,
        data: jpeg(),
        track: "camera".into(),
    };
    assert!(!eligible(&req, &chunk));
    chunk.at_ms = 1475;
    assert!(eligible(&req, &chunk));
    chunk.track = "partner".into();
    assert!(!eligible(&req, &chunk));
}

#[test]
fn a_request_that_overhangs_the_source_returns_only_the_last_available_frames() {
    let mut read = read();
    read.start_seconds = 1.5;
    read.end_seconds = 10.0;
    let options = read.options(&request(), 1).unwrap();
    let mut last = None;
    assert_eq!(read.sample(1675, options.fps, &mut last), Some(1.675));
    assert_eq!(read.sample(2000, options.fps, &mut last), None);
}

#[test]
fn permits_incomplete_camera_requests_to_report_unavailable_media() {
    let item = json!({
        "type":"video_read_call","execution":"client","status":"completed","call_id":"call_4",
        "start_seconds":0.5,"end_seconds":1.5,"modalities":["frames"],"video_id":"camera"
    });
    let mut read = Read::decode(&item).unwrap();
    assert!(matches!(read.options(&request(), BUDGET), Err(UNAVAILABLE)));
}

#[test]
fn absent_range_requests_no_private_frames_and_returns_a_safe_diagnostic() {
    let call = json!({
        "type":"video_read_call","execution":"client","status":"completed",
        "call_id":"call_9","modalities":["frames"],"video_id":"camera",
        "frames":{"fps":3},"private":"ignored"
    });
    let message = Read::decode(&call).err().unwrap();
    assert!(message.contains("start"));
    assert!(!message.contains("ignored"));
    assert!(
        Video {
            sent: BUDGET,
            ..Default::default()
        }
        .exhausted()
    );
}
