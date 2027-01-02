#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod alerts;
mod clip;
mod ending;
mod vault;
use core_mail::{assist::{Assist, Hint, Letter}, compose, compose::Draft, events::Event, filter::{Kind, Msg, Place, Rule}, mailbox, message, papers, polish, servers, store::{self, Left, Server, State}};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

struct Account {
    user: String,
    file: PathBuf,
    state: Mutex<State>,
    /// One connection, reused. Locked for the length of a request.
    link: Mutex<Option<mailbox::Session>>,
    /// A second connection for opening messages, so that they do not wait for a search or a refresh.
    quick: Mutex<Option<mailbox::Quick>>,
    /// For large files, so that they do not hold up the next message.
    heavy: Mutex<Option<mailbox::Quick>>,
    /// The server's names for the folders, once known.
    folders: Mutex<std::collections::HashMap<&'static str, String>>,
    /// The last messages that were opened and are not kept on disk.
    recent: Mutex<Vec<(String, Arc<Vec<u8>>)>>,
    /// Read from the keychain once, so that the system asks at most once.
    secret: Mutex<Option<String>>,
    /// Goes up when the account is removed, so that its listener stops.
    run: AtomicU64,
    /// None while connecting.
    live: Mutex<Option<bool>>,
    /// The server closes connections that are silent for a minute.
    hasty: AtomicBool,
    /// Why there is no connection.
    why: Mutex<String>,
    /// Messages that are too large to be read ahead. Asking for them again would mean another sign-in each time.
    large: Mutex<std::collections::HashSet<PathBuf>>,
    /// Set when the person asks to try again now.
    nudge: (Mutex<bool>, Condvar),
}

struct App {
    dir: PathBuf,
    accounts: Mutex<Vec<Arc<Account>>>,
    drafts: Mutex<Vec<Draft>>,
    /// Goes up when a sign-in is given up.
    attempt: AtomicU64,
    /// Whether the icon in the menu bar and the notices are on.
    tray: AtomicBool,
    notify: AtomicBool,
    /// The unread messages that the icon shows now.
    heads: Mutex<Option<Vec<alerts::Head>>>,
    /// Messages with a notice that is still there.
    told: Mutex<Vec<String>>,
    /// What was pressed in the icon's menu or on a notice, until the window takes it.
    pressed: Mutex<Option<Value>>,
}

/// The imap crate panics on some answers it does not expect. The connection is then of no use, but the app goes on.
fn guard<T>(f: impl FnOnce() -> Res<T>) -> Res<T> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)).unwrap_or_else(|_| Err("The mail server sent an answer the app could not read.".into()))
}

type Res<T> = Result<T, String>;

/// Writes a file that the app can do without.
fn put(file: &std::path::Path, raw: &[u8]) {
    let new = file.with_extension("new");
    let dir = file.parent().map(std::fs::create_dir_all);
    if dir.is_some_and(|d| d.is_ok()) && std::fs::write(&new, raw).is_ok() {
        std::fs::rename(&new, file).ok();
    }
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// The app was called Research-Mail before. Its password and files are taken over once.
fn old_password(user: &str) -> Option<String> {
    let p = keyring::Entry::new("Research-Mail Gmail", user).ok()?.get_password().ok()?;
    vault::set(user, &p).ok();
    Some(p)
}

fn take_over(dir: &std::path::Path) {
    let Some(old) = dir.parent().map(|p| p.join("local.research-mail")) else { return };
    // Only on the very first start. Later a missing file means that the person removed the account.
    let first = !["taken-over", "settings.json", "mail.json"].iter().any(|f| dir.join(f).exists());
    if first && old.join("mail.json").exists() {
        std::fs::copy(old.join("mail.json"), dir.join("mail.json")).ok();
    }
    std::fs::write(dir.join("taken-over"), b"").ok();
}

fn password(user: &str) -> Res<String> {
    vault::get(user).and_then(|p| p.or_else(|| old_password(user)).ok_or_else(|| keyring::Error::NoEntry.to_string())).map_err(|e| if e.starts_with("macOS did not let") { format!("{e}.") } else { format!("The saved password for {user} could not be read: {e}. Remove the account and add it again. Your events, signature and choices for senders stay.") })
}

impl App {
    fn account(&self, user: &str) -> Res<Arc<Account>> {
        lock(&self.accounts).iter().find(|a| a.user == user).cloned().ok_or_else(|| "This account is no longer in the app.".into())
    }

    fn save_drafts(&self) -> Res<()> {
        let all = serde_json::to_vec(&*lock(&self.drafts)).map_err(|e| e.to_string())?;
        let (new, file) = (self.dir.join("drafts.new"), self.dir.join("drafts.json"));
        std::fs::write(&new, all).and_then(|_| std::fs::rename(&new, file)).map_err(|e| format!("The draft could not be saved: {e}"))
    }
}

impl Account {
    fn new(file: PathBuf, state: State) -> Arc<Account> {
        Arc::new(Account { user: state.user.clone(), file, state: Mutex::new(state), link: Mutex::new(None), quick: Mutex::new(None), heavy: Mutex::new(None), folders: Default::default(), recent: Default::default(), secret: Mutex::new(None), run: AtomicU64::new(0), live: Mutex::new(None), hasty: AtomicBool::new(false), why: Default::default(), large: Default::default(), nudge: Default::default() })
    }

    fn secret(&self) -> Res<String> {
        let mut s = lock(&self.secret);
        if s.is_none() {
            *s = Some(password(&self.user)?);
        }
        Ok(s.clone().unwrap_or_default())
    }

    fn connect(&self) -> Res<mailbox::Session> {
        let host = lock(&self.state).server.imap.clone();
        mailbox::connect(&host, &self.user, &self.secret()?)
    }

    /// Run `f` on the open connection. A dropped connection is replaced once.
    fn with<T>(&self, f: impl Fn(&mut mailbox::Session) -> Res<T>) -> Res<T> {
        let mut link = lock(&self.link);
        if let Some(s) = link.as_mut() {
            if guard(|| s.noop().map_err(|e| e.to_string())).is_ok() {
                let out = guard(|| f(s));
                if out.is_err() {
                    *link = None;
                }
                return out;
            }
        }
        *link = None;
        let mut s = guard(|| self.connect())?;
        let out = guard(|| f(&mut s))?;
        *link = Some(s);
        Ok(out)
    }

    /// Where a message of the inbox is kept, so that it opens at once. Mail that was set aside is not kept.
    fn kept(&self, uid: u32) -> Option<PathBuf> {
        let s = lock(&self.state);
        let m = s.messages.iter().find(|m| m.uid == uid)?;
        if matches!(s.place(m, now()), Place::Aside(_)) {
            return None;
        }
        Some(self.store()?.join(format!("{}-{uid}.eml", s.validity?)))
    }

    fn store(&self) -> Option<PathBuf> {
        Some(self.file.parent()?.join("cache").join(self.file.file_stem()?))
    }

    fn quick(&self) -> Res<mailbox::Quick> {
        let host = lock(&self.state).server.imap.clone();
        mailbox::quick(&host, &self.user, &self.secret()?)
    }

    fn name(&self, role: Option<&'static str>) -> Res<String> {
        let Some(role) = role else { return Ok("INBOX".into()) };
        if let Some(n) = lock(&self.folders).get(role) {
            return Ok(n.clone());
        }
        let n = self.with(|s| mailbox::folder(s, role))?.ok_or("The folder was not found.")?;
        lock(&self.folders).insert(role, n.clone());
        Ok(n)
    }

    /// Where mail outside the inbox is kept, for the few messages that are read ahead of time.
    fn outside(&self, role: &str, uid: u32) -> Option<PathBuf> {
        Some(self.store()?.join(format!("{}-{uid}.eml", role.trim_start_matches('\\').to_lowercase())))
    }

    /// Keeps a connection ready, so that opening a message does not wait for a sign-in.
    fn warm(&self) {
        let Ok(mut q) = self.quick.try_lock() else { return };
        if !q.as_mut().is_some_and(|q| q.alive()) {
            *q = guard(|| self.quick()).ok();
            if let Some(q) = q.as_mut() {
                guard(|| q.enter("INBOX")).ok();
            }
        }
    }

    /// Keeps the connection for lists and searches from being silent for too long, or every refresh would sign in again.
    fn tend(&self) {
        let Ok(mut link) = self.link.try_lock() else { return };
        if link.as_mut().is_some_and(|s| guard(|| s.noop().map_err(|e| e.to_string())).is_err()) {
            *link = None;
        }
    }

    /// A message, from this computer if it is here. Unless all of it is asked for, a long one may come with only its first part: then the flag is set.
    fn raw(&self, uid: u32, role: Option<&'static str>, whole: bool) -> Res<(Arc<Vec<u8>>, bool)> {
        let begun = std::time::Instant::now();
        let key = format!("{} {uid}", role.unwrap_or_default());
        let said = |from: &str, n: usize| eprintln!("opened a message of {} KB from {from} in {} ms", n / 1000, begun.elapsed().as_millis());
        let had = lock(&self.recent).iter().find(|x| x.0 == key).map(|x| x.1.clone());
        if let Some(b) = had {
            return Ok((b, false));
        }
        let file = if role.is_none() { self.kept(uid) } else { None };
        let there = file.clone().or_else(|| self.outside(role?, uid));
        if let Some(b) = there.as_ref().and_then(|f| std::fs::read(f).ok()) {
            said("this computer", b.len());
            return Ok((Arc::new(b), false));
        }
        let name = self.name(role)?;
        let (raw, more) = guard(|| mailbox::raw(&mut lock(if whole { &self.heavy } else { &self.quick }), || self.quick(), &name, uid, whole))?;
        said(if more { "the server, first part," } else { "the server" }, raw.len());
        let raw = Arc::new(raw);
        if !more {
            // Mail of other folders that was opened once stays for two weeks, unless it is very large.
            match there.filter(|_| file.is_some() || raw.len() < 4_000_000) {
                Some(f) => put(&f, &raw),
                None => {
                    let mut r = lock(&self.recent);
                    r.insert(0, (key, raw.clone()));
                    let mut sum = 0;
                    r.retain(|x| { sum += x.1.len(); sum < 40_000_000 });
                }
            }
        }
        Ok((raw, more))
    }

    fn change<T>(&self, f: impl FnOnce(&mut State) -> T) -> Res<T> {
        let mut state = lock(&self.state);
        let out = f(&mut state);
        state.save(&self.file)?;
        Ok(out)
    }
}

fn heads_(user: &str, rows: Vec<core_mail::store::Row>) -> Vec<alerts::Head> {
    rows.iter().map(|r| alerts::Head { acct: user.into(), uid: r.uid, name: if r.name.is_empty() { r.addr } else { r.name }.into(), subject: r.subject.into(), excerpt: r.excerpt.into(), date: r.date }).collect()
}

fn view(h: &AppHandle) -> Value {
    let app = h.state::<App>();
    let accounts = lock(&app.accounts).clone();
    let mut known = std::collections::BTreeSet::new();
    let mut people = std::collections::BTreeMap::new();
    let mut names = std::collections::BTreeMap::new();
    let (mut heads, mut rows, mut removed, mut events, mut list) = (vec![], vec![], vec![], vec![], vec![]);
    for a in &accounts {
        let s = lock(&a.state);
        let tag = |v: Value| {
            let mut v = v;
            v["acct"] = json!(a.user);
            v
        };
        heads.extend(heads_(&a.user, s.to_read(now())));
        known.extend(s.known.iter().cloned());
        names.extend(s.names.clone());
        for (addr, p) in &s.people {
            let e: &mut core_mail::store::Person = people.entry(addr.clone()).or_default();
            if e.name.is_empty() || p.last > e.last && !p.name.is_empty() {
                e.name = p.name.clone();
            }
            e.sent += p.sent;
            e.last = e.last.max(p.last);
        }
        rows.extend(s.rows(now()).iter().map(|r| tag(json!(r))));
        removed.extend(s.removed.iter().map(|r| tag(json!(r))));
        events.extend(s.calendar(now()).iter().map(|e| tag(json!(e))));
        list.push(json!({ "user": a.user, "nick": s.nick, "alias": s.alias, "name": s.name, "signature": s.signature, "synced": s.synced, "live": *lock(&a.live), "why": *lock(&a.why) }));
    }
    rows.sort_by_key(|r| std::cmp::Reverse(r["date"].as_i64()));
    removed.sort_by_key(|r| std::cmp::Reverse(r["at"].as_i64()));
    removed.truncate(20);
    let unread = heads.len() as i64;
    alerts::show(h, heads, false);
    if let Some(w) = h.get_webview_window("main") {
        w.set_badge_count((unread > 0).then_some(unread)).ok();
    }
    json!({ "accounts": list, "unread": unread, "rows": rows, "removed": removed, "events": events, "known": known, "people": people, "names": names, "drafts": *lock(&app.drafts) })
}

/// With the window closed or minimized the system may let its page sleep. The mail is then read here, so that the number and the notices stay right.
fn unseen(h: &AppHandle, a: &Arc<Account>) {
    let seen = h.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(true) && !w.is_minimized().unwrap_or(false));
    if !seen {
        let (h, user) = (h.clone(), a.user.clone());
        std::thread::spawn(move || refresh(h, user).ok());
    }
}

