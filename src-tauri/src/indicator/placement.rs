#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Anchor {
    pub window: Option<Rect>,
    pub input: Option<Rect>,
    #[cfg(target_os = "macos")]
    pub(crate) tracked: Option<super::macos::Tracked>,
}

impl Rect {
    pub fn new(x: f64, y: f64, width: f64, height: f64) -> Option<Self> {
        ([x, y, width, height].into_iter().all(f64::is_finite) && width > 0.0 && height > 0.0)
            .then_some(Self {
                x,
                y,
                width,
                height,
            })
    }
    fn overlap(self, other: Self) -> Option<Self> {
        let x = self.x.max(other.x);
        let y = self.y.max(other.y);
        Self::new(
            x,
            y,
            (self.x + self.width).min(other.x + other.width) - x,
            (self.y + self.height).min(other.y + other.height) - y,
        )
    }

    fn area(self) -> f64 {
        self.width * self.height
    }
}

pub(super) fn position(
    anchor: Anchor,
    areas: &[Rect],
    width: f64,
    height: f64,
    margin: f64,
) -> Option<(f64, f64)> {
    let (screen, visible) = anchor
        .window
        .and_then(|window| {
            let overlap = |r: Rect| {
                anchor
                    .input
                    .and_then(|field| r.overlap(field))
                    .map_or(0., Rect::area)
            };
            areas
                .iter()
                .rev()
                .filter_map(|&screen| Some((screen, screen.overlap(window)?)))
                .max_by(|(_, a), (_, b)| {
                    overlap(*a)
                        .total_cmp(&overlap(*b))
                        .then_with(|| a.area().total_cmp(&b.area()))
                })
        })
        .or_else(|| areas.first().map(|&r| (r, r)))?;
    let x = visible.x + (visible.width - width) / 2.0;
    let y = visible.y + (visible.height - height - margin).max(0.);
    Some((
        x.clamp(screen.x, screen.x + (screen.width - width).max(0.)),
        y.clamp(screen.y, screen.y + (screen.height - height).max(0.)),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::indicator::window::{HEIGHT, WIDTH};
    #[test]
    fn the_bar_sits_at_the_bottom_of_rex_even_when_its_display_is_secondary() {
        let screens = [
            Rect::new(0., 25., 1512., 927.).unwrap(),
            Rect::new(1512., 25., 1920., 1020.).unwrap(),
        ];
        let anchor = Anchor {
            window: Rect::new(1800., 100., 1000., 800.),
            ..Default::default()
        };
        assert_eq!(
            position(anchor, &screens, WIDTH, HEIGHT, 16.),
            Some((2220., 848.))
        );
    }
    #[test]
    fn an_input_on_the_left_display_wins_over_a_larger_window_intersection() {
        let screens = [
            Rect::new(0., 25., 1512., 927.).unwrap(),
            Rect::new(-1920., -40., 1920., 1010.).unwrap(),
        ];
        let anchor = Anchor {
            window: Rect::new(-600., -95., 1450., 1500.),
            input: Rect::new(-500., 300., 460., 60.),
            #[cfg(target_os = "macos")]
            tracked: None,
        };
        assert_eq!(
            position(anchor, &screens, WIDTH, HEIGHT, 16.),
            Some((-380., 918.))
        );
    }
    #[test]
    fn tiny_windows_and_a_removed_display_stay_inside_the_available_work_area() {
        let area = Rect::new(-1920., -40., 1920., 1010.).unwrap();
        let small = Anchor {
            window: Rect::new(-1920., -40., 110., 48.),
            ..Default::default()
        };
        assert_eq!(
            position(small, &[area], WIDTH, HEIGHT, 16.),
            Some((-1920., -40.))
        );
        let gone = Anchor {
            window: Rect::new(1800., 90., 900., 700.),
            ..Default::default()
        };
        assert_eq!(
            position(gone, &[area], WIDTH, HEIGHT, 16.),
            Some((-1040., 918.))
        );
        assert_eq!(position(gone, &[], WIDTH, HEIGHT, 16.), None);
        assert!(Rect::new(0., 10., f64::NAN, 400.).is_none());
    }

    #[test]
    fn missing_and_evenly_split_windows_prefer_the_pointer_display() {
        let areas = [
            Rect::new(1440., 20., 1920., 1060.).unwrap(),
            Rect::new(0., 20., 1440., 880.).unwrap(),
        ];
        assert_eq!(
            position(Anchor::default(), &areas, WIDTH, HEIGHT, 16.),
            Some((2320., 1028.))
        );
        let split = Anchor {
            window: Rect::new(1200., 240., 480., 500.),
            ..Default::default()
        };
        assert_eq!(
            position(split, &areas, WIDTH, HEIGHT, 16.),
            Some((1480., 688.))
        );
    }

    #[test]
    fn a_short_window_drops_the_margin_before_placing_controls_outside_it() {
        let screen = Rect::new(0., 20., 1440., 880.).unwrap();
        let short = Anchor {
            window: Rect::new(80., 240., 360., 40.),
            ..Default::default()
        };
        assert_eq!(
            position(short, &[screen], WIDTH, HEIGHT, 16.),
            Some((180., 240.))
        );
    }
}
