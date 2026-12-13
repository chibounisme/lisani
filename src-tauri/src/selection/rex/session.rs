use objc2::{ClassType, msg_send, rc::Retained};
use objc2_foundation::{NSAppleEventDescriptor as Descriptor, NSAppleEventSendOptions as Send};

const fn code(bytes: &[u8; 4]) -> u32 {
    u32::from_be_bytes(*bytes)
}

fn property(name: &[u8; 4], parent: &Descriptor) -> Option<Retained<Descriptor>> {
    let record = Descriptor::recordDescriptor();
    let property = Descriptor::descriptorWithTypeCode(code(b"prop"));
    let form = Descriptor::descriptorWithEnumCode(code(b"prop"));
    let key = Descriptor::descriptorWithTypeCode(code(name));
    // NSAppleEventDescriptor takes a descriptor and an unsigned four-byte AEKeyword.
    for (keyword, item) in [
        (b"want", &*property),
        (b"form", &form),
        (b"seld", &key),
        (b"from", parent),
    ] {
        let _: () = unsafe { msg_send![&record, setDescriptor: item, forKeyword: code(keyword)] };
    }
    // A property specifier is an AERecord coerced to typeObjectSpecifier.
    unsafe { msg_send![&record, coerceToDescriptorType: code(b"obj ")] }
}

fn get(pid: i32, path: &Descriptor) -> Option<Retained<Descriptor>> {
    let target = Descriptor::descriptorWithProcessIdentifier(pid);
    // Address only the process captured on the shortcut. This cannot launch another app.
    let event: Retained<Descriptor> = unsafe {
        msg_send![Descriptor::class(), appleEventWithEventClass: code(b"core"),
            eventID: code(b"getd"), targetDescriptor: &*target, returnID: -1i16, transactionID: 0i32]
    };
    let key = code(b"----");
    // The get request and reply both use the direct-object keyword.
    let _: () = unsafe { msg_send![&event, setParamDescriptor: path, forKeyword: key] };
    let mode = Send::WaitForReply | Send::NeverInteract | Send::DontRecord;
    let reply = event.sendEventWithOptions_timeout_error(mode, 0.6).ok()?;
    unsafe { msg_send![&reply, paramDescriptorForKeyword: key] }
}

#[derive(Clone, PartialEq)]
pub(super) struct Session {
    host: String,
    pub(super) id: String,
}

impl Session {
    pub(super) fn parse(value: &str) -> Option<Self> {
        // RexScriptSession.uniqueID qualifies the server's session ID with the host UUID.
        let (host, id) = value.split_once('/')?;
        if !super::valid_id(host) || !super::valid_id(id.strip_prefix("session:")?) {
            return None;
        }
        Some(Self {
            host: host.to_owned(),
            id: id.to_owned(),
        })
    }
}

pub(super) fn local(pid: i32) -> Option<Session> {
    objc2::rc::autoreleasepool(|_| {
        // Rex.sdef declares current session (RxCS), remote (RxRm) and id (ID  ).
        let session = property(b"RxCS", &Descriptor::nullDescriptor())?;
        let remote = get(pid, &*property(b"RxRm", &session)?)?;
        // Require an explicit Boolean. A missing session must never select a default pane.
        let kind: u32 = unsafe { msg_send![&remote, descriptorType] };
        if ![code(b"bool"), code(b"fals")].contains(&kind) || remote.booleanValue() != 0 {
            return None;
        }
        let value = get(pid, &*property(b"ID  ", &session)?)?
            .stringValue()?
            .to_string();
        Session::parse(&value)
    })
}

#[cfg(test)]
#[test]
fn only_a_full_local_session_id_is_accepted() {
    let host = "ABCDEF01-2345-6789-ABCD-EF0123456789";
    let session = "session:12345678-1234-1234-1234-123456789abc";
    let parsed = Session::parse(&format!("{host}/{session}")).unwrap();
    assert_eq!(parsed.id, session);
    assert_eq!(parsed.host, host);
    for prefix in ["", "remote:", "other/", "session:", "-s ", " "] {
        assert!(Session::parse(&format!("{prefix}{session}")).is_none());
    }
    for invalid in [
        host,
        "session:",
        "session:active",
        "block:12345678-1234-1234-1234-123456789abc",
    ] {
        assert!(Session::parse(&format!("{host}/{invalid}")).is_none());
    }
    for extra in ["session:", "other/", "/", " "] {
        assert!(Session::parse(&format!("{host}/{extra}{session}")).is_none());
    }
}

#[cfg(test)]
#[test]
fn session_properties_are_typed_apple_event_objects() {
    let session = property(b"RxCS", &Descriptor::nullDescriptor()).unwrap();
    let id = property(b"ID  ", &session).unwrap();
    // Read the descriptor locally, without sending an event or contacting Rex.
    let kind: u32 = unsafe { msg_send![&id, descriptorType] };
    assert_eq!(kind, code(b"obj "));
}
