//! The small icon in the menu bar (Mac) or near the clock (Windows), and the notices about new mail.
use crate::{lock, App};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::{image::Image, tray::TrayIconBuilder, AppHandle, Emitter, Manager};

/// An unread message, as far as the icon and the notices need it.
#[derive(Clone, PartialEq, Debug)]
pub struct Head {
    pub acct: String,
    pub uid: u32,
    pub name: String,
    pub subject: String,
    pub excerpt: String,
    pub date: i64,
}

impl Head {
    fn id(&self) -> String {
        format!("{} {}", self.uid, self.acct)
    }
}

const LISTED: usize = 6;

/// Brings the window to the front, also when it was closed or minimized.
pub fn front(h: &AppHandle) {
    if let Some(w) = h.get_webview_window("main") {
        w.show().ok();
        w.unminimize().ok();
        w.set_focus().ok();
    }
}

/// Keeps what the person pressed until the window asks for it. At the start of the app the window is not ready yet.
fn press(h: &AppHandle, what: Value) {
    *lock(&h.state::<App>().pressed) = Some(what);
    front(h);
    h.emit("pressed", ()).ok();
}

/// The words of the menus and the notices are Chinese.
pub static ZH: AtomicBool = AtomicBool::new(false);

pub fn say(en: &'static str, zh: &'static str) -> &'static str {
    if ZH.load(Ordering::SeqCst) { zh } else { en }
}

/// "3 user@place" as the name of a message.
fn wanted(id: &str) -> Option<Value> {
    let (uid, acct) = id.split_once(' ')?;
    Some(json!({ "acct": acct, "uid": uid.parse::<u32>().ok()? }))
}

fn short(s: &str, most: usize) -> String {
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.chars().count() <= most { s } else { s.chars().take(most - 1).collect::<String>().trim_end().to_string() + "…" }
}

fn label(m: &Head) -> String {
    // A single & would underline the next letter.
    format!("{}:  {}", short(&m.name, 26), short(if m.subject.trim().is_empty() { say("(no subject)", "（无主题）") } else { &m.subject }, 44)).replace('&', "&&")
}

fn count(n: usize) -> String {
    match n {
        0 => say("Nothing to read", "没有待读邮件").into(),
        n if ZH.load(Ordering::SeqCst) => format!("{n} 封待读邮件"),
        1 => "1 message to read".into(),
        n => format!("{n} messages to read"),
    }
}

#[cfg(target_os = "macos")]
fn picture(_: usize) -> tauri::Result<Image<'static>> {
    Image::from_bytes(include_bytes!("../icons/tray/mac.png"))
}

/// Windows shows no text beside the icon, so the number is part of the picture.
#[cfg(not(target_os = "macos"))]
fn picture(n: usize) -> tauri::Result<Image<'static>> {
    const ALL: [&[u8]; 11] = [
        include_bytes!("../icons/tray/0.png"), include_bytes!("../icons/tray/1.png"), include_bytes!("../icons/tray/2.png"), include_bytes!("../icons/tray/3.png"),
        include_bytes!("../icons/tray/4.png"), include_bytes!("../icons/tray/5.png"), include_bytes!("../icons/tray/6.png"), include_bytes!("../icons/tray/7.png"),
        include_bytes!("../icons/tray/8.png"), include_bytes!("../icons/tray/9.png"), include_bytes!("../icons/tray/more.png"),
    ];
    Image::from_bytes(ALL[n.min(10)])
}

