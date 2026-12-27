use super::{FORMAT, NO_DEVICE};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, SupportedStreamConfig};
use serde::Serialize;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

pub(super) fn input_error(error: cpal::Error) -> &'static str {
    use cpal::ErrorKind;
    match error.kind() {
        ErrorKind::DeviceBusy => "error.closeMic",
        ErrorKind::UnsupportedConfig => FORMAT,
        #[cfg(target_os = "macos")]
        ErrorKind::PermissionDenied => super::permission::DENIED,
        #[cfg(target_os = "linux")]
        ErrorKind::PermissionDenied => "error.deniedMic",
        #[cfg(windows)]
        ErrorKind::PermissionDenied | ErrorKind::BackendError => "error.allowWindows",
        _ => NO_DEVICE,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Input {
    is_default: bool,
    id: String,
    name: String,
}

pub fn inputs() -> Result<Vec<Input>, &'static str> {
    if cfg!(any(test, feature = "smoke")) {
        return Ok(vec![
            Input {
                is_default: true,
                id: "lisani-fixture".into(),
                name: "Synthetic input".into(),
            },
            Input {
                is_default: false,
                id: "lisani-second".into(),
                name: "Second synthetic input".into(),
            },
        ]);
    }
    let host = cpal::default_host();
    let default = host
        .default_input_device()
        .and_then(|device| device.id().ok());
    Ok(host
        .input_devices()
        .map_err(input_error)?
        .filter_map(|device| {
            let id = device.id().ok()?;
            Some(Input {
                is_default: default.as_ref() == Some(&id),
                id: id.to_string(),
                name: device.description().ok()?.name().to_owned(),
            })
        })
        .collect())
}

pub(super) fn input(id: Option<&str>) -> Result<(Device, SupportedStreamConfig), &'static str> {
    if cfg!(any(test, feature = "smoke")) {
        return Err(NO_DEVICE);
    }
    let host = cpal::default_host();
    let device = match id {
        None => host.default_input_device(),
        Some(id) => host.device_by_id(&id.parse().map_err(|_| NO_DEVICE)?),
    }
    .ok_or(NO_DEVICE)?;
    let config = device.default_input_config().map_err(input_error)?;
    if !(8000..=384_000).contains(&config.sample_rate()) || config.channels() == 0 {
        return Err(NO_DEVICE);
    }
    Ok((device, config))
}

fn selected(inputs: Vec<Input>, id: Option<&str>) -> Result<String, &'static str> {
    inputs
        .into_iter()
        .find(|input| match id {
            Some(id) => input.id == id,
            None => input.is_default,
        })
        .map(|input| input.id)
        .ok_or(NO_DEVICE)
}

pub fn verify_input(id: Option<&str>, active: impl Fn() -> bool) -> Result<String, &'static str> {
    #[cfg(target_os = "macos")]
    if super::permission::access() != "granted" {
        return Err(super::permission::DENIED);
    }
    let expected = selected(inputs()?, id)?;
    if !cfg!(any(test, feature = "smoke")) {
        let (device, config) = input(id)?;
        if device.id().map_err(input_error)?.to_string() != expected {
            return Err(NO_DEVICE);
        }
        if !matches!(
            config.sample_format(),
            SampleFormat::F32 | SampleFormat::I16 | SampleFormat::I32
        ) {
            return Err(FORMAT);
        }
        if !cfg!(target_os = "macos") {
            probe(&device, config, active)?;
            if selected(inputs()?, id)? != expected {
                return Err(NO_DEVICE);
            }
        }
    }
    Ok(expected)
}

fn probe(
    device: &Device,
    config: SupportedStreamConfig,
    active: impl Fn() -> bool,
) -> Result<(), &'static str> {
    let ready = Arc::new(AtomicBool::new(false));
    let failed = Arc::new(AtomicBool::new(false));
    let received = ready.clone();
    let error = failed.clone();
    let timeout = Duration::from_secs(2);
    if !active() {
        return Err(NO_DEVICE);
    }
    // Verify delivery of a frame without copying samples into a take or a meter.
    let channels = usize::from(config.channels());
    let stream = device
        .build_input_stream_raw(
            config.config(),
            config.sample_format(),
            move |data, _| {
                if data.len() >= channels {
                    received.store(true, Ordering::Release);
                }
            },
            move |err| {
                if err.kind() != cpal::ErrorKind::RealtimeDenied {
                    error.store(true, Ordering::Release);
                }
            },
            Some(timeout),
        )
        .map_err(input_error)?;
    if !active() {
        return Err(NO_DEVICE);
    }
    stream.play().map_err(input_error)?;
    let started = Instant::now();
    while active() && !failed.load(Ordering::Acquire) && started.elapsed() < timeout {
        if ready.load(Ordering::Acquire) {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    Err(NO_DEVICE)
}

#[test]
fn test_inputs_only_offer_fixtures_and_never_resolve_to_hardware() {
    let devices = inputs().unwrap();
    assert_eq!(devices.len(), 2);
    assert!(devices[0].is_default);
    assert_eq!(devices[0].id, "lisani-fixture");
    assert!(!devices[1].is_default);
    assert_eq!(devices[1].id, "lisani-second");
    for id in [None, Some("lisani-fixture"), Some("unknown")] {
        assert!(matches!(input(id), Err(NO_DEVICE)));
    }
}

#[test]
fn a_missing_input_cannot_fall_back_to_an_unchecked_microphone() {
    let devices = |is_default| {
        vec![Input {
            id: "fixture".into(),
            name: "Test".into(),
            is_default,
        }]
    };
    assert_eq!(selected(devices(true), None).unwrap(), "fixture");
    assert_eq!(
        selected(devices(false), Some("fixture")).unwrap(),
        "fixture"
    );
    assert_eq!(selected(devices(false), None), Err(NO_DEVICE));
    assert_eq!(
        selected(devices(true), Some("disconnected")),
        Err(NO_DEVICE)
    );
    assert_eq!(selected(vec![], None), Err(NO_DEVICE));
}
