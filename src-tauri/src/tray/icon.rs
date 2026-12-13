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
    static LOGO: Image<'static> = tauri::include_image!("icons/128x128@2x.png");
    // Tauri caps a menu image at 22 points. Sample four source pixels per axis at 2×.
    const WIDTH: usize = 48;
    const HEIGHT: usize = 44;
    const SIDE: usize = 4;
    // The artwork is centered on (127, 126) inside the 256-pixel icon.
    let top = 126 - HEIGHT * SIDE / 2;
    let left = 127 - WIDTH * SIDE / 2;
    let mut image = vec![0_u8; WIDTH * HEIGHT * 4];
    let rows = LOGO.rgba().chunks_exact(LOGO.width() as usize * 4);
    for (y, row) in rows.skip(top).take(HEIGHT * SIDE).enumerate() {
        for (x, pixel) in row
            .as_chunks::<4>()
            .0
            .iter()
            .skip(left)
            .take(WIDTH * SIDE)
            .enumerate()
        {
            // The three waves and the sun have more red than the teal background.
            if pixel[0] < 76 || pixel[3] < 128 {
                continue;
            }
            let index = 4 * (y / SIDE * WIDTH + x / SIDE);
            if recording {
                image[index..index + 3].copy_from_slice(&RECORDING[..3]);
            }
            image[index + 3] = image[index + 3].saturating_add((256 / (SIDE * SIDE)) as u8);
        }
    }
    Image::new_owned(image, WIDTH as u32, HEIGHT as u32)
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
    fn the_menu_bar_shows_three_waves_and_a_separate_sun() {
        let idle = menu_bar(false);
        let recording = menu_bar(true);
        assert_eq!((idle.width(), idle.height()), (48, 44));
        let strokes = |x| {
            (0..44)
                .filter(|&y| {
                    pixel(&idle, x, y)[3] > 127 && (y == 0 || pixel(&idle, x, y - 1)[3] <= 127)
                })
                .count()
        };
        assert_eq!(strokes(16), 3);
        assert_eq!(strokes(31), 4);
        assert_eq!(strokes(0), 0);
        assert_eq!(strokes(47), 0);
        assert_eq!(pixel(&idle, 31, 12), [0, 0, 0, 255]);
        assert_eq!(pixel(&recording, 31, 12), RECORDING);
        for (idle, active) in idle
            .rgba()
            .as_chunks::<4>()
            .0
            .iter()
            .zip(recording.rgba().as_chunks::<4>().0.iter())
        {
            assert_eq!(&idle[..3], &[0, 0, 0]);
            assert_eq!(idle[3], active[3]);
        }
    }

    #[test]
    fn the_color_tray_keeps_the_logo_and_adds_a_recording_dot() {
        let idle = color(false);
        let recording = color(true);
        assert_eq!((idle.width(), idle.height()), (32, 32));
        let [red, green, blue, _] = pixel(&idle, 19, 10);
        assert!(red > green && green > blue);
        assert_eq!(pixel(&recording, 19, 10), pixel(&idle, 19, 10));
        assert_eq!(pixel(&recording, 26, 26), RECORDING);
        assert_ne!(pixel(&idle, 26, 26), RECORDING);
        assert_eq!(pixel(&recording, 0, 0)[3], 0);
    }
}