fn menu(h: &AppHandle, heads: &[Head]) -> tauri::Result<Menu<tauri::Wry>> {
    let m = Menu::new(h)?;
    m.append(&MenuItem::new(h, count(heads.len()), false, None::<&str>)?)?;
    for x in heads.iter().take(LISTED) {
        m.append(&MenuItem::with_id(h, format!("mail {}", x.id()), label(x), true, None::<&str>)?)?;
    }
    m.append(&PredefinedMenuItem::separator(h)?)?;
    m.append(&MenuItem::with_id(h, "tray-open", say("Open Scholia", "打开 Scholia"), true, None::<&str>)?)?;
    m.append(&MenuItem::with_id(h, "tray-new", say("New message", "写邮件"), true, None::<&str>)?)?;
    m.append(&PredefinedMenuItem::separator(h)?)?;
    m.append(&MenuItem::with_id(h, "tray-quit", say("Quit Scholia", "退出 Scholia"), true, None::<&str>)?)?;
    Ok(m)
}

/// On a Mac the system colours the icon, so that it fits a light and a dark menu bar.
fn framed(b: TrayIconBuilder<tauri::Wry>, p: Image<'static>) -> TrayIconBuilder<tauri::Wry> {
    if cfg!(target_os = "macos") { b.icon_templated(p) } else { b.icon(p) }
}

fn paint(h: &AppHandle, heads: &[Head]) -> tauri::Result<()> {
    if !h.state::<App>().tray.load(Ordering::SeqCst) {
        h.remove_tray_by_id("scholia");
        return Ok(());
    }
    let n = heads.len();
    let tray = match h.tray_by_id("scholia") {
        Some(t) => {
            t.set_menu(Some(menu(h, heads)?))?;
            #[cfg(not(target_os = "macos"))]
            t.set_icon(Some(picture(n)?))?;
            t
        }
        None => framed(TrayIconBuilder::with_id("scholia"), picture(n)?)
            .menu(&menu(h, heads)?)
            // On Windows a press opens the app, and the right button the menu.
            .show_menu_on_left_click(cfg!(target_os = "macos"))
            .on_tray_icon_event(|_t, _e| {
                #[cfg(not(target_os = "macos"))]
                if let tauri::tray::TrayIconEvent::Click { button: tauri::tray::MouseButton::Left, button_state: tauri::tray::MouseButtonState::Up, .. } = _e {
                    front(_t.app_handle());
                }
            })
            .build(h)?,
    };
    #[cfg(target_os = "macos")]
    tray.set_title(Some(if n > 0 { n.to_string() } else { String::new() }))?;
    tray.set_tooltip(Some(format!("Scholia: {}", count(n).to_lowercase())))
}

/// Shows the number of unread messages. Does nothing when nothing changed.
pub fn show(h: &AppHandle, mut heads: Vec<Head>, always: bool) {
    heads.sort_by_key(|x| std::cmp::Reverse(x.date));
    let app = h.state::<App>();
    {
        let mut old = lock(&app.heads);
        if !always && old.as_ref() == Some(&heads) {
            return;
        }
        *old = Some(heads.clone());
    }
    if let Err(e) = paint(h, &heads) {
        eprintln!("icon: {e}");
    }
    // A notice goes away once its message was read, here or on another device.
    let gone: Vec<String> = { let mut told = lock(&app.told); let (keep, gone) = told.drain(..).partition(|id| heads.iter().any(|x| x.id() == *id)); *told = keep; gone };
    if !gone.is_empty() {
        system::clear(&gone);
    }
}

/// Paints the icon again after its setting was changed.
pub fn again(h: &AppHandle) {
    let heads = lock(&h.state::<App>().heads).clone().unwrap_or_default();
    show(h, heads, true);
}

