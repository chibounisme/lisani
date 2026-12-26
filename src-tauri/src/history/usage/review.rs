use super::{History, INVALID, Metrics, STORAGE, params, with_history};
use tauri::AppHandle;

// Reserve the row before sending. An interrupted request may incur a charge even if
// no usage arrives. Subsequent tool rounds must never recreate a cleared session.
impl History {
    fn begin_review(
        &mut self,
        parent: Option<i64>,
        continuing: bool,
        metrics: Metrics,
    ) -> Result<Option<(i64, i64)>, &'static str> {
        self.usage_table()?;
        let tx = self.0.transaction().map_err(|_| STORAGE)?;
        let found: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM usage WHERE id=?1 AND session_id IS NULL
                    AND json_extract(metrics,'$.kind') IN ('live','review'))",
                [parent],
                |row| row.get(0),
            )
            .map_err(|_| STORAGE)?;
        if continuing && !found {
            return Ok(None);
        }
        let session = parent.filter(|_| found);
        tx.execute(
            "INSERT INTO usage(session_id,metrics) VALUES(?1,?2)",
            params![
                session,
                serde_json::to_string(&metrics).map_err(|_| INVALID)?
            ],
        )
        .map_err(|_| STORAGE)?;
        let row = tx.last_insert_rowid();
        tx.commit().map_err(|_| STORAGE)?;
        Ok(Some((row, session.unwrap_or(row))))
    }
}

pub(crate) async fn begin_review(
    app: AppHandle,
    parent: Option<i64>,
    continuing: bool,
    metrics: Metrics,
) -> Result<Option<(i64, i64)>, &'static str> {
    with_history(app, move |db| db.begin_review(parent, continuing, metrics)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::history::usage::{Kind, MODEL, Tokens};
    use crate::studio;

    fn review() -> Metrics {
        Metrics {
            model: "gpt-6.3-astra".into(),
            kind: Kind::Review,
            duration_ms: 0,
            cost_usd: None,
            tokens: None,
            metering: None,
            active_ms: None,
            video_ms: None,
            answers: None,
        }
    }

    #[test]
    fn review_requests_share_call_but_never_overwrite_live_usage() {
        let dir = tempfile::tempdir().unwrap();
        let mut db = History::open(dir.path()).unwrap();
        let live = Metrics {
            model: MODEL.into(),
            kind: Kind::Live,
            duration_ms: 240_000,
            cost_usd: Some(0.25),
            active_ms: Some(300_000),
            video_ms: Some(0),
            answers: Some(0),
            ..review()
        };
        let session = db.record_usage(None, live, || Ok(())).unwrap();
        let (row, parent) = db
            .begin_review(Some(session), false, review())
            .unwrap()
            .unwrap();
        assert_eq!(session, parent);
        assert_ne!(row, parent);
        let final_cost = Metrics {
            tokens: Some(Tokens {
                input: 3000,
                output: 500,
                ..Tokens::default()
            }),
            cost_usd: Some(0.044),
            ..review()
        };
        db.finish_usage(row, final_cost).unwrap();
        let (follow, _) = db
            .begin_review(Some(parent), true, review())
            .unwrap()
            .unwrap();
        let rows = db.list_usage().unwrap();
        assert_eq!(rows.len(), 3);
        assert!(rows.iter().all(|r| r.session_id == session));
        assert_eq!(rows[0].metrics.cost_usd, None);
        assert_eq!(rows[1].metrics.cost_usd, Some(0.044));
        assert_eq!(rows[2].metrics.active_ms, Some(300_000));
        assert_eq!(rows[2].metrics.cost_usd, Some(0.25));
        db.clear_usage(&studio::SharedStudio::default()).unwrap();
        db.finish_usage(follow, review()).unwrap();
        assert_eq!(db.begin_review(Some(parent), true, review()).unwrap(), None);
        assert!(db.list_usage().unwrap().is_empty());
        let (new, anchor) = db
            .begin_review(Some(parent), false, review())
            .unwrap()
            .unwrap();
        assert_eq!(new, anchor);
        assert_ne!(new, parent);
    }

    #[test]
    fn rejects_review_costs_without_tokens_and_overlapping_cache_counts() {
        let dir = tempfile::tempdir().unwrap();
        let mut db = History::open(dir.path()).unwrap();
        for row in [
            Metrics {
                duration_ms: 1,
                ..review()
            },
            Metrics {
                model: MODEL.into(),
                ..review()
            },
            Metrics {
                cost_usd: Some(0.12),
                ..review()
            },
            Metrics {
                tokens: Some(Tokens {
                    input: 120,
                    cached: 100,
                    cache_write: Some(21),
                    ..Tokens::default()
                }),
                ..review()
            },
        ] {
            db.begin_review(None, false, row).unwrap();
            assert!(db.list_usage().is_err());
            db.clear_usage(&studio::SharedStudio::default()).unwrap();
        }
    }
}
