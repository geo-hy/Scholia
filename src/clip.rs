//! Shapes that were copied in PowerPoint. The web page cannot see them, so they are read from the clipboard of the Mac.
use core_mail::papers::Item;

/// The number of the last copy, and the parts of the small file that Office leaves for its own programs.
#[derive(serde::Serialize)]
pub struct Copied {
    pub count: i64,
    pub files: Option<Vec<Item>>,
}

/// A copy of a whole deck would only slow the window down.
#[cfg(target_os = "macos")]
const MOST: usize = 60_000_000;

/// Must run on the main thread. Without `look` it only says which copy is the last one.
#[cfg(target_os = "macos")]
pub fn read(look: bool, board: Option<&str>) -> Copied {
    use base64::Engine;
    use objc2::{class, msg_send, rc::{autoreleasepool, Retained}, runtime::AnyObject};
    use objc2_foundation::{NSArray, NSData, NSString};
    autoreleasepool(|_| unsafe {
        let p: Option<Retained<AnyObject>> = match board {
            Some(n) => msg_send![class!(NSPasteboard), pasteboardWithName: &*NSString::from_str(n)],
            None => msg_send![class!(NSPasteboard), generalPasteboard],
        };
        let Some(p) = p else { return Copied { count: 0, files: None } };
        let count: isize = msg_send![&*p, changeCount];
        let mut files = None;
        if look {
            let types: Option<Retained<NSArray<NSString>>> = msg_send![&*p, types];
            if let Some(t) = types.and_then(|t| t.iter().find(|t| t.to_string().contains("GVML"))) {
                let data: Option<Retained<NSData>> = msg_send![&*p, dataForType: &*t];
                files = data.filter(|d| d.len() <= MOST).and_then(|d| core_mail::papers::unpack(&base64::engine::general_purpose::STANDARD.encode(d.to_vec())).ok());
            }
        }
        Copied { count: count as i64, files }
    })
}

#[cfg(not(target_os = "macos"))]
pub fn read(_look: bool, _board: Option<&str>) -> Copied {
    Copied { count: 0, files: None }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use objc2::{class, msg_send, rc::Retained, runtime::{AnyObject, Bool}};
    use objc2_foundation::{NSArray, NSData, NSString};

    // On a clipboard of its own, so that what the user copied stays.
    #[test]
    fn shapes_on_the_clipboard() {
        let name = "io.github.geo-hy.scholia.test";
        let zip = core_mail::papers::pack(&[core_mail::papers::Item { name: "clipboard/drawings/drawing1.xml".into(), data: "PGEvPg==".into() }]).unwrap();
        unsafe {
            let p: Retained<AnyObject> = msg_send![class!(NSPasteboard), pasteboardWithName: &*NSString::from_str(name)];
            let _: isize = msg_send![&*p, clearContents];
            assert!(super::read(true, Some(name)).files.is_none());
            let t = NSString::from_str("com.microsoft.Art--GVML-ClipFormat");
            let _: isize = msg_send![&*p, declareTypes: &*NSArray::from_slice(&[&*t]), owner: std::ptr::null::<AnyObject>()];
            let ok: Bool = msg_send![&*p, setData: &*NSData::with_bytes(&zip), forType: &*t];
            assert!(ok.as_bool());
            let got = super::read(true, Some(name));
            assert_eq!(got.files.unwrap()[0].name, "clipboard/drawings/drawing1.xml");
            assert!(super::read(false, Some(name)).files.is_none());
            let _: () = msg_send![&*p, releaseGlobally];
        }
    }
}