/// Tells the window when the server has news.
fn listen(h: AppHandle, a: Arc<Account>) {
    let run = a.run.load(Ordering::SeqCst);
    let b = a.clone();
    std::thread::spawn(move || for turn in 0u64.. {
        if b.run.load(Ordering::SeqCst) != run {
            break;
        }
        let hasty = b.hasty.load(Ordering::SeqCst);
        if hasty || turn % 3 == 0 {
            b.warm();
        }
        if hasty {
            b.tend();
        }
        std::thread::sleep(Duration::from_secs(30));
    });
    std::thread::spawn(move || {
        let alive = || a.run.load(Ordering::SeqCst) == run;
        let say = |on: Option<bool>, why: &str| {
            *lock(&a.why) = why.into();
            // The window draws itself again, so it is told only of a change.
            if std::mem::replace(&mut *lock(&a.live), on) != on {
                h.emit("live", json!({ "user": a.user, "live": on, "why": why })).ok();
            }
        };
        let (mut worked, mut failed) = (false, 0);
        while alive() {
            let mut since = None;
            let ended = guard(|| a.connect().and_then(|mut s| {
                s.examine("INBOX").map_err(|e| e.to_string())?;
                a.hasty.store(!mailbox::reports(&mut s)?, Ordering::SeqCst);
                say(Some(true), "");
                (worked, since) = (true, Some(std::time::Instant::now()));
                while alive() {
                    if mailbox::wait(&mut s)? && alive() {
                        unseen(&h, &a);
                        h.emit("changed", &a.user).ok();
                    }
                }
                Ok(())
            }));
            if let Some(why) = ended.err().filter(|_| alive()) {
                // A connection that held for a while and ended is an ordinary end. One that ends at once counts as another failure.
                failed = if since.is_some_and(|t| t.elapsed() > Duration::from_secs(60)) { 1 } else { failed + 1 };
                eprintln!("the connection ended, {failed} in a row: {why}");
                say(mailbox::shown(worked, failed), &why);
                let mut now = lock(&a.nudge.0);
                if !*now {
                    now = a.nudge.1.wait_timeout(now, mailbox::pause(failed, why.contains("refused"))).unwrap_or_else(|e| e.into_inner()).0;
                }
                *now = false;
                drop(now);
                // Mail may have arrived in the gap.
                if alive() {
                    unseen(&h, &a);
                    h.emit("changed", &a.user).ok();
                }
            }
        }
    });
}

#[tauri::command(async)]
fn find_servers(user: String) -> servers::Found {
    servers::find(&user)
}

/// Tries a lost connection again without waiting.
#[tauri::command(async)]
fn retry(h: AppHandle, acct: String) -> Res<Value> {
    let a = h.state::<App>().account(&acct)?;
    vault::ask_again();
    *lock(&a.live) = None;
    *lock(&a.nudge.0) = true;
    a.nudge.1.notify_all();
    Ok(view(&h))
}

#[tauri::command(async)]
fn cancel_sign_in(h: AppHandle) {
    h.state::<App>().attempt.fetch_add(1, Ordering::SeqCst);
}

/// Checks the password and keeps the account. The mail is read afterwards.
#[tauri::command(async)]
fn sign_in(h: AppHandle, user: String, password: String, server: Server) -> Res<Value> {
    let app = h.state::<App>();
    let attempt = app.attempt.load(Ordering::SeqCst);
    let user = user.trim().to_string();
    if lock(&app.accounts).iter().any(|a| a.user.eq_ignore_ascii_case(&user)) {
        return Err("This account is already in the app.".into());
    }
    let server = Server { imap: server.imap.trim().into(), smtp: server.smtp.trim().into() };
    // Google shows its app passwords with spaces that are not part of them.
    let password = if server.imap == "imap.gmail.com" { password.split_whitespace().collect::<String>() } else { password };
    let s = guard(|| mailbox::connect(&server.imap, &user, &password))?;
    if app.attempt.load(Ordering::SeqCst) != attempt {
        return Err("Cancelled.".into());
    }
    let mut state = State { user: user.clone(), server, ..Default::default() };
    let left_file = app.dir.join("left.json");
    let mut left: Left = store::read(&left_file);
    left.give(&mut state);
    vault::set(&user, &password).map_err(|e| format!("The password could not be saved in the keychain: {e}"))?;
    let file = (1..).map(|n| app.dir.join(if n == 1 { "mail.json".into() } else { format!("mail-{n}.json") })).find(|f| !f.exists()).ok_or("No free file name.")?;
    state.save(&file)?;
    put(&left_file, &serde_json::to_vec(&left).unwrap_or_default());
    let a = Account::new(file, state);
    *lock(&a.link) = Some(s);
    *lock(&a.secret) = Some(password);
    lock(&app.accounts).push(a.clone());
    alerts::ask(&h);
    listen(h.clone(), a);
    Ok(view(&h))
}

#[tauri::command(async)]
fn sign_out(h: AppHandle, acct: String) -> Res<Value> {
    let app = h.state::<App>();
    let a = app.account(&acct)?;
    a.run.fetch_add(1, Ordering::SeqCst);
    lock(&app.accounts).retain(|x| x.user != acct);
    // Events the person wrote are not part of a mailbox.
    let own: Vec<Event> = lock(&a.state).events.iter().filter(|e| e.uid == 0).cloned().collect();
    let next = lock(&app.accounts).first().cloned();
    let left_file = app.dir.join("left.json");
    let mut left: Left = store::read(&left_file);
    left.take(&lock(&a.state));
    match next {
        Some(next) => next.change(|s| s.events.extend(own))?,
        None => left.events.extend(own),
    }
    put(&left_file, &serde_json::to_vec(&left).map_err(|e| e.to_string())?);
    *lock(&a.link) = None;
    *lock(&a.quick) = None;
    *lock(&a.heavy) = None;
    if let Some(d) = a.store() {
        std::fs::remove_dir_all(d).ok();
    }
    std::fs::remove_file(&a.file).ok();
    std::fs::remove_file(a.file.with_extension("good")).ok();
    vault::remove(&acct).map_err(|e| format!("The account was removed, but its password is still in the keychain: {e}"))?;
    Ok(view(&h))
}

#[tauri::command(async)]
fn list(h: AppHandle) -> Value {
    view(&h)
}

#[tauri::command(async)]
fn refresh(h: AppHandle, acct: String) -> Res<Value> {
    let a = h.state::<App>().account(&acct)?;
    let start = lock(&a.state).clone();
    let got = a.with(|s| {
        let mut new = start.clone();
        mailbox::sync(s, &mut new, now())?;
        Ok(new)
    })?;
    if h.state::<App>().account(&acct).is_ok() {
        let news = a.change(|state| {
            // Choices made while the mail was loading are kept.
            let was = std::mem::take(state);
            let before = State { messages: was.messages.clone(), validity: was.validity, ..Default::default() };
            let same = was.validity == got.validity;
            // Events the person added are only in the current state.
            let events = got.events.iter().filter(|e| e.uid != 0).chain(was.events.iter().filter(|e| e.uid == 0)).cloned().collect();
            let known = got.known.union(&was.known).cloned().collect();
            *state = State { events, known, dropped: was.dropped, rules: was.rules, kinds: was.kinds, nick: was.nick, alias: was.alias, signature: was.signature, ..got };
            if same {
                (state.opened, state.settled, state.removed, state.flags, state.aside) = (was.opened, was.settled, was.removed, was.flags, was.aside);
            }
            heads_(&acct, state.news(&before, now()))
        })?;
        alerts::tell(&h, news);
    }
    Ok(view(&h))
}

