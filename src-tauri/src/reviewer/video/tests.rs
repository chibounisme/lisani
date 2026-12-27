use super::*;
use crate::reviewer::tests::request;
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{Rgb, RgbImage, codecs::jpeg::JpegEncoder};

const FULL: FrameOptions = FrameOptions {
    fps: 8.,
    crop: None,
    size: None,
};

fn sample(
    ms: u64,
    x: u32,
    brightness: u8,
    width: u32,
    options: FrameOptions,
) -> (u64, f64, frames::Rendered) {
    let image = RgbImage::from_fn(width, 64, |i, j| {
        let value = if (x..x + 8).contains(&i) && (20..40).contains(&j) {
            140
        } else {
            30
        };
        Rgb([value + brightness; 3])
    });
    let mut bytes = Vec::new();
    JpegEncoder::new(&mut bytes).encode_image(&image).unwrap();
    let image = frames::render(STANDARD.encode(bytes), options).unwrap();
    (ms, ms as f64 / 1000., image)
}

impl Video {
    pub(in crate::reviewer) fn changing(times: [u64; 3]) -> Self {
        let mut video = Self::default();
        let samples = times.into_iter().zip([16, 24, 32]);
        video
            .record(samples.map(|(t, x)| sample(t, x, 0, 96, FULL)).collect())
            .unwrap();
        video
    }
}

fn movement(video: &Video) -> Value {
    let mut answer = crate::reviewer::tests::response();
    answer["findings"][0]["kind"] = json!("movement");
    answer["findings"][0]["movement"] = json!("jaw");
    crate::reviewer::report::validate(&request(), &answer.to_string(), &[[0, 900]], video).unwrap()
}

#[test]
fn frozen_frames_are_still_counted_but_cannot_back_a_movement_claim() {
    let mut video = Video::default();
    let gray = STANDARD.encode(include_bytes!("../../camera/gray.jpg"));
    let samples = [100, 200, 300].map(|t| {
        let image = frames::render(gray.clone(), FULL).unwrap();
        (t, t as f64 / 1000., image)
    });
    let output = video.record(samples.into()).unwrap();
    assert_eq!(output["frames"][1]["timestamp_seconds"], 0.2);
    assert!(output["frames"][1]["image_url"].is_string());
    let report = movement(&video);
    assert_eq!(report["videoFrames"], json!([100, 200, 300]));
    assert_eq!(report["findings"], json!([]));
    let changing = movement(&Video::changing([100, 200, 300]));
    assert_eq!(changing["findings"][0]["movement"], "jaw");
}

#[test]
fn exposure_changes_duplicate_images_and_incompatible_views_do_not_count() {
    let mut tiny = FULL;
    tiny.size = Some(Size {
        width: 8,
        height: 8,
    });
    let mut upscaled = FULL;
    upscaled.crop = Some(Crop {
        x: 18,
        y: 18,
        width: 20,
        height: 24,
    });
    upscaled.size = Some(Size {
        width: 96,
        height: 64,
    });
    let times = [100, 200, 300];
    let moving = |options| times.map(|t| sample(t, 16 + (t / 25) as u32, 0, 96, options));
    for samples in [
        times.map(|t| sample(t, 16, (t / 5) as u8, 96, FULL)),
        times.map(|t| sample(t, if t == 300 { 24 } else { 16 }, 0, 96, FULL)),
        times.map(|t| sample(t, (t / 10) as u32, 0, if t == 200 { 64 } else { 96 }, FULL)),
        moving(tiny),
        moving(upscaled),
    ] {
        let mut video = Video::default();
        video.record(samples.into()).unwrap();
        assert_eq!(video.times.len(), 3);
        assert!(video.changes.is_empty());
    }
    assert!(Video::changing([100, 200, 601]).changes.is_empty());
    assert!(Video::changing([100, 100, 300]).changes.is_empty());
}

#[test]
fn separate_crops_cannot_be_combined_into_one_sequence() {
    let mut video = Video::default();
    for x in [0, 8, 16] {
        let crop = Crop {
            x,
            y: 0,
            width: 64,
            height: 64,
        };
        let options = FrameOptions {
            crop: Some(crop),
            ..FULL
        };
        video
            .record(vec![sample(100 + u64::from(x) * 10, 32, 0, 96, options)])
            .unwrap();
    }
    assert_eq!(video.times.len(), 3);
    assert_eq!(movement(&video)["findings"], json!([]));
}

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
    let url = frames::render(jpeg(), options).unwrap().url;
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
