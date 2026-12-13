use tauri::image::Image;

const RECORDING: [u8; 4] = [225, 46, 62, 255];

pub(super) fn status(recording: bool) -> Image<'static> {
    if cfg!(target_os = "macos") {
        menu_bar(recording)
    } else {
        color(recording)
    }
}

fn menu_bar(recording: bool) -> Image<'static> {
    let template = tauri::include_image!("icons/tray-template.png");
    if !recording {
        return template;
    }
    let mut image = template.rgba().to_vec();
    for pixel in image.as_chunks_mut::<4>().0 {
        pixel[..3].copy_from_slice(&RECORDING[..3]);
    }
    Image::new_owned(image, template.width(), template.height())
}

fn color(recording: bool) -> Image<'static> {
    let logo = tauri::include_image!("icons/32x32.png");
    if !recording {
        return logo;
    }
    // Fit the circle and its contrasting rim inside the lower corner of the 32px tray asset.
    let mut image = logo.rgba().to_vec();
    for (i, pixel) in image.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        let x = (i % 32) as f32 - 25.5;
        let y = (i / 32) as f32 - 25.5;
        let radius = x.hypot(y);
        if radius >= 6.0 {
            continue;
        }
        let rim = (radius - 3.5).clamp(0.0, 1.0);
        let coverage = (6.0 - radius).min(1.0);
        let alpha = coverage + (1.0 - coverage) * f32::from(pixel[3]) / 255.0;
        for channel in 0..3 {
            let dot = f32::from(RECORDING[channel]) * (1.0 - rim) + 255.0 * rim;
            let base = f32::from(pixel[channel]);
            pixel[channel] = (base + (dot - base) * coverage / alpha).round() as u8;
        }
        pixel[3] = (alpha * 255.0).round() as u8;
    }
    Image::new_owned(image, logo.width(), logo.height())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pixel(image: &Image<'_>, x: usize, y: usize) -> [u8; 4] {
        let i = (y * image.width() as usize + x) * 4;
        image.rgba()[i..i + 4].try_into().unwrap()
    }

    #[test]
    fn the_menu_bar_preserves_the_lam_and_star_mask_while_recording() {
        let idle = menu_bar(false);
        let recording = menu_bar(true);
        assert_eq!((idle.width(), idle.height()), (44, 44));
        assert_eq!((recording.width(), recording.height()), (44, 44));
        assert_eq!(pixel(&idle, 17, 17)[3], 255);
        assert_eq!(pixel(&idle, 24, 17)[3], 0);
        assert_eq!(pixel(&idle, 32, 17)[3], 255);
        let (idle_pixels, _) = idle.rgba().as_chunks::<4>();
        let (active_pixels, _) = recording.rgba().as_chunks::<4>();
        assert!(idle_pixels.iter().any(|p| matches!(p[3], 1..=254)));
        for (idle, active) in idle_pixels.iter().zip(active_pixels) {
            assert_eq!(&idle[..3], &[0, 0, 0]);
            assert_eq!(&active[..3], &RECORDING[..3]);
            assert_eq!(idle[3], active[3]);
        }
    }

    #[test]
    fn the_color_tray_keeps_the_logo_and_adds_a_recording_dot() {
        let idle = color(false);
        let recording = color(true);
        assert_eq!((idle.width(), idle.height()), (32, 32));
        assert_ne!(pixel(&idle, 13, 13), pixel(&idle, 17, 13));
        assert_eq!(pixel(&recording, 13, 13), pixel(&idle, 13, 13));
        assert_eq!(pixel(&recording, 21, 26), [255; 4]);
        assert_eq!(pixel(&recording, 26, 26), RECORDING);
        assert_ne!(pixel(&idle, 26, 26), RECORDING);
        assert_eq!(pixel(&recording, 0, 0)[3], 0);
    }
}
