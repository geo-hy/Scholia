//! Before the app ends, its window saves what was written last. Whatever ends it goes through here: the menu, the icon near the clock, the Dock, and the system when it shuts down.
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Counts the attempts, so that the clock of an old one does not end a new one.
static TURN: AtomicU64 = AtomicU64::new(0);
/// The window was asked and has not answered yet.
static ASKED: AtomicBool = AtomicBool::new(false);

/// Asks the window to save. One that does not answer cannot keep the app open.
pub fn start(h: &AppHandle) {
    if ASKED.swap(true, SeqCst) {
        return;
    }
    wait(h, 3);
    h.emit("ending", ()).ok();
}

fn wait(h: &AppHandle, secs: u64) {
    let (turn, h) = (TURN.fetch_add(1, SeqCst) + 1, h.clone());
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(secs));
        if TURN.load(SeqCst) == turn && ASKED.load(SeqCst) {
            over(&h, true);
        }
    });
}

/// The window answers: nothing yet while it is at work, then whether all is saved.
#[tauri::command]
pub fn end(h: AppHandle, ok: Option<bool>) {
    match ok {
        None => wait(&h, 30),
        Some(ok) => over(&h, ok),
    }
}

fn over(h: &AppHandle, ok: bool) {
    TURN.fetch_add(1, SeqCst);
    ASKED.store(false, SeqCst);
    #[cfg(target_os = "macos")]
    if mac::answer(ok) {
        if !ok { crate::alerts::front(h); }
        return;
    }
    if ok { h.exit(0) } else { crate::alerts::front(h) }
}

#[cfg(target_os = "macos")]
pub use mac::hear;

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use objc2::{class, ffi, msg_send, runtime::{AnyClass, AnyObject, Bool, Imp, Sel}, sel};
    use std::{ffi::c_void, sync::OnceLock};

    static APP: OnceLock<AppHandle> = OnceLock::new();
    /// The system waits for an answer.
    static HELD: AtomicBool = AtomicBool::new(false);

    extern "C" {
        static _dispatch_main_q: c_void;
        fn dispatch_async_f(queue: *const c_void, context: *mut c_void, work: extern "C" fn(*mut c_void));
    }

    /// 2 is "later": the system waits until it is answered. 1 is "now".
    extern "C-unwind" fn may_end(_: *mut AnyObject, _: Sel, _: *mut AnyObject) -> usize {
        let Some(h) = APP.get() else { return 1 };
        HELD.store(true, SeqCst);
        start(h);
        2
    }

    extern "C" fn reply(ok: *mut c_void) {
        unsafe {
            let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
            let _: () = msg_send![app, replyToApplicationShouldTerminate: Bool::new(!ok.is_null())];
        }
    }

    pub fn answer(ok: bool) -> bool {
        let held = HELD.swap(false, SeqCst);
        if held {
            unsafe { dispatch_async_f(&raw const _dispatch_main_q, ok as usize as *mut c_void, reply) };
        }
        held
    }

    /// The window library does not pass on the question of the system whether the app may end, so it is answered here.
    pub fn hear(h: &AppHandle) {
        APP.set(h.clone()).ok();
        unsafe {
            let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
            let to: *mut AnyObject = msg_send![app, delegate];
            if to.is_null() { return; }
            let kind: &AnyClass = (*to).class();
            let f: Imp = std::mem::transmute(may_end as extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject) -> usize);
            ffi::class_addMethod(kind as *const AnyClass as *mut AnyClass, sel!(applicationShouldTerminate:), f, c"Q@:@".as_ptr());
        }
    }
}
