use super::{FrameOptions, UNAVAILABLE};
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{
    GenericImageView, ImageFormat, ImageReader, Limits, codecs::jpeg::JpegEncoder,
    imageops::FilterType,
};
use std::io::Cursor;

fn decode(data: String) -> Result<image::DynamicImage, &'static str> {
    let bytes = STANDARD.decode(data).map_err(|_| UNAVAILABLE)?;
    if bytes.len() > 256 * 1024 {
        return Err(UNAVAILABLE);
    }
    let mut reader = ImageReader::with_format(Cursor::new(bytes), ImageFormat::Jpeg);
    let mut limits = Limits::default();
    limits.max_image_width = Some(2048);
    limits.max_image_height = Some(2048);
    limits.max_alloc = Some(24 * 1024 * 1024);
    reader.limits(limits);
    reader.decode().map_err(|_| UNAVAILABLE)
}

pub(super) fn dimensions(data: String) -> Result<(u32, u32), &'static str> {
    Ok(decode(data)?.dimensions())
}

const SIDE: u32 = 32;
const CONTRAST: i32 = 16;

pub(super) struct Rendered {
    pub url: String,
    source: (u32, u32),
    luma: Option<Vec<u8>>,
}

impl Rendered {
    // Reject flat or frozen images and uniform lighting shifts. This cannot identify anatomy.
    pub(super) fn changed(&self, other: &Self) -> bool {
        let (Some(a), Some(b)) = (&self.luma, &other.luma) else {
            return false;
        };
        if self.source != other.source || self.url == other.url {
            return false;
        }
        let deltas = a.iter().zip(b).map(|(&x, &y)| i32::from(x) - i32::from(y));
        let exposure = deltas.clone().sum::<i32>() / (SIDE * SIDE) as i32;
        deltas
            .filter(|d| (d - exposure).abs() >= CONTRAST)
            .nth(2)
            .is_some()
    }
}

fn thumbnail(image: &image::DynamicImage) -> Option<Vec<u8>> {
    if image.width().min(image.height()) < SIDE {
        return None;
    }
    let pixels = image.thumbnail_exact(SIDE, SIDE).into_luma8().into_raw();
    let range = pixels.iter().max()? - pixels.iter().min()?;
    (i32::from(range) >= CONTRAST).then_some(pixels)
}

pub(super) fn render(data: String, options: FrameOptions) -> Result<Rendered, &'static str> {
    let mut image = decode(data)?;
    let source = image.dimensions();
    if let Some(crop) = options.crop {
        if crop.width == 0
            || crop.height == 0
            || crop
                .x
                .checked_add(crop.width)
                .is_none_or(|x| x > image.width())
            || crop
                .y
                .checked_add(crop.height)
                .is_none_or(|y| y > image.height())
        {
            return Err(UNAVAILABLE);
        }
        image = image.crop_imm(crop.x, crop.y, crop.width, crop.height);
    }
    let usable = image.width().min(image.height()) >= SIDE;
    if let Some(size) = options.size {
        if !(1..=2048).contains(&size.width)
            || !(1..=2048).contains(&size.height)
            || size.width * size.height > 1024 * 1024
        {
            return Err(UNAVAILABLE);
        }
        if (size.width, size.height) != image.dimensions() {
            image = image.resize_exact(size.width, size.height, FilterType::Triangle);
        }
    }
    let mut bytes = Vec::new();
    JpegEncoder::new_with_quality(&mut bytes, 85)
        .encode_image(&image.to_rgb8())
        .map_err(|_| UNAVAILABLE)?;
    if bytes.len() > 512 * 1024 {
        return Err(UNAVAILABLE);
    }
    let mut url = String::from("data:image/jpeg;base64,");
    STANDARD.encode_string(bytes, &mut url);
    let luma = if usable { thumbnail(&image) } else { None };
    Ok(Rendered { url, source, luma })
}
