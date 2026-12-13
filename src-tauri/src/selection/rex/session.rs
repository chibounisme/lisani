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

pub(super) fn local(pid: i32) -> Option<String> {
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
        let id = value.rsplit("session:").next()?;
        super::valid_id(id).then(|| format!("session:{id}"))
    })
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