/// Reads payment dates on a connection of its own, because the first time takes a while.
#[tauri::command(async)]
fn payments(h: AppHandle, acct: String) -> Res<Option<Value>> {
    let a = h.state::<App>().account(&acct)?;
    let (messages, after) = { let s = lock(&a.state); (s.messages.clone(), s.ledger) };
    let newest = messages.iter().map(|m| m.uid).max().unwrap_or(0);
    if newest <= after {
        return Ok(None);
    }
    let found = guard(|| mailbox::payments(&mut a.connect()?, &messages, after, now()))?;
    h.state::<App>().account(&acct)?;
    a.change(|s| {
        for e in found {
            // What an earlier version read in the same message is replaced.
            s.events.retain(|x| x.uid != e.uid || x.kind.is_empty() || x.kind == "due");
            core_mail::events::merge(&mut s.events, e);
        }
        s.ledger = newest;
    })?;
    Ok(Some(view(&h)))
}

/// Reads the newest mail of the inbox ahead of time, on a connection of its own, and drops what left the inbox.
#[tauri::command(async)]
fn preload(h: AppHandle, acct: String) -> Res<()> {
    const COUNT: usize = 120;
    const MOST: u32 = 4_000_000;
    const ROOM: u64 = 150_000_000;
    let a = h.state::<App>().account(&acct)?;
    let Some(dir) = a.store() else { return Ok(()) };
    let mut rows: Vec<(i64, u32)> = { let s = lock(&a.state); s.messages.iter().filter(|m| !matches!(s.place(m, now()), Place::Aside(_))).map(|m| (m.date, m.uid)).collect() };
    rows.sort_unstable_by_key(|r| std::cmp::Reverse(*r));
    let all: std::collections::HashSet<PathBuf> = rows.iter().filter_map(|r| a.kept(r.1)).collect();
    let mut used = 0;
    for f in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
        let outside = f.file_name().to_string_lossy().starts_with(|c: char| c.is_alphabetic());
        let old = || f.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_none_or(|t| t.as_secs() > 14 * 86400);
        if all.contains(&f.path()) || (outside && !old()) {
            used += f.metadata().map_or(0, |m| m.len());
        } else {
            std::fs::remove_file(f.path()).ok();
        }
    }
    let want: Vec<u32> = rows.iter().take(COUNT).map(|r| r.1).filter(|u| a.kept(*u).is_some_and(|f| !f.exists() && !lock(&a.large).contains(&f))).collect();
    if want.is_empty() || used > ROOM {
        return Ok(());
    }
    guard(|| mailbox::ahead(&mut a.connect()?, "INBOX", &want, MOST, |uid, raw| {
        if let Some(f) = a.kept(uid) {
            put(&f, raw);
            used += raw.len() as u64;
        }
        used < ROOM && h.state::<App>().account(&acct).is_ok()
    }))?;
    lock(&a.large).extend(want.iter().filter_map(|u| a.kept(*u)).filter(|f| !f.exists()));
    Ok(())
}

/// Reads a few messages of another folder ahead of time: sent mail, and mail that the server took for junk by mistake.
#[tauri::command(async)]
fn preload_from(h: AppHandle, acct: String, folder: String, uids: Vec<u32>) -> Res<()> {
    let a = h.state::<App>().account(&acct)?;
    let role = role(&folder)?.ok_or("Unknown folder.")?;
    let want: Vec<u32> = uids.into_iter().take(60).filter(|u| a.outside(role, *u).is_some_and(|f| !f.exists() && !lock(&a.large).contains(&f))).collect();
    if want.is_empty() {
        return Ok(());
    }
    let name = a.name(Some(role))?;
    guard(|| mailbox::ahead(&mut a.connect()?, &name, &want, 2_000_000, |uid, raw| {
        if let Some(f) = a.outside(role, uid) {
            put(&f, raw);
        }
        h.state::<App>().account(&acct).is_ok()
    }))?;
    lock(&a.large).extend(want.iter().filter_map(|u| a.outside(role, *u)).filter(|f| !f.exists()));
    Ok(())
}

/// The window is in front again: the connections may have ended while the computer slept.
#[tauri::command(async)]
fn wake(h: AppHandle) {
    let all = lock(&h.state::<App>().accounts).clone();
    for a in all {
        // A mailbox that waits for its next try does not have to wait any longer.
        if *lock(&a.live) != Some(true) {
            *lock(&a.nudge.0) = true;
            a.nudge.1.notify_all();
        }
        std::thread::spawn(move || a.warm());
    }
}

/// The server's name for a folder of the app. None is the inbox.
fn role(folder: &str) -> Res<Option<&'static str>> {
    match folder {
        "inbox" => Ok(None),
        "trash" => Ok(Some("\\Trash")),
        "sent" => Ok(Some("\\Sent")),
        "junk" => Ok(Some("\\Junk")),
        _ => Err("Unknown folder.".into()),
    }
}

#[tauri::command(async)]
fn open_message(h: AppHandle, acct: String, uid: u32, folder: String, whole: bool) -> Res<Value> {
    let a = h.state::<App>().account(&acct)?;
    let role = role(&folder)?;
    let (raw, more) = a.raw(uid, role, whole)?;
    let full = message::full(&raw)?;
    if role.is_none() {
        a.change(|s| s.opened.insert(uid))?;
    }
    Ok(json!({ "message": full, "more": more, "view": view(&h) }))
}

#[tauri::command(async)]
fn set_rule(h: AppHandle, acct: String, addr: String, rule: Option<Rule>, kind: Option<Kind>) -> Res<Value> {
    h.state::<App>().account(&acct)?.change(|s| s.choose(&addr, rule, kind, now()))?;
    Ok(view(&h))
}

#[tauri::command(async)]
fn set_settled(h: AppHandle, acct: String, uid: u32, settled: bool, read: bool) -> Res<Value> {
    h.state::<App>().account(&acct)?.change(|s| {
        if read {
            s.opened.insert(uid);
        }
        if settled { s.settled.insert(uid) } else { s.settled.remove(&uid) }
    })?;
    Ok(view(&h))
}

/// Messages that need no look are read in this app. The mailbox itself is not changed.
#[tauri::command(async)]
fn set_read(h: AppHandle, acct: String, uids: Vec<u32>) -> Res<Value> {
    h.state::<App>().account(&acct)?.change(|s| s.opened.extend(uids))?;
    Ok(view(&h))
}

#[tauri::command(async)]
fn set_flag(h: AppHandle, acct: String, uid: u32, on: bool) -> Res<Value> {
    h.state::<App>().account(&acct)?.change(|s| s.flags.insert(uid, on))?;
    Ok(view(&h))
}

/// The name on mail from this account, and what is written under it.
#[tauri::command(async)]
fn set_account(h: AppHandle, acct: String, nick: String, alias: String, signature: String) -> Res<Value> {
    let alias = alias.trim().to_lowercase();
    let (_, domain) = acct.rsplit_once('@').unwrap_or_default();
    let alias = if alias.is_empty() || format!("{alias}@{domain}").eq_ignore_ascii_case(&acct) { String::new() } else { format!("{alias}@{domain}").to_lowercase() };
    if !alias.is_empty() && (alias.matches('@').count() != 1 || alias.chars().any(|c| c.is_whitespace() || c.is_control() || "<>,;\"()".contains(c))) {
        return Err("The other address can have letters, numbers, dots and hyphens before the @.".into());
    }
    h.state::<App>().account(&acct)?.change(|s| (s.nick, s.alias, s.signature) = (message::tidy(&nick), alias, signature.trim_end().to_string()))?;
    Ok(view(&h))
}

/// Adds an event, or changes one that the person added: `old` is its id.
#[allow(clippy::too_many_arguments)]
#[tauri::command(async)]
fn add_event(h: AppHandle, title: String, start: String, end: Option<String>, place: Option<String>, link: Option<String>, rule: Option<String>, tz: Option<String>, acct: Option<String>, old: Option<String>) -> Res<Value> {
    let new = Event { id: format!("own {} {start} {title}", now()), title: message::tidy(&title), start, end, place: place.unwrap_or_default(), link: link.unwrap_or_default(), rule: rule.unwrap_or_default(), tz, ..Default::default() };
    match old {
        Some(id) => {
            let a = h.state::<App>().account(&acct.unwrap_or_default())?;
            let mut done = false;
            a.change(|s| if let Some(e) = s.events.iter_mut().find(|e| e.uid == 0 && e.id == id) { *e = Event { id, ..new }; done = true; })?;
            if !done { return Err("This event is no longer in the calendar.".into()); }
        }
        None => lock(&h.state::<App>().accounts).first().cloned().ok_or("Add an account first.")?.change(|s| s.events.push(new))?,
    }
    Ok(view(&h))
}

#[tauri::command(async)]
fn drop_event(h: AppHandle, acct: String, id: String) -> Res<Value> {
    h.state::<App>().account(&acct)?.change(|s| {
        s.events.retain(|e| e.uid != 0 || e.id != id);
        if id.starts_with("next ") || s.events.iter().any(|e| e.id == id) {
            s.dropped.insert(id);
        }
    })?;
    Ok(view(&h))
}

/// The newest messages in a folder other than the inbox.
#[tauri::command(async)]
fn folder(h: AppHandle, acct: String, folder: String) -> Res<Vec<Msg>> {
    let a = h.state::<App>().account(&acct)?;
    let role = role(&folder)?.ok_or("Unknown folder.")?;
    let name = match a.name(Some(role)) {
        Err(e) if e.contains("folder was not found") => return Ok(vec![]),
        n => n?,
    };
    a.with(|s| mailbox::newest(s, &a.user, role, &name, if folder == "trash" { 20 } else { 50 }))
}

/// Mail with the members of a group, in both directions.
#[tauri::command(async)]
fn between(h: AppHandle, acct: String, people: Vec<String>) -> Res<Vec<Value>> {
    let a = h.state::<App>().account(&acct)?;
    let all = a.with(|s| mailbox::between(s, &a.user, &people))?;
    Ok(tagged(all, &a.user))
}

/// Mail with all of these words, wherever they are.
#[tauri::command(async)]
fn search(h: AppHandle, acct: String, words: Vec<String>) -> Res<Vec<Value>> {
    let a = h.state::<App>().account(&acct)?;
    Ok(tagged(a.with(|s| mailbox::search(s, &a.user, &words))?, &a.user))
}

fn tagged(all: Vec<mailbox::Found>, user: &str) -> Vec<Value> {
    all.into_iter().map(|(sent, m, names)| {
        let mut v = json!(m);
        v["names"] = json!(names);
        v["acct"] = json!(user);
        v["folder"] = json!(if sent { "sent" } else { "inbox" });
        v
    }).collect()
}

/// A file kept in this app, saved to Downloads.
#[tauri::command(async)]
fn put_file(h: AppHandle, name: String, data: String) -> Res<String> {
    let raw = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, data).map_err(|e| e.to_string())?;
    let dir = h.path().download_dir().map_err(|e| e.to_string())?;
    Ok(message::keep(&clean_name(&name), &raw, &dir)?.file_name().unwrap_or_default().to_string_lossy().into())
}

