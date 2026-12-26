use crate::reviewer::{AUTH, FAILED, LIMIT, QUOTA, REJECTED, UNSUPPORTED, UNUSABLE};
use reqwest::StatusCode;
use serde_json::Value;

// Only return application errors. A provider's error text can echo private input or credentials.
fn code(name: &str) -> Option<&'static str> {
    Some(match name {
        "invalid_api_key" | "incorrect_api_key" | "revoked_api_key" => REJECTED,
        "authentication_error"
        | "invalid_authentication"
        | "account_deactivated"
        | "organization_deactivated" => AUTH,
        "insufficient_quota"
        | "billing_hard_limit_reached"
        | "quota_exceeded"
        | "billing_not_active"
        | "usage_limit_reached" => QUOTA,
        "model_not_found"
        | "model_not_supported"
        | "model_access_denied"
        | "permission_denied"
        | "unsupported_model"
        | "unsupported_parameter"
        | "unsupported_value"
        | "unsupported_media_type"
        | "invalid_image"
        | "invalid_audio"
        | "invalid_image_format"
        | "invalid_audio_format"
        | "invalid_video" => UNSUPPORTED,
        "rate_limit_exceeded"
        | "context_length_exceeded"
        | "max_output_tokens"
        | "token_limit_exceeded"
        | "string_above_max_length"
        | "input_too_long"
        | "audio_too_long"
        | "audio_too_large"
        | "invalid_image_size"
        | "image_too_large"
        | "request_too_large"
        | "payload_too_large" => LIMIT,
        _ => return None,
    })
}

pub(super) fn classify(status: StatusCode, body: &Value) -> &'static str {
    let error = &body["error"];
    if status == StatusCode::UNAUTHORIZED {
        return REJECTED;
    }
    for key in [
        &error["code"],
        &error["type"],
        &body["incomplete_details"]["reason"],
    ] {
        if let Some(issue) = key.as_str().and_then(code) {
            return issue;
        }
    }
    match status {
        StatusCode::PAYMENT_REQUIRED => QUOTA,
        StatusCode::TOO_MANY_REQUESTS
        | StatusCode::PAYLOAD_TOO_LARGE
        | StatusCode::URI_TOO_LONG => LIMIT,
        StatusCode::BAD_REQUEST
        | StatusCode::FORBIDDEN
        | StatusCode::NOT_FOUND
        | StatusCode::UNSUPPORTED_MEDIA_TYPE
        | StatusCode::UNPROCESSABLE_ENTITY => UNSUPPORTED,
        StatusCode::OK => UNUSABLE,
        _ => FAILED,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn distinguishes_billing_limits_and_credentials_without_forwarding_provider_messages() {
        use StatusCode as S;
        for (status, name, expected) in [
            (S::UNAUTHORIZED, "invalid_request_error", REJECTED),
            (S::FORBIDDEN, "permission_denied", UNSUPPORTED),
            (S::PAYMENT_REQUIRED, "", QUOTA),
            (S::TOO_MANY_REQUESTS, "insufficient_quota", QUOTA),
            (S::TOO_MANY_REQUESTS, "rate_limit_exceeded", LIMIT),
            (S::PAYLOAD_TOO_LARGE, "", LIMIT),
            (S::BAD_REQUEST, "context_length_exceeded", LIMIT),
            (S::BAD_REQUEST, "audio_too_large", LIMIT),
            (S::BAD_REQUEST, "invalid_audio_format", UNSUPPORTED),
            (S::NOT_FOUND, "model_not_found", UNSUPPORTED),
            (S::UNSUPPORTED_MEDIA_TYPE, "", UNSUPPORTED),
            (S::OK, "billing_hard_limit_reached", QUOTA),
            (S::OK, "model_not_found", UNSUPPORTED),
            (S::OK, "account_deactivated", AUTH),
            (S::OK, "no_result", UNUSABLE),
            (S::SERVICE_UNAVAILABLE, "server_error", FAILED),
        ] {
            for key in ["code", "type"] {
                let body = json!({"error":{key:name,"message":"private user text"}});
                assert_eq!(classify(status, &body), expected, "{status} {name}");
            }
        }
        let incomplete = json!({"incomplete_details":{"reason":"max_output_tokens"}});
        assert_eq!(classify(S::OK, &incomplete), LIMIT);
        assert_eq!(classify(S::TOO_MANY_REQUESTS, &Value::Null), LIMIT);
    }
}
