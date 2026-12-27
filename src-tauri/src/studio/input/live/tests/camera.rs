use super::{app, live, record};
use crate::{
    camera::{camera_access, camera_frame, request_camera_permission},
    studio::{SharedStudio, input, lock},
};
use std::time::Duration;
use tauri::{Manager, ipc::InvokeResponseBody};

pub(super) fn packet(response: InvokeResponseBody) -> Vec<u8> {
    let InvokeResponseBody::Raw(bytes) = response else {
        panic!("Expected a binary camera frame");
    };
    bytes
}

#[tokio::test]
async fn checking_permission_never_opens_a_device_or_reuses_a_previous_microphone() {
    let app = app();
    let state = app.state::<SharedStudio>();
    let id = record(&state);
    for (call, recording, confirmed) in [(1, id, false), (2, id, true), (1, id + 1, true)] {
        assert!(
            request_camera_permission(state.clone(), call, recording, confirmed)
                .await
                .is_err()
        );
    }
    assert_eq!(
        request_camera_permission(state.clone(), 1, id, true).await,
        Ok("ready")
    );
    assert!(camera_frame(state.clone(), 1, id, 1).is_err());
    assert!(lock(&state).unwrap().camera.is_none());
    input::stop_live_input(state.clone(), 1, id, None)
        .await
        .unwrap();
    let next = record(&state);
    assert!(
        request_camera_permission(state.clone(), 1, id, true)
            .await
            .is_err()
    );
    assert!(!camera_access(state.clone(), 1, id, 1, true).await.unwrap());
    assert!(
        camera_access(state.clone(), 1, next, 1, true)
            .await
            .unwrap()
    );
    assert!(!packet(camera_frame(state.clone(), 1, next, 1).unwrap()).is_empty());
    input::cancel_recording(state).await.unwrap();
}

#[tokio::test]
async fn reopening_waits_for_native_shutdown_while_audio_keeps_flowing() {
    let app = app();
    let state = app.state::<SharedStudio>();
    let id = record(&state);
    assert!(camera_access(state.clone(), 1, id, 1, true).await.unwrap());
    // Hold the old stream just as the macOS stopRunning task does.
    let closing = lock(&state).unwrap().camera.take().unwrap();
    assert!(!camera_access(state.clone(), 1, id, 1, false).await.unwrap());
    let open = camera_access(state.clone(), 1, id, 2, true);
    tokio::pin!(open);
    assert!(
        tokio::time::timeout(Duration::from_millis(10), open.as_mut())
            .await
            .is_err()
    );
    assert!(live(&state, id).is_ok());
    assert!(camera_frame(state.clone(), 1, id, 2).is_err());
    drop(closing);
    assert!(
        tokio::time::timeout(Duration::from_secs(2), open)
            .await
            .unwrap()
            .unwrap()
    );
    assert!(!packet(camera_frame(state.clone(), 1, id, 2).unwrap()).is_empty());
    input::cancel_recording(state).await.unwrap();
}

#[tokio::test]
async fn off_before_delayed_on_wins_and_stale_commands_do_not_touch_the_next_preview() {
    let app = app();
    let state = app.state::<SharedStudio>();
    let id = record(&state);
    assert!(!camera_access(state.clone(), 1, id, 1, false).await.unwrap());
    assert!(!camera_access(state.clone(), 1, id, 1, true).await.unwrap());
    assert!(lock(&state).unwrap().camera.is_none());
    assert!(camera_access(state.clone(), 1, id, 2, true).await.unwrap());
    assert!(!camera_access(state.clone(), 1, id, 1, false).await.unwrap());
    assert!(camera_frame(state.clone(), 1, id, 1).is_err());
    assert!(!packet(camera_frame(state.clone(), 1, id, 2).unwrap()).is_empty());
    assert!(!camera_access(state.clone(), 1, id, 2, false).await.unwrap());
    assert!(live(&state, id).is_ok());
    input::cancel_recording(state).await.unwrap();
}