fn clean_name(name: &str) -> String {
    let name: String = name.chars().filter(|c| !c.is_control() && !"/\\:*?\"<>|".contains(*c)).collect();
    name.trim_start_matches('.').to_string()
}

#[tauri::command(async)]
fn save_file(h: AppHandle, acct: String, uid: u32, folder: String, index: usize) -> Res<String> {
    let dir = h.path().download_dir().map_err(|e| e.to_string())?;
    let role = role(&folder)?;
    let raw = h.state::<App>().account(&acct)?.raw(uid, role, true)?.0;
    Ok(message::save(&raw, index, &dir)?.file_name().unwrap_or_default().to_string_lossy().into())
}

fn sort(kind: &str) -> Res<&'static str> {
    match kind {
        "papers" => Ok("papers"),
        "drawings" => Ok("drawings"),
        "reads" => Ok("reads"),
        "templates" => Ok("templates"),
        "official" => Ok("official"),
        "groups" => Ok("groups"),
        "files" => Ok("files"),
        "contacts" => Ok("contacts"),
        "removed" => Ok("removed"),
        "unsaved" => Ok("unsaved"),
        "shared" => Ok("shared"),
        _ => Err("Unknown document.".into()),
    }
}

#[tauri::command(async)]
fn papers_list(h: AppHandle, kind: String) -> Res<Vec<Value>> {
    Ok(papers::list(&h.state::<App>().dir, sort(&kind)?))
}

#[tauri::command(async)]
fn paper_load(h: AppHandle, kind: String, id: String) -> Res<Value> {
    papers::load(&h.state::<App>().dir, sort(&kind)?, &id)
}

#[tauri::command(async)]
fn paper_save(h: AppHandle, kind: String, doc: Value) -> Res<()> {
    papers::save(&h.state::<App>().dir, sort(&kind)?, &doc)
}

#[tauri::command(async)]
fn paper_drop(h: AppHandle, kind: String, id: String) -> Res<()> {
    papers::drop(&h.state::<App>().dir, sort(&kind)?, &id)
}

#[tauri::command(async)]
fn unpack(data: String) -> Res<Vec<papers::Item>> {
    papers::unpack(&data)
}

/// Keeps a copy of a file to read, such as a PDF.
#[tauri::command(async)]
fn read_add(h: AppHandle, doc: Value, data: String) -> Res<()> {
    papers::read_add(&h.state::<App>().dir, &doc, &data)
}

#[tauri::command(async)]
fn read_data(h: AppHandle, id: String) -> Res<String> {
    papers::read_data(&h.state::<App>().dir, &id)
}

/// What was copied in PowerPoint. The clipboard belongs to the main thread.
#[tauri::command(async)]
fn copied(h: AppHandle, look: bool) -> Res<clip::Copied> {
    let (tx, rx) = std::sync::mpsc::channel();
    h.run_on_main_thread(move || { tx.send(clip::read(look, None)).ok(); }).map_err(|e| e.to_string())?;
    rx.recv_timeout(Duration::from_secs(20)).map_err(|e| e.to_string())
}

/// Starts to drag a file out of the window, to the desktop or to another app. Returns whether it was let go somewhere that took it.
#[tauri::command(async)]
fn carry(h: AppHandle, w: tauri::WebviewWindow, name: String, data: Option<String>, id: Option<String>, image: String, scale: f64) -> Res<bool> {
    let un64 = |s: &str| base64::Engine::decode(&base64::engine::general_purpose::STANDARD, s).map_err(|e| e.to_string());
    let data = match id {
        Some(id) => papers::read_data(&h.state::<App>().dir, &id)?,
        None => data.ok_or("There is nothing to drag.")?,
    };
    let dir = carried(Duration::from_secs(86400)).join(format!("{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis()));
    let file = dir.join(clean_name(&name));
    let raw = un64(&data)?;
    std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(&file, raw)).map_err(|e| format!("The file could not be made: {e}"))?;
    let image = drag::Image::Raw(sized(un64(&image)?, scale));
    let (tx, rx) = std::sync::mpsc::channel();
    h.run_on_main_thread(move || {
        // The button may have been let go while the file was made.
        if !button_held() {
            tx.send(Ok(false)).ok();
            return;
        }
        let end = tx.clone();
        if let Err(e) = drag::start_drag(&w, drag::DragItem::Files(vec![file]), image, move |r, _| { end.send(Ok(matches!(r, drag::DragResult::Dropped))).ok(); }, drag::Options::default()) {
            tx.send(Err(e.to_string())).ok();
        }
    }).map_err(|e| e.to_string())?;
    rx.recv_timeout(Duration::from_secs(600)).map_err(|e| e.to_string())?
}

/// The folder for files that are dragged out. Another app may still read one after the drag, so they stay for a while.
fn carried(keep: Duration) -> PathBuf {
    let dir = std::env::temp_dir().join("scholia-dragged");
    for f in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
        if f.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|e| e >= keep)) {
            std::fs::remove_dir_all(f.path()).ok();
        }
    }
    dir
}

#[cfg(target_os = "macos")]
fn button_held() -> bool {
    // SAFETY: a class method without arguments that returns the buttons as bits.
    let now: usize = unsafe { objc2::msg_send![objc2::class!(NSEvent), pressedMouseButtons] };
    now & 1 == 1
}

#[cfg(windows)]
fn button_held() -> bool {
    #[link(name = "user32")]
    extern "system" {
        fn GetAsyncKeyState(key: i32) -> i16;
        fn GetSystemMetrics(what: i32) -> i32;
    }
    // SAFETY: both only read the state of the mouse. With the buttons swapped (23) the main one is the right one.
    unsafe { GetAsyncKeyState(if GetSystemMetrics(23) != 0 { 2 } else { 1 }) < 0 }
}

/// A Mac shows a picture by its size in points, which a PNG tells by its density.
#[cfg(target_os = "macos")]
fn sized(mut png: Vec<u8>, scale: f64) -> Vec<u8> {
    if png.len() > 33 && png.starts_with(b"\x89PNG") {
        let per_meter = ((72. * scale / 0.0254).round() as u32).to_be_bytes();
        let mut part = b"pHYs".to_vec();
        part.extend([per_meter, per_meter].concat());
        part.push(1);
        let mut sum = flate2::Crc::new();
        sum.update(&part);
        part.extend(sum.sum().to_be_bytes());
        part.splice(0..0, 9u32.to_be_bytes());
        png.splice(33..33, part);
    }
    png
}

#[cfg(not(target_os = "macos"))]
fn sized(png: Vec<u8>, _: f64) -> Vec<u8> {
    png
}

#[tauri::command(async)]
fn paper_restore(h: AppHandle, id: String) -> Res<()> {
    papers::restore(&h.state::<App>().dir, &id)
}

/// Deletes a paper from the trash. The window asks first.
#[tauri::command(async)]
fn paper_erase(h: AppHandle, id: String) -> Res<()> {
    papers::erase(&h.state::<App>().dir, &id)
}

/// Lets go of the changes to a document from mail that was never saved.
#[tauri::command(async)]
fn unsaved_drop(h: AppHandle, id: String) -> Res<()> {
    papers::unsaved_drop(&h.state::<App>().dir, &id)
}

/// What the person set for writing: the name on tracked changes and the folder for saved papers.
#[derive(serde::Serialize, serde::Deserialize, Default)]
#[serde(default)]
struct Settings {
    author: String,
    folder: Option<PathBuf>,
    /// How large the window's contents are, 1 being the usual size.
    size: Option<f64>,
    /// The folders for papers, in the person's order.
    folders: Vec<String>,
    /// The file each paper was last saved to, and its time then.
    copies: std::collections::BTreeMap<String, (PathBuf, u64)>,
    /// The person's own server for shared papers: its address and the code for sharing on it.
    share: Option<(String, String)>,
    /// The icon in the menu bar, and notices about new mail. Both are on unless switched off.
    no_tray: bool,
    no_notices: bool,
    /// The words of the app are Chinese.
    zh: bool,
    /// The person was told that closing the window does not end the app (Windows).
    told_stays: bool,
    /// The services that polish text and whose keys are in the keychain, the one in use, and how long its model thinks: low or medium.
    helpers: std::collections::BTreeMap<String, Helper>,
    helper: String,
    effort: String,
    /// Version 0.27 only knew Gemini.
    ai: bool,
}

#[derive(Default, Clone, serde::Serialize, serde::Deserialize)]
struct Helper {
    model: String,
    /// The address of a service that is not one of the three known ones.
    #[serde(default)]
    base: String,
}

/// Held while the settings are changed.
static SETTINGS: Mutex<()> = Mutex::new(());

impl Settings {
    fn load(h: &AppHandle) -> Settings {
        store::read::<Settings>(&h.state::<App>().dir.join("settings.json")).brought()
    }
    fn brought(mut self) -> Settings {
        if std::mem::take(&mut self.ai) {
            self.helpers.entry("gemini".into()).or_insert_with(|| Helper { model: polish::Kind::Gemini.model().into(), base: String::new() });
        }
        self
    }
    fn helper(&self) -> &str {
        if self.helper.is_empty() { "gemini" } else { &self.helper }
    }
    fn save(&self, h: &AppHandle) -> Res<()> {
        let (file, raw) = (h.state::<App>().dir.join("settings.json"), serde_json::to_vec(self).map_err(|e| e.to_string())?);
        let new = file.with_extension("new");
        std::fs::write(&new, raw).and_then(|_| std::fs::rename(&new, file)).map_err(|e| format!("The settings could not be saved: {e}"))
    }
    fn place(&self, h: &AppHandle) -> Res<PathBuf> {
        match &self.folder {
            Some(f) => Ok(f.clone()),
            None => Ok(h.path().document_dir().map_err(|e| e.to_string())?.join("Scholia")),
        }
    }
    fn effort(&self) -> &str {
        if self.effort == "medium" { "medium" } else { "low" }
    }
    fn shown(&self, h: &AppHandle) -> Res<Value> {
        Ok(json!({ "author": self.author, "folder": self.place(h)?, "own": self.folder.is_some(), "size": self.size.unwrap_or(1.0), "folders": self.folders, "share": self.share, "tray": !self.no_tray, "notices": !self.no_notices, "helper": self.helper(), "helpers": self.helpers, "effort": self.effort() }))
    }
}

#[tauri::command(async)]
fn settings(h: AppHandle) -> Res<Value> {
    Settings::load(&h).shown(&h)
}

/// The keys for the services that polish text, read from the keychain once. They are never given to the window.
static AI_KEYS: Mutex<std::collections::BTreeMap<String, String>> = Mutex::new(std::collections::BTreeMap::new());