/// Tells about new mail, unless the person is looking at the app. More than three messages share one notice.
pub fn tell(h: &AppHandle, new: Vec<Head>) {
    let app = h.state::<App>();
    let looking = h.get_webview_window("main").is_some_and(|w| w.is_focused().unwrap_or(false));
    if new.is_empty() || looking || !app.notify.load(Ordering::SeqCst) {
        return;
    }
    if new.len() > 3 {
        let mut names: Vec<String> = vec![];
        for x in &new {
            let n = short(&x.name, 30);
            if !names.contains(&n) { names.push(n); }
        }
        let more = names.len().saturating_sub(3);
        names.truncate(3);
        if ZH.load(Ordering::SeqCst) {
            return system::notice(h, "", &format!("{} 封新邮件", new.len()), &(names.join("、") + &if more > 0 { format!("等 {} 人", more + 3) } else { String::new() }), "");
        }
        return system::notice(h, "", &format!("{} new messages", new.len()), &(names.join(", ") + &if more > 0 { format!(" and {more} more") } else { String::new() }), "");
    }
    for x in &new {
        lock(&app.told).push(x.id());
        system::notice(h, &x.id(), &short(&x.name, 60), &short(&x.subject, 120), &short(&x.excerpt, 160));
    }
}

/// A new version of the app, once for each. Who is looking at the app sees it there.
pub fn newer(h: &AppHandle, version: &str) {
    let looking = h.get_webview_window("main").is_some_and(|w| w.is_focused().unwrap_or(false));
    if !looking && h.state::<App>().notify.load(Ordering::SeqCst) {
        let zh = ZH.load(Ordering::SeqCst);
        system::notice(h, "newer", &if zh { format!("Scholia {version} 可以更新了") } else { format!("Scholia {version} is ready") }, say("Press here to see what is new and to update.", "点这里查看更新内容并更新。"), "");
    }
}

/// Once, at the start of the app.
pub fn start(h: &AppHandle) {
    system::start(h);
    // Heard here once, as the icon itself can come and go.
    h.on_menu_event(|h, e| match e.id().as_ref() {
        "tray-open" => front(h),
        "tray-new" => press(h, json!({ "new": true })),
        "tray-quit" => crate::ending::start(h),
        id => {
            if let Some(x) = id.strip_prefix("mail ").and_then(wanted) {
                press(h, x);
            }
        }
    });
}

/// Asks the system whether notices may be shown. It puts the question to the person only the first time.
pub fn ask(h: &AppHandle) {
    if h.state::<App>().notify.load(Ordering::SeqCst) {
        system::ask();
    }
}

/// On Windows the app goes on near the clock when its window is closed. The first time it says so.
#[cfg(windows)]
pub fn stays(h: &AppHandle) {
    system::notice(h, "", say("Scholia is still running", "Scholia 仍在运行"), say("It goes on checking your mail. To end it, press its icon near the clock with the right button and choose Quit.", "它会继续查收邮件。要退出，请右键点击时钟旁的图标，然后选择“退出 Scholia”。"), "");
}

