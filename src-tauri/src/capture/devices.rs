use super::{FORMAT, NO_DEVICE};
use cpal::traits::{DeviceTrait, HostTrait};
use serde::Serialize;

pub(super) fn input_error(error: cpal::Error) -> &'static str {
    use cpal::ErrorKind;
    match error.kind() {
        ErrorKind::DeviceBusy => {
            "The microphone is busy. Close the other app using it or choose another input."
        }
        ErrorKind::UnsupportedConfig => FORMAT,
        #[cfg(target_os = "macos")]
        ErrorKind::PermissionDenied => super::permission::DENIED,
        #[cfg(target_os = "linux")]
        ErrorKind::PermissionDenied => {
            "Microphone access was denied. Check your sound settings or use another input."
        }
        #[cfg(windows)]
        ErrorKind::PermissionDenied | ErrorKind::BackendError => {
            "Check your input and allow desktop apps in Settings → Privacy & security → Microphone."
        }
        _ => NO_DEVICE,
    }
}

#[derive(Serialize)]
pub struct Input {
    id: String,
    name: String,
}

pub fn inputs() -> Result<Vec<Input>, &'static str> {
    if cfg!(feature = "smoke") {
        return Ok(vec![Input {
            id: "lisani-fixture".into(),
            name: "Synthetic input".into(),
        }]);
    }
    Ok(cpal::default_host()
        .input_devices()
        .map_err(input_error)?
        .filter_map(|device| {
            Some(Input {
                id: device.id().ok()?.to_string(),
                name: device.description().ok()?.name().to_owned(),
            })
        })
        .collect())
}