fn ai_entry(name: &str) -> &'static str {
    match name { "claude" => "Claude key", "openai" => "OpenAI key", "other" => "Other model key", _ => "Gemini key" }
}

impl Settings {
    /// The service with the key for it. Only a service of the person's own choice may have none.
    fn service(&self, name: &str) -> Res<polish::Service> {
        let (kind, h) = polish::Kind::of(name).zip(self.helpers.get(name)).ok_or("Connect a model under Settings first.")?;
        let kept = lock(&AI_KEYS).get(name).cloned();
        let key = match kept {
            Some(k) => k,
            None => {
                let k = match vault::get(ai_entry(name)).and_then(|k| k.or_else(|| (kind == polish::Kind::Other).then(String::new)).ok_or_else(|| keyring::Error::NoEntry.to_string())) {
                    Ok(k) => k,
                    Err(e) if e.starts_with("macOS did not let") => return Err(format!("{e}.")),
                    Err(e) => return Err(format!("The key could not be read: {e}. Enter it again under Settings.")),
                };
                lock(&AI_KEYS).insert(name.into(), k.clone());
                k
            }
        };
        Ok(polish::Service { kind, base: if kind == polish::Kind::Other { h.base.clone() } else { kind.base().into() }, model: h.model.clone(), key, mail: false, used: Default::default() })
    }
}

/// Keeps a key after the service has said that it works, and uses that service from now on.
#[tauri::command]
async fn connect_ai(h: AppHandle, name: String, key: String, base: String, model: String) -> Res<Value> {
    let kind = polish::Kind::of(&name).ok_or("This service is not known.")?;
    let key = key.trim().to_string();
    let other = kind == polish::Kind::Other;
    if key.is_empty() && !other {
        return Err("Enter a key first.".into());
    }
    let base = if other { polish::address(&base)? } else { String::new() };
    let model = if other { model.trim().to_string() } else { kind.model().to_string() };
    if model.is_empty() {
        return Err("Enter the name of the model.".into());
    }
    let mut s = polish::Service { kind, base: if other { base.clone() } else { kind.base().into() }, model, key, mail: false, used: Default::default() };
    let all = polish::models(&s).await?;
    // A key that cannot use the usual model gets the first one that it can use.
    if !other && !all.is_empty() && !all.contains(&s.model) {
        s.model = all[0].clone();
    }
    if s.key.is_empty() {
        vault::remove(ai_entry(&name)).ok();
    } else {
        vault::set(ai_entry(&name), &s.key).map_err(|e| format!("The key could not be kept in the system keychain: {e}"))?;
    }
    lock(&AI_KEYS).insert(name.clone(), s.key);
    let _held = lock(&SETTINGS);
    let mut now = Settings::load(&h);
    now.helpers.insert(name.clone(), Helper { model: s.model, base });
    now.helper = name;
    now.save(&h)?;
    now.shown(&h)
}

/// Forgets the key of a service.
#[tauri::command(async)]
fn part_ai(h: AppHandle, name: String) -> Res<Value> {
    vault::remove(ai_entry(&name)).map_err(|e| format!("The key could not be removed: {e}"))?;
    lock(&AI_KEYS).remove(&name);
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    s.helpers.remove(&name);
    s.save(&h)?;
    s.shown(&h)
}

/// The service, its model and how long it thinks.
#[tauri::command(async)]
fn set_ai(h: AppHandle, name: String, model: Option<String>, effort: Option<String>) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    if let (Some(m), Some(x)) = (model, s.helpers.get_mut(&name)) {
        x.model = m;
    }
    if let Some(e) = effort {
        s.effort = e;
    }
    s.helper = name;
    s.save(&h)?;
    s.shown(&h)
}

#[tauri::command]
async fn ai_models(h: AppHandle, name: String) -> Res<Vec<String>> {
    let s = Settings::load(&h).service(&name)?;
    polish::models(&s).await
}

/// Sends the passages to the chosen model and gives them back edited.
#[tauri::command]
async fn polish_text(h: AppHandle, items: Vec<String>, mail: Option<bool>) -> Res<Vec<String>> {
    // The person pressed the button, so macOS may ask again after an earlier no.
    vault::ask_again();
    let set = Settings::load(&h);
    let mut s = set.service(set.helper())?;
    s.mail = mail == Some(true);
    let out = polish::polish(&s, &items, set.effort(), |n| { h.emit("refine-again", n).ok(); }).await;
    with_assist(&h, |a| a.book(&month(), &s.model, s.used.all())).ok();
    out
}

// ---- A model that reads new mail and makes suggestions. Off unless the person switches it on.

static ASSIST: Mutex<()> = Mutex::new(());
/// Only one question about mail at a time.
static READING: AtomicBool = AtomicBool::new(false);

fn month() -> String {
    chrono::Local::now().format("%Y-%m").to_string()
}

fn load_assist(h: &AppHandle) -> Assist {
    let mut a: Assist = store::read(&h.state::<App>().dir.join("assist.json"));
    a.turn(&month());
    a
}

fn with_assist<T>(h: &AppHandle, f: impl FnOnce(&mut Assist) -> T) -> Res<T> {
    let _held = lock(&ASSIST);
    let mut a = load_assist(h);
    let out = f(&mut a);
    let file = h.state::<App>().dir.join("assist.json");
    let new = file.with_extension("new");
    serde_json::to_vec(&a).map_err(|e| e.to_string()).and_then(|raw| std::fs::write(&new, raw).and_then(|_| std::fs::rename(&new, file)).map_err(|e| e.to_string())).map_err(|e| format!("The suggestions could not be saved: {e}"))?;
    Ok(out)
}

/// What the window needs to know about it. Suggestions for a message that is gone, or for a day that is over, are left out.
fn assist_view(h: &AppHandle) -> Value {
    let (set, mut a) = (Settings::load(h), { let _held = lock(&ASSIST); load_assist(h) });
    let accounts = lock(&h.state::<App>().accounts).clone();
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    a.found.retain(|f| {
        let Some(c) = accounts.iter().find(|c| c.user == f.acct) else { return false };
        let s = lock(&c.state);
        let here = s.validity == Some(f.validity) && s.messages.iter().any(|m| m.uid == f.uid && (f.sort != "aside" || !matches!(s.place(m, now()), Place::Aside(_))));
        here && (f.sort == "aside" || f.start >= today)
    });
    let model = set.helpers.get(set.helper()).map(|x| x.model.clone()).unwrap_or_default();
    json!({ "on": a.on, "ready": !model.is_empty(), "skip": accounts.iter().map(|c| &c.user).filter(|u| !a.may(u)).collect::<Vec<_>>(), "budget": a.budget, "spent": a.spent, "left": a.left(), "model": model, "price": a.price(&model), "listed": core_mail::assist::price(&model), "found": a.found })
}

#[tauri::command(async)]
fn assist(h: AppHandle) -> Value {
    assist_view(&h)
}

/// The person's choices: on or off, the mailboxes that are not read, the amount for a month, and a price that is not known here.
#[tauri::command(async)]
fn set_assist(h: AppHandle, on: Option<bool>, skip: Option<Vec<String>>, budget: Option<f64>, price: Option<(f64, f64)>) -> Res<Value> {
    let set = Settings::load(&h);
    let model = set.helpers.get(set.helper()).map(|x| x.model.clone());
    if on == Some(true) && model.is_none() {
        return Err("Connect a model under Settings first.".into());
    }
    let good = |x: f64| x.is_finite() && (0.0..=100_000.0).contains(&x);
    if budget.is_some_and(|b| !good(b)) || price.is_some_and(|(a, b)| !good(a) || !good(b)) {
        return Err("Enter an amount in US dollars.".into());
    }
    let here: std::collections::BTreeSet<String> = lock(&h.state::<App>().accounts).iter().map(|c| c.user.clone()).collect();
    with_assist(&h, |a| {
        if let Some(on) = on {
            if on && !a.on {
                a.since = now() - core_mail::assist::BACK;
                // What was shown as left out stays so.
                if !a.seen.is_empty() { let new: Vec<String> = here.iter().filter(|u| !a.seen.contains(*u)).cloned().collect(); a.skip.extend(new); }
                a.seen = here.clone();
            }
            a.on = on;
        }
        if let Some(s) = skip {
            a.found.retain(|f| !s.contains(&f.acct));
            a.skip = s.into_iter().collect();
            a.seen = here;
        }
        if let Some(b) = budget { (a.budget, a.told) = (b, String::new()); }
        if let (Some(p), Some(m)) = (price, model) { a.prices.insert(m, p); }
    })?;
    Ok(assist_view(&h))
}

/// Reads the next few messages. `more` says that others wait, `low` that little is left of the month's amount, `over` that nothing is.
#[tauri::command]
async fn assist_read(h: AppHandle) -> Res<Value> {
    let a = load_assist(&h);
    let over = a.left() == Some(0.0);
    let set = Settings::load(&h);
    if a.on && set.helpers.get(set.helper()).is_some_and(|x| a.unpriced(&x.model)) {
        return Ok(json!({ "more": false, "low": false, "over": false, "unpriced": true, "view": assist_view(&h) }));
    }
    if !a.on || over || READING.swap(true, Ordering::SeqCst) {
        return Ok(json!({ "more": false, "low": false, "over": a.on && over, "view": assist_view(&h) }));
    }
    struct Free;
    impl Drop for Free { fn drop(&mut self) { READING.store(false, Ordering::SeqCst); } }
    let _free = Free;
    let g = h.clone();
    let (letters, more) = tauri::async_runtime::spawn_blocking(move || next_letters(&g, &a)).await.map_err(|e| e.to_string())?;
    if letters.is_empty() {
        return Ok(json!({ "more": false, "low": false, "over": false, "view": assist_view(&h) }));
    }
    let set = Settings::load(&h);
    let s = set.service(set.helper())?;
    let got = polish::ask(&s, &core_mail::assist::question(&letters, now(), set.zh), "low", |_| ()).await;
    let low = with_assist(&h, |a| {
        a.book(&month(), &s.model, s.used.all());
        if let Ok(v) = &got {
            // Switched off while the model was reading: nothing is kept.
            if a.on {
                let new = core_mail::assist::hints(v, &letters, chrono::Local::now().date_naive());
                a.add(new.into_iter().filter(|x| a.may(&x.acct)).collect());
            }
        }
        // An answer that could not be read was paid too. Asking again each time would only cost more.
        if got.is_ok() || s.used.all().1 > 0 { letters.iter().for_each(|l| a.note_read(l)); }
        a.low()
    })?;
    got?;
    Ok(json!({ "more": more, "low": low, "over": false, "view": assist_view(&h) }))
}

