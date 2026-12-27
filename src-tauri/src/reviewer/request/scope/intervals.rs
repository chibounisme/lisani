use crate::reviewer::STALE;
use serde::Deserialize;
use serde_json::Value;

pub(super) type Span = [u64; 2];

pub(in crate::reviewer) fn merge(mut ranges: Vec<Span>) -> Vec<Span> {
    ranges.sort_unstable();
    let mut result: Vec<Span> = Vec::new();
    for [a, b] in ranges {
        if let Some(last) = result.last_mut()
            && last[1] >= a
        {
            last[1] = last[1].max(b);
        } else {
            result.push([a, b]);
        }
    }
    result
}

pub(super) fn ranges(value: &Value, duration: u64) -> Result<Vec<Span>, &'static str> {
    if value.is_null() {
        return Ok(Vec::new());
    }
    let spans = Vec::<Span>::deserialize(value).map_err(|_| STALE)?;
    if spans.iter().any(|[a, b]| a >= b || *b > duration) {
        return Err(STALE);
    }
    Ok(merge(spans))
}

// Inputs are disjoint and ordered. Do not bridge single-millisecond holes in the recording.
pub(in crate::reviewer) fn subtract(spans: &[Span], excluded: &[Span]) -> Vec<Span> {
    let mut result = Vec::new();
    let mut index = 0;
    for &[mut cursor, end] in spans {
        while index < excluded.len() && excluded[index][1] <= cursor {
            index += 1;
        }
        for &[a, b] in &excluded[index..] {
            if a >= end {
                break;
            }
            if cursor < a {
                result.push([cursor, a]);
            }
            cursor = cursor.max(b);
            if cursor >= end {
                break;
            }
        }
        if cursor < end {
            result.push([cursor, end]);
        }
    }
    result
}

pub(super) fn intersects(spans: &[Span], start: u64, end: u64) -> bool {
    let i = spans.partition_point(|[_, b]| *b <= start);
    spans.get(i).is_some_and(|[a, _]| *a < end)
}