#[cfg(target_os = "macos")]
mod system {
    use super::*;
    use block2::{DynBlock, RcBlock};
    use objc2::{define_class, msg_send, rc::Retained, runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject}, AllocAnyThread};
    use objc2_foundation::{NSArray, NSBundle, NSError, NSString};
    use objc2_user_notifications::*;
    use std::sync::OnceLock;

    static APP: OnceLock<AppHandle> = OnceLock::new();

    define_class!(
        #[unsafe(super(NSObject))]
        struct Ear;

        unsafe impl NSObjectProtocol for Ear {}

        unsafe impl UNUserNotificationCenterDelegate for Ear {
            // Also shown while another window of the app is in front.
            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn will(&self, _c: &UNUserNotificationCenter, _n: &UNNotification, done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
                done.call((UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List,));
            }

            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn did(&self, _c: &UNUserNotificationCenter, r: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
                let id = r.notification().request().identifier().to_string();
                if let Some(h) = APP.get() {
                    match wanted(&id) {
                        Some(x) => press(h, x),
                        None => front(h),
                    }
                }
                done.call(());
            }
        }
    );

    impl Ear {
        fn new() -> Retained<Self> {
            unsafe { msg_send![Self::alloc(), init] }
        }
    }

    /// Outside of an app bundle the system has no notices, and asking for them would end the app.
    fn center() -> Option<Retained<UNUserNotificationCenter>> {
        NSBundle::mainBundle().bundleIdentifier().map(|_| UNUserNotificationCenter::currentNotificationCenter())
    }

    pub fn start(h: &AppHandle) {
        APP.set(h.clone()).ok();
        if let Some(c) = center() {
            // The center does not hold on to it, so it is kept for as long as the app runs.
            let ear: &'static Ear = Box::leak(Box::new(Ear::new()));
            c.setDelegate(Some(ProtocolObject::from_ref(ear)));
        }
    }

    pub fn ask() {
        if let Some(c) = center() {
            c.requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert | UNAuthorizationOptions::Badge, &RcBlock::new(|ok: Bool, e: *mut NSError| {
                if !ok.as_bool() {
                    eprintln!("notices are not allowed: {}", unsafe { e.as_ref() }.map(|e| e.localizedDescription().to_string()).unwrap_or_default());
                }
            }));
        }
    }

    pub fn notice(_h: &AppHandle, id: &str, title: &str, line: &str, text: &str) {
        let Some(c) = center() else { return };
        let n = UNMutableNotificationContent::new();
        n.setTitle(&NSString::from_str(title));
        if text.is_empty() {
            n.setBody(&NSString::from_str(line));
        } else {
            n.setSubtitle(&NSString::from_str(line));
            n.setBody(&NSString::from_str(text));
        }
        let id = if id.is_empty() { "several" } else { id };
        let r = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(id), &n, None);
        c.addNotificationRequest_withCompletionHandler(&r, Some(&RcBlock::new(|e: *mut NSError| {
            if let Some(e) = unsafe { e.as_ref() } {
                eprintln!("notice: {}", e.localizedDescription());
            }
        })));
    }

    pub fn clear(ids: &[String]) {
        if let Some(c) = center() {
            let ids: Vec<_> = ids.iter().map(|i| NSString::from_str(i)).collect();
            c.removeDeliveredNotificationsWithIdentifiers(&NSArray::from_retained_slice(&ids));
        }
    }
}

#[cfg(windows)]
mod system {
    use super::*;
    use tauri_winrt_notification::Toast;

    pub fn start(_: &AppHandle) {}
    pub fn ask() {}
    pub fn clear(_: &[String]) {}

    pub fn notice(h: &AppHandle, id: &str, title: &str, line: &str, text: &str) {
        let (app, id) = (h.clone(), id.to_string());
        // The installer registers the app under its identifier.
        let shown = Toast::new(&h.config().identifier).title(title).text1(line).text2(text).sound(None).on_activated(move |_| {
            match wanted(&id) {
                Some(x) => press(&app, x),
                None => front(&app),
            }
            Ok(())
        }).show();
        if let Err(e) = shown {
            eprintln!("notice: {e}");
        }
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod system {
    use super::*;
    pub fn start(_: &AppHandle) {}
    pub fn ask() {}
    pub fn clear(_: &[String]) {}
    pub fn notice(_: &AppHandle, _: &str, _: &str, _: &str, _: &str) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_messages_and_shortens_them() {
        let m = Head { acct: "a b@x.org".into(), uid: 7, name: "Ann & Bo".into(), subject: "  Ice \n records ".into(), excerpt: String::new(), date: 1 };
        assert_eq!(wanted(&m.id()), Some(json!({ "acct": "a b@x.org", "uid": 7 })));
        assert_eq!(wanted("several"), None);
        assert_eq!(label(&m), "Ann && Bo:  Ice records");
        assert_eq!(short("湖冰湖冰湖冰", 4), "湖冰湖…");
        assert_eq!((count(0), count(1), count(12)), ("Nothing to read".into(), "1 message to read".into(), "12 messages to read".into()));
    }

    #[test]
    fn has_a_picture_for_every_number() {
        for n in [0, 1, 9, 10, 400] {
            assert!(picture(n).unwrap().width() >= 32);
        }
    }
}