/// The newest messages that were not read yet. Codes, security mail, what is set aside already and mailboxes that the person left out never get here.
fn next_letters(h: &AppHandle, a: &Assist) -> (Vec<Letter>, bool) {
    let accounts = lock(&h.state::<App>().accounts).clone();
    let mut all: Vec<(Arc<Account>, Letter)> = vec![];
    for c in accounts.iter().filter(|c| a.may(&c.user)) {
        let s = lock(&c.state);
        let Some(validity) = s.validity else { continue };
        for r in s.rows(now()) {
            let private = matches!(r.kind, Kind::Codes | Kind::Security);
            if private || matches!(r.place, Place::Aside(_)) || r.date < a.since || a.has_read(&c.user, validity, r.uid) || [&s.user, &s.alias].iter().any(|u| u.eq_ignore_ascii_case(r.addr)) {
                continue;
            }
            let may_aside = !matches!(r.kind, Kind::People | Kind::Research) && !matches!(r.place, Place::Reply) && !r.flagged && r.rule != Some(Rule::Show);
            let days = s.events.iter().filter(|e| e.uid == r.uid).map(|e| e.start.clone()).collect();
            all.push((c.clone(), Letter { acct: c.user.clone(), validity, uid: r.uid, name: if r.name == r.addr { String::new() } else { r.name.into() }, subject: r.subject.into(), sent: r.date, text: String::new(), may_aside, days }));
        }
    }
    all.sort_by_key(|x| std::cmp::Reverse(x.1.sent));
    // One that cannot be read does not hold up the older ones. After several in a row the mailbox cannot be reached, and it waits for the next time.
    let (mut out, mut bad, mut more) = (vec![], HashMap::<String, usize>::new(), false);
    for (c, mut l) in all {
        if out.len() == core_mail::assist::AT_ONCE { more = true; break; }
        if bad.get(&c.user).is_some_and(|n| *n >= 5) { continue; }
        match c.raw(l.uid, None, false) {
            Ok((raw, _)) => { bad.remove(&c.user); l.text = message::text(&raw); out.push(l); }
            Err(_) => *bad.entry(c.user.clone()).or_default() += 1,
        }
    }
    (out, more)
}

/// Takes suggestions: a date goes into the calendar, a message is set aside. Or refuses them.
#[tauri::command(async)]
fn assist_take(h: AppHandle, ids: Vec<String>, yes: bool) -> Res<Value> {
    let some: Vec<Hint> = load_assist(&h).found.into_iter().filter(|f| ids.contains(&f.id)).collect();
    for f in some {
        if let (true, Ok(c)) = (yes, h.state::<App>().account(&f.acct)) {
            c.change(|s| {
                if s.validity != Some(f.validity) { return; }
                if f.sort == "aside" { return s.lay_aside(&[f.uid], true, now()); }
                let kind = if matches!(f.kind.as_str(), "deadline" | "bill") { "due" } else { "" };
                s.events.push(Event { id: format!("own {} {}", now(), f.id), title: f.title.clone(), start: f.start.clone(), end: f.end.clone(), place: f.place.clone(), kind: kind.into(), note: f.quote.clone(), ..Default::default() });
            })?;
        }
        // Only what was done leaves the list, so that nothing is lost when a step fails.
        with_assist(&h, |a| a.found.retain(|x| x.id != f.id))?;
    }
    Ok(json!({ "assist": assist_view(&h), "view": view(&h) }))
}

/// Puts a message back that was set aside on its own.
#[tauri::command(async)]
fn lay_aside(h: AppHandle, acct: String, uids: Vec<u32>, on: bool) -> Res<Value> {
    h.state::<App>().account(&acct)?.change(|s| s.lay_aside(&uids, on, now()))?;
    Ok(view(&h))
}

/// Switches the icon in the menu bar and the notices on or off.
#[tauri::command(async)]
fn set_alerts(h: AppHandle, tray: bool, notices: bool) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    (s.no_tray, s.no_notices) = (!tray, !notices);
    s.save(&h)?;
    let app = h.state::<App>();
    app.tray.store(tray, Ordering::SeqCst);
    if !app.notify.swap(notices, Ordering::SeqCst) {
        alerts::ask(&h);
    }
    alerts::again(&h);
    s.shown(&h)
}

/// Turns the words of the menus and the notices to Chinese or back. The page turns its own.
#[tauri::command(async)]
fn set_language(h: AppHandle, zh: bool) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    s.zh = zh;
    s.save(&h)?;
    alerts::ZH.store(zh, Ordering::SeqCst);
    #[cfg(target_os = "macos")]
    {
        let g = h.clone();
        h.run_on_main_thread(move || { menus(&g).ok(); }).ok();
    }
    alerts::again(&h);
    s.shown(&h)
}

/// What the person pressed in the icon's menu or on a notice.
#[tauri::command(async)]
fn pressed(h: AppHandle) -> Option<Value> {
    lock(&h.state::<App>().pressed).take()
}

#[tauri::command(async)]
fn set_share(h: AppHandle, server: String, code: String) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    s.share = Some((server, code));
    s.save(&h)?;
    s.shown(&h)
}

/// Opens the folder of saved papers in Finder or Explorer.
#[tauri::command(async)]
fn show_folder(h: AppHandle) -> Res<()> {
    let dir = Settings::load(&h).place(&h)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("The folder could not be opened: {e}"))?;
    open::that_detached(dir).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn set_author(h: AppHandle, name: String) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    s.author = message::tidy(&name);
    s.save(&h)?;
    s.shown(&h)
}

/// Shows everything larger or smaller. The least size of the window grows along, so that nothing gets squeezed.
fn scale(h: &AppHandle, size: f64) {
    if let Some(w) = h.get_webview_window("main") {
        w.set_zoom(size).ok();
        let (x, y) = (860.0 * size.max(1.0), 560.0 * size.max(1.0));
        w.set_min_size(Some(tauri::LogicalSize::new(x, y))).ok();
        if let (Ok(now), Ok(f)) = (w.inner_size(), w.scale_factor()) {
            let now = now.to_logical::<f64>(f);
            if now.width < x || now.height < y {
                w.set_size(tauri::LogicalSize::new(now.width.max(x), now.height.max(y))).ok();
            }
        }
    }
}

#[tauri::command(async)]
fn set_size(h: AppHandle, size: f64) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let size = size.clamp(0.8, 1.5);
    let mut s = Settings::load(&h);
    s.size = Some(size);
    s.save(&h)?;
    scale(&h, size);
    s.shown(&h)
}

/// Lets the person choose the folder for saved papers, or goes back to the usual one.
#[tauri::command(async)]
fn set_folder(h: AppHandle, usual: bool) -> Res<Value> {
    let picked = if usual { None } else {
        match h.dialog().file().set_title(alerts::say("Folder for saved papers", "文稿保存位置")).blocking_pick_folder() {
            Some(f) => Some(f.into_path().map_err(|e| e.to_string())?),
            None => return Settings::load(&h).shown(&h),
        }
    };
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    s.folder = picked;
    s.save(&h)?;
    s.shown(&h)
}

fn time(f: &std::path::Path) -> Option<u64> {
    Some(f.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64)
}

/// Saves the paper in the person's folder. An earlier copy made by this app is replaced, unless another app changed it since.
#[tauri::command(async)]
fn save_copy(h: AppHandle, files: Vec<papers::Item>, name: String, id: String) -> Res<String> {
    let raw = papers::pack(&files)?;
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    let dir = s.place(&h)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("The folder {} cannot be used: {e}. Choose another one under Settings.", dir.display()))?;
    papers::keep(&h.state::<App>().dir, &id, true).ok();
    // A file for each day. Saving again on the same day renews the file of that day, and those of other days stay as they are.
    let name = dated(&clean_name(&name));
    let old = s.copies.get(&id).filter(|(f, t)| f.parent() == Some(&dir) && time(f) == Some(*t) && f.file_name().is_some_and(|n| again(&name, &n.to_string_lossy()))).map(|c| c.0.clone());
    let file = match old {
        Some(f) => {
            let new = f.with_extension("scholia-new");
            std::fs::write(&new, raw).and_then(|_| std::fs::rename(&new, &f)).map_err(|e| format!("The file could not be saved: {e}"))?;
            f
        }
        None => message::keep(&name, &raw, &dir)?,
    };
    s.copies.insert(id, (file.clone(), time(&file).unwrap_or(0)));
    s.save(&h)?;
    Ok(file.to_string_lossy().into())
}

/// `Ice.docx` becomes `Ice-2026-12-30.docx`. An earlier date at the end is replaced.
fn dated(name: &str) -> String {
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, "docx"));
    let day = |s: &str| s.len() == 11 && s.char_indices().all(|(i, c)| if [0, 5, 8].contains(&i) { c == '-' } else { c.is_ascii_digit() });
    let cut = stem.len().checked_sub(11).filter(|i| stem.is_char_boundary(*i) && day(&stem[*i..]));
    format!("{}-{}.{ext}", &stem[..cut.unwrap_or(stem.len())], chrono::Local::now().format("%Y-%m-%d"))
}

/// Whether a file is this one, or this one with a number because the name was taken.
fn again(name: &str, file: &str) -> bool {
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    file.strip_prefix(stem).and_then(|r| r.strip_suffix(ext)).and_then(|r| r.strip_suffix('.')).is_some_and(|r| r.is_empty() || r.strip_prefix(' ').is_some_and(|n| n.parse::<u16>().is_ok()))
}

#[tauri::command(async)]
fn versions(h: AppHandle, id: String) -> Res<Vec<u64>> {
    papers::versions(&h.state::<App>().dir, &id)
}

/// An earlier state as it is, to look something up in it.
#[tauri::command(async)]
fn version_load(h: AppHandle, id: String, at: u64) -> Res<Value> {
    papers::version(&h.state::<App>().dir, &id, at)
}

#[tauri::command(async)]
fn version_back(h: AppHandle, id: String, at: u64) -> Res<()> {
    papers::back(&h.state::<App>().dir, &id, at)
}

#[tauri::command(async)]
fn version_forget(h: AppHandle, id: String, at: u64) -> Res<()> {
    papers::forget(&h.state::<App>().dir, &id, at)
}

#[tauri::command(async)]
fn paper_set(h: AppHandle, id: String, key: String, value: String) -> Res<()> {
    papers::set(&h.state::<App>().dir, &id, &key, &value)
}

/// The folders for papers, which may be empty.
#[tauri::command(async)]
fn set_folders(h: AppHandle, folders: Vec<String>) -> Res<Value> {
    let _held = lock(&SETTINGS);
    let mut s = Settings::load(&h);
    s.folders = folders;
    s.save(&h)?;
    s.shown(&h)
}

/// Saves a document as a new file in the person's folder. No file is ever replaced.
#[tauri::command(async)]
fn save_new(h: AppHandle, files: Vec<papers::Item>, name: String) -> Res<String> {
    let dir = Settings::load(&h).place(&h)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("The folder {} cannot be used: {e}. Choose another one under Settings.", dir.display()))?;
    Ok(message::keep(&dated(&clean_name(&name)), &papers::pack(&files)?, &dir)?.to_string_lossy().into())
}

/// Saves a Word document or a zip archive where the person says. Nothing is returned when they change their mind.
#[tauri::command(async)]
fn export(h: AppHandle, files: Vec<papers::Item>, name: String) -> Res<Option<String>> {
    let raw = papers::pack(&files)?;
    let name = clean_name(&name);
    let ext = name.rsplit('.').next().unwrap_or("docx").to_string();
    let mut d = h.dialog().file().set_title(alerts::say("Export", "导出")).set_file_name(&name).add_filter(if ext == "zip" { alerts::say("LaTeX project", "LaTeX 项目") } else { alerts::say("Word document", "Word 文档") }, &[ext.as_str()]);
    if let Some(dir) = Settings::load(&h).place(&h).ok().filter(|d| d.is_dir()) {
        d = d.set_directory(dir);
    }
    let Some(f) = d.blocking_save_file() else { return Ok(None) };
    let f = f.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&f, raw).map_err(|e| format!("The file could not be saved: {e}"))?;
    Ok(Some(f.to_string_lossy().into()))
}

/// Saves a drawn figure where the person says. A PDF is made here from the drawing.
#[tauri::command(async)]
fn export_figure(h: AppHandle, name: String, svg: Option<String>, data: Option<String>) -> Res<Option<String>> {
    let name = clean_name(&name);
    let ext = name.rsplit('.').next().unwrap_or("pdf").to_string();
    let raw = match (ext.as_str(), svg, data) {
        ("pdf", Some(s), _) => papers::svg_pdf(&s)?,
        ("svg", Some(s), _) => s.into_bytes(),
        (_, _, Some(d)) => base64::Engine::decode(&base64::engine::general_purpose::STANDARD, d).map_err(|e| e.to_string())?,
        _ => return Err("There is nothing to save.".into()),
    };
    let mut d = h.dialog().file().set_title(alerts::say("Export the figure", "导出图")).set_file_name(&name).add_filter(ext.to_uppercase(), &[ext.as_str()]);
    if let Some(dir) = Settings::load(&h).place(&h).ok().filter(|d| d.is_dir()) {
        d = d.set_directory(dir);
    }
    let Some(f) = d.blocking_save_file() else { return Ok(None) };
    let f = f.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&f, raw).map_err(|e| format!("The file could not be saved: {e}"))?;
    Ok(Some(f.to_string_lossy().into()))
}

/// The PDF of a drawn figure, for a LaTeX project.
#[tauri::command(async)]
fn figure_pdf(svg: String) -> Res<String> {
    Ok(base64::Engine::encode(&base64::engine::general_purpose::STANDARD, papers::svg_pdf(&svg)?))
}

/// Makes a Word document or a zip archive, to be attached to a message.
#[tauri::command(async)]
fn pack(files: Vec<papers::Item>) -> Res<String> {
    Ok(base64::Engine::encode(&base64::engine::general_purpose::STANDARD, papers::pack(&files)?))
}

#[tauri::command(async)]
fn zotero(query: String) -> Res<String> {
    papers::zotero(&query)
}

#[tauri::command]
fn print(w: tauri::WebviewWindow) -> Res<()> {
    w.print().map_err(|e| e.to_string())
}

/// An attachment of a message that is being forwarded.
#[tauri::command(async)]
fn file(h: AppHandle, acct: String, uid: u32, folder: String, index: usize) -> Res<compose::Part> {
    let role = role(&folder)?;
    message::part(&h.state::<App>().account(&acct)?.raw(uid, role, true)?.0, index)
}

#[tauri::command(async)]
fn save_draft(h: AppHandle, draft: Draft) -> Res<Value> {
    let app = h.state::<App>();
    {
        let mut all = lock(&app.drafts);
        all.retain(|d| d.id != draft.id);
        all.insert(0, Draft { saved: now(), files: vec![], ..draft });
    }
    app.save_drafts()?;
    Ok(view(&h))
}

/// Where the files of a draft are. They are kept apart, because the list of drafts goes to the window often.
fn draft_file(app: &App, id: &str) -> Res<PathBuf> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Unknown draft.".into());
    }
    Ok(app.dir.join("draft-files").join(format!("{id}.json")))
}

#[tauri::command(async)]
fn draft_files(h: AppHandle, id: String, files: Option<Vec<compose::Part>>) -> Res<Vec<compose::Part>> {
    let file = draft_file(&h.state::<App>(), &id)?;
    let Some(files) = files else { return Ok(store::read(&file)) };
    if files.is_empty() {
        std::fs::remove_file(&file).ok();
        return Ok(files);
    }
    let fail = |e: std::io::Error| format!("The files of the draft could not be saved: {e}");
    std::fs::create_dir_all(file.with_file_name("")).map_err(fail)?;
    let new = file.with_extension("new");
    std::fs::write(&new, serde_json::to_vec(&files).map_err(|e| e.to_string())?).and_then(|_| std::fs::rename(&new, &file)).map_err(fail)?;
    Ok(vec![])
}

fn forget_files(app: &App, id: &str) {
    if let Ok(f) = draft_file(app, id) {
        std::fs::remove_file(f).ok();
    }
}

#[tauri::command(async)]
fn drop_draft(h: AppHandle, id: String) -> Res<Value> {
    let app = h.state::<App>();
    forget_files(&app, &id);
    lock(&app.drafts).retain(|d| d.id != id);
    app.save_drafts()?;
    Ok(view(&h))
}

/// Sends mail. Only the Send button calls this.
#[tauri::command(async)]
fn send(h: AppHandle, draft: Draft) -> Res<Value> {
    let app = h.state::<App>();
    let a = app.account(&draft.acct)?;
    let (name, server) = { let s = lock(&a.state); (if s.nick.is_empty() { s.name.clone() } else { s.nick.clone() }, s.server.clone()) };
    let mut draft = draft;
    // Only the account itself or its own second address.
    if draft.from != lock(&a.state).alias {
        draft.from.clear();
    }
    let m = compose::build(&draft, &name)?;
    compose::send(&server.smtp, &a.user, &a.secret()?, &m)?;
    // It is sent. Trouble with the rest must not look like a failed send.
    let mut note = None;
    if server.smtp != "smtp.gmail.com" {
        let raw = m.formatted();
        if a.with(|s| mailbox::keep_sent(s, &raw)).is_err() {
            note = Some("The message was sent, but no copy could be put in Sent.");
        }
    }
    let to: Vec<String> = m.envelope().to().iter().map(|t| t.to_string().to_lowercase()).collect();
    let kept = a.change(|s| {
        s.known.extend(to);
        if let Some(u) = draft.reply_uid {
            s.settled.insert(u);
        }
    });
    if let Some(i) = draft.invite.clone() {
        // The meeting is in the sender's own calendar as well. Answers have the same id.
        a.change(|s| {
            s.events.retain(|e| e.id != i.id);
            s.events.push(Event { id: i.id, title: message::tidy(&i.title), place: message::tidy(&i.place), start: i.start.clone(), end: (i.end > i.start).then_some(i.end), ..Default::default() })
        }).ok();
    }
    forget_files(&app, &draft.id);
    lock(&app.drafts).retain(|d| d.id != draft.id);
    if kept.and(app.save_drafts()).is_err() {
        note = Some("The message was sent, but the app could not save that.");
    }
    Ok(json!({ "view": view(&h), "note": note }))
}

/// A journal's own Word template, from its publisher's site.
#[tauri::command(async)]
fn official(h: AppHandle, name: String) -> Res<String> {
    papers::official(&h.state::<App>().dir, &name)
}

#[tauri::command(async)]
fn open_link(url: String) -> Res<()> {
    let ok = ["https://", "http://", "mailto:"].iter().any(|p| url.to_lowercase().starts_with(p));
    if !ok {
        return Err("This link was not opened because it is not a web address.".into());
    }
    open::that_detached(url).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[cfg(target_os = "macos")]
    #[test]
    fn a_dragged_picture_keeps_its_size() {
        let png = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==").unwrap();
        let f = std::env::temp_dir().join("scholia-dpi.png");
        std::fs::write(&f, super::sized(png, 2.)).unwrap();
        let out = std::process::Command::new("sips").args(["-g", "dpiWidth"]).arg(&f).output().unwrap();
        std::fs::remove_file(&f).ok();
        let said = String::from_utf8_lossy(&out.stdout).to_string();
        assert!(said.contains("144") || said.contains("143.99"), "{said}");
    }

    #[test]
    fn puts_the_day_in_file_names() {
        let day = chrono::Local::now().format("%Y-%m-%d").to_string();
        assert_eq!(super::dated("湖冰.docx"), format!("湖冰-{day}.docx"));
        assert_eq!(super::dated("Ice-2025-01-02.docx"), format!("Ice-{day}.docx"));
        assert_eq!(super::dated("v1.2-ab.docx"), format!("v1.2-ab-{day}.docx"));
        assert!(super::again("Ice-1.docx", "Ice-1 2.docx") && super::again("Ice-1.docx", "Ice-1.docx") && !super::again("Ice-1.docx", "Ice-2.docx"));
    }
}

/// The version that runs here, and a newer one if there is one. The list of versions is signed, and so is what is installed.
async fn newer(h: &AppHandle) -> Res<Option<tauri_plugin_updater::Update>> {
    use tauri_plugin_updater::UpdaterExt;
    let u = h.updater_builder().timeout(std::time::Duration::from_secs(600)).build().map_err(|e| e.to_string())?;
    u.check().await.map_err(|e| {
        eprintln!("looking for a new version: {e}");
        "Could not look for a new version. Check the internet connection and try again.".to_string()
    })
}

fn news(h: &AppHandle, u: Option<&tauri_plugin_updater::Update>) -> Value {
    json!({ "now": h.package_info().version.to_string(), "next": u.map(|u| &u.version), "what": u.and_then(|u| u.body.as_ref()) })
}

#[tauri::command]
async fn new_version(h: AppHandle) -> Res<Value> {
    Ok(news(&h, newer(&h).await?.as_ref()))
}

/// When to look for a new version again: after a quarter of an hour, or soon when there was no connection.
/// It goes by the clock on the wall, so that the time a computer slept counts too.
fn look_again(last: std::time::SystemTime, now: std::time::SystemTime, found: bool) -> bool {
    now.duration_since(last).map_or(true, |d| d.as_secs() >= if found { 15 * 60 } else { 2 * 60 })
}

/// Looks for new versions for as long as the app runs, also while its window is closed, and tells the window at once.
fn watch(h: AppHandle) {
    std::thread::spawn(move || {
        let mut told = String::new();
        std::thread::sleep(std::time::Duration::from_secs(5));
        loop {
            let last = std::time::SystemTime::now();
            let got = tauri::async_runtime::block_on(newer(&h));
            if let Ok(Some(u)) = &got {
                h.emit("newer", news(&h, Some(u))).ok();
                if told != u.version {
                    told = u.version.clone();
                    alerts::newer(&h, &told);
                }
            }
            while !look_again(last, std::time::SystemTime::now(), got.is_ok()) {
                std::thread::sleep(std::time::Duration::from_secs(20));
            }
        }
    });
}

#[test]
fn looks_again_in_time() {
    let at = |s| std::time::UNIX_EPOCH + std::time::Duration::from_secs(s);
    assert!(!look_again(at(1000), at(1899), true) && look_again(at(1000), at(1900), true));
    assert!(!look_again(at(1000), at(1119), false) && look_again(at(1000), at(1120), false));
    assert!(look_again(at(1000), at(500), true));
}

#[tauri::command]
fn version(h: AppHandle) -> String {
    h.package_info().version.to_string()
}

/// Downloads the newer version, puts it in the place of this one and starts it.
#[tauri::command]
async fn update(h: AppHandle) -> Res<()> {
    #[cfg(target_os = "macos")]
    if std::env::current_exe().is_ok_and(|p| p.starts_with("/Volumes") || p.to_string_lossy().contains("/AppTranslocation/")) {
        return Err("Move Scholia to the Applications folder first, open it there, and update again.".into());
    }
    let u = newer(&h).await?.ok_or("This is already the newest version.")?;
    let (mut got, mut said) = (0usize, 0u64);
    let file = u
        .download(
            |n, all| {
                got += n;
                let part = all.filter(|a| *a > 0).map_or(0, |a| got as u64 * 100 / a);
                if part > said {
                    said = part;
                    h.emit("update-part", part).ok();
                }
            },
            || (),
        )
        .await
        .map_err(|e| {
            eprintln!("downloading the new version: {e}");
            "The new version could not be downloaded. Nothing was changed. Try again later.".to_string()
        })?;
    // On a Mac the folder of the app stays and only its contents change. The Dock knows an app by its folder.
    #[cfg(target_os = "macos")]
    {
        use core_mail::renew;
        let app = renew::bundle();
        let exe = std::env::current_exe().and_then(|p| p.canonicalize());
        let done = app.as_ref().is_some_and(|app| renew::contents(app, &file, &u.version).map_err(|e| eprintln!("changing the contents: {e}")).is_ok());
        if !done {
            u.install(file).map_err(|e| {
                eprintln!("installing the new version: {e}");
                "The new version could not be installed. Nothing was changed.".to_string()
            })?;
        }
        if let (Some(app), Ok(exe)) = (app, exe) {
            if renew::reopen(&app, &exe).is_ok() {
                h.exit(0);
                return Ok(());
            }
        }
        h.restart();
    }
    // On Windows the installer ends the app itself and opens it again.
    #[cfg(not(target_os = "macos"))]
    {
        u.install(file).map_err(|e| {
            eprintln!("installing the new version: {e}");
            "The new version could not be installed. Nothing was changed.".to_string()
        })?;
        h.restart();
    }
}

/// Puts the window away without ending the app.
#[tauri::command]
fn put_away(w: tauri::Window) {
    #[cfg(target_os = "macos")]
    w.hide().ok();
    #[cfg(not(target_os = "macos"))]
    let _ = w;
}

/// The menu of the Mac. Close is ours, so that Command W closes one document and not the whole window.
#[cfg(target_os = "macos")]
fn menus(h: &AppHandle) -> tauri::Result<()> {
    use alerts::say;
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    // Without a word of our own the system names the item in English.
    let own = |zh: &'static str| alerts::ZH.load(Ordering::SeqCst).then_some(zh);
    let line = || P::separator(h);
    let app = Submenu::with_items(h, "Scholia", true, &[&P::about(h, own("关于 Scholia"), None)?, &line()?, &P::services(h, own("服务"))?, &line()?, &P::hide(h, own("隐藏 Scholia"))?, &P::hide_others(h, own("隐藏其他"))?, &P::show_all(h, own("全部显示"))?, &line()?, &P::quit(h, own("退出 Scholia"))?])?;
    let file = Submenu::with_items(h, say("File", "文件"), true, &[&MenuItem::with_id(h, "close", say("Close", "关闭"), true, Some("CmdOrCtrl+W"))?])?;
    let edit = Submenu::with_items(h, say("Edit", "编辑"), true, &[&P::undo(h, own("撤销"))?, &P::redo(h, own("重做"))?, &line()?, &P::cut(h, own("剪切"))?, &P::copy(h, own("复制"))?, &P::paste(h, own("粘贴"))?, &P::select_all(h, own("全选"))?])?;
    let window = Submenu::with_items(h, say("Window", "窗口"), true, &[&P::minimize(h, own("最小化"))?, &P::maximize(h, own("缩放"))?, &P::fullscreen(h, own("进入全屏幕"))?])?;
    h.set_menu(Menu::with_items(h, &[&app, &file, &edit, &window])?)?;
    Ok(())
}

fn main() {
    #[cfg(all(target_os = "macos", not(debug_assertions)))]
    if let (Some(app), Ok(exe), Some(home)) = (core_mail::renew::bundle(), std::env::current_exe().and_then(|p| p.canonicalize()), std::env::var_os("HOME")) {
        if app.starts_with("/Applications") && core_mail::renew::again(&PathBuf::from(home).join("Library/Application Support/io.github.geo-hy.scholia"), &app, &exe) {
            return;
        }
    }
    let b = tauri::Builder::default();
    // The app may still run near the clock. Starting it again then only shows its window.
    #[cfg(windows)]
    let b = b.plugin(tauri_plugin_single_instance::init(|h, _, _| alerts::front(h)));
    b.plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|a| {
            let dir = a.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            take_over(&dir);
            #[cfg(target_os = "macos")]
            std::fs::write(dir.join("reopened"), b"").ok();
            let mut files: Vec<PathBuf> = std::fs::read_dir(&dir)?.flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "json") && p.file_stem().is_some_and(|n| n.to_string_lossy().starts_with("mail"))).collect();
            files.sort_by_key(|f| (f.as_os_str().len(), f.clone()));
            let accounts: Vec<_> = files.into_iter().map(|f| (State::load(&f), f)).filter(|(s, _)| !s.user.is_empty()).map(|(s, f)| Account::new(f, s)).collect();
            let drafts: Vec<Draft> = store::read(&dir.join("drafts.json"));
            for f in accounts.iter().map(|a: &Arc<Account>| a.file.clone()).chain(["drafts.json", "settings.json", "left.json"].map(|f| dir.join(f))) {
                store::secure(&f);
            }
            // Files of drafts that are gone.
            for f in std::fs::read_dir(dir.join("draft-files")).into_iter().flatten().flatten().map(|f| f.path()) {
                if !drafts.iter().any(|d| f.file_stem().is_some_and(|s| s == d.id.as_str())) {
                    std::fs::remove_file(f).ok();
                }
            }
            a.manage(App { dir, accounts: Mutex::new(accounts.clone()), drafts: Mutex::new(drafts), attempt: AtomicU64::new(0), tray: AtomicBool::new(true), notify: AtomicBool::new(true), heads: Mutex::new(None), told: Mutex::new(vec![]), pressed: Mutex::new(None) });
            let set = Settings::load(a.handle());
            alerts::ZH.store(set.zh, Ordering::SeqCst);
            #[cfg(target_os = "macos")]
            {
                menus(a.handle())?;
                ending::hear(a.handle());
                a.handle().on_menu_event(|h, e| {
                    if e.id() == "close" {
                        h.emit("close-one", ()).ok();
                    }
                });
            }
            a.state::<App>().tray.store(!set.no_tray, Ordering::SeqCst);
            a.state::<App>().notify.store(!set.no_notices, Ordering::SeqCst);
            alerts::start(a.handle());
            watch(a.handle().clone());
            if !accounts.is_empty() {
                alerts::ask(a.handle());
            }
            view(a.handle());
            let tidy = a.state::<App>().dir.clone();
            std::thread::spawn(move || papers::tidy(&tidy));
            scale(a.handle(), set.size.unwrap_or(1.0));
            for x in accounts {
                listen(a.handle().clone(), x);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![ending::end, put_away, read_add, read_data, carry, new_version, version, update, find_servers, sign_in, cancel_sign_in, retry, payments, sign_out, list, refresh, open_message, set_rule, set_settled, set_read, set_flag, set_account, add_event, drop_event, folder, between, search, put_file, file, save_file, papers_list, paper_load, paper_save, paper_drop, paper_restore, paper_erase, settings, connect_ai, part_ai, set_ai, ai_models, polish_text, assist, set_assist, assist_read, assist_take, lay_aside, set_alerts, set_language, pressed, set_author, set_size, save_new, unsaved_drop, versions, version_load, version_back, version_forget, paper_set, set_folders, set_share, set_folder, show_folder, save_copy, export, export_figure, figure_pdf, preload, preload_from, wake, unpack, copied, pack, zotero, print, save_draft, draft_files, drop_draft, send, official, open_link])
        .on_window_event(|w, e| {
            // On a Mac a closed window comes back with a press on the icon in the Dock. The app itself ends with Quit.
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                w.hide().ok();
            }
            // On Windows it goes on near the clock, as long as there is an icon to end it with.
            #[cfg(windows)]
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                let h = w.app_handle();
                if h.state::<App>().tray.load(Ordering::SeqCst) && !lock(&h.state::<App>().accounts).is_empty() {
                    api.prevent_close();
                    w.hide().ok();
                    let _held = lock(&SETTINGS);
                    let mut s = Settings::load(h);
                    if !s.told_stays {
                        s.told_stays = true;
                        s.save(h).ok();
                        alerts::stays(h);
                    }
                } else {
                    api.prevent_close();
                    ending::start(h);
                }
            }
            #[cfg(not(any(windows, target_os = "macos")))]
            let _ = (w, e);
        })
        .build(tauri::generate_context!())
        .expect("could not start the app")
        .run(|_a, _e| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _e {
                alerts::front(_a);
            }
        });
}
