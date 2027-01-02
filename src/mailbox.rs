//! Talks to the mail server. Nothing here changes the mailbox: EXAMINE opens it read-only and PEEK leaves mail unread.
use crate::{bills, events, filter::Msg, filter::Place, message, store::State};
use imap_proto::{MessageSection, SectionPath};
use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::{Arc, Mutex};
use imap::extensions::idle::SetReadTimeout;
use std::time::{Duration, Instant};

const RECENT: u32 = 300;
/// Enough of a message to find its first lines, and any trip or invitation.
const START: u32 = 200_000;
/// Raise this when `message::excerpt` or `events::find` changes, so that saved mail is read again.
const EXCERPTS: u32 = 7;

/// The secure connection. `connect` keeps a second handle to it for one exchange that the imap crate cannot read.
#[derive(Clone)]
pub struct Tls(Arc<Mutex<native_tls::TlsStream<TcpStream>>>);
pub type Session<T = Tls> = imap::Session<T>;

impl Tls {
    fn stream(&self) -> std::sync::MutexGuard<'_, native_tls::TlsStream<TcpStream>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Read for Tls {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.stream().read(buf)?;
        mend(&mut buf[..n]);
        Ok(n)
    }
}

/// A mail server used in China answers `* 5 FETCH (UID 123 )` when a message has no such part. The imap crate cannot read
/// the space at the end, so it becomes a zero in front of the number, which keeps the length.
fn mend(b: &mut [u8]) {
    let (end, mut from) = (b" )\r\n", 0);
    while let Some(i) = b[from..].windows(end.len()).position(|w| w == end).map(|i| i + from) {
        from = i + end.len();
        let first = i - b[..i].iter().rev().take_while(|c| c.is_ascii_digit()).count();
        let line = b[..first].iter().rposition(|c| *c == b'\n').map_or(0, |n| n + 1);
        let head = &b[line..first];
        if first < i && head.starts_with(b"* ") && head.ends_with(b" FETCH (UID ") && head.len() < 30 {
            b[first..=i].rotate_right(1);
            b[first] = b'0';
        }
    }
}

impl Write for Tls {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.stream().write(buf)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.stream().flush()
    }
}

impl imap::extensions::idle::SetReadTimeout for Tls {
    fn set_read_timeout(&mut self, t: Option<Duration>) -> imap::error::Result<()> {
        self.stream().get_ref().set_read_timeout(t).map_err(imap::Error::Io)
    }
}

/// Says which app this is. The imap crate cannot parse the answer, and every later answer would then be taken for the wrong command.
fn introduce<T: Read + Write>(s: &mut T) -> std::io::Result<()> {
    s.write_all(b"scholia ID (\"name\" \"Scholia\" \"version\" \"0.1\")\r\n")?;
    s.flush()?;
    let (mut line, mut byte) = (vec![], [0]);
    loop {
        if s.read(&mut byte)? == 0 {
            return Err(std::io::ErrorKind::UnexpectedEof.into());
        }
        line.push(byte[0]);
        if byte[0] == b'\n' {
            if line.starts_with(b"scholia ") {
                return Ok(());
            }
            line.clear();
        }
    }
}

pub fn connect(host: &str, user: &str, password: &str) -> Result<Session, String> {
    open(host, user, password).map(|x| x.0)
}

/// A connection for opening messages, with a handle that sets how long to wait for the server.
pub fn quick(host: &str, user: &str, password: &str) -> Result<Quick, String> {
    let (s, hand) = open(host, user, password)?;
    Ok(Quick { s, hand, at: String::new(), used: Instant::now() })
}

fn open(host: &str, user: &str, password: &str) -> Result<(Session, Tls), String> {
    let mut last = format!("Cannot find {host}.");
    for addr in (host, 993).to_socket_addrs().map_err(|_| format!("Cannot find {host}. Check the internet and the server name."))? {
        let tcp = match TcpStream::connect_timeout(&addr, Duration::from_secs(10)) {
            Ok(t) => t,
            Err(e) => {
                last = format!("Cannot reach {host}: {e}");
                continue;
            }
        };
        tcp.set_read_timeout(Some(Duration::from_secs(20))).ok();
        tcp.set_write_timeout(Some(Duration::from_secs(60))).ok();
        let tls = native_tls::TlsConnector::new().map_err(|e| e.to_string())?.connect(host, tcp).map_err(|e| format!("The secure connection failed: {e}"))?;
        let tls = Tls(Arc::new(Mutex::new(tls)));
        let mut raw = tls.clone();
        let mut client = imap::Client::new(tls);
        client.read_greeting().map_err(err)?;
        let mut s = client.login(user, password).map_err(|(e, _)| match e {
            imap::Error::No(_) => format!("{host} refused the sign-in. Check the address. Many services, Gmail included, need an app password rather than your normal one."),
            e => err(e),
        })?;
        // NetEase and some campus servers in China only open a mailbox for apps that say who they are.
        if s.capabilities().is_ok_and(|c| c.has_str("ID")) {
            introduce(&mut raw).map_err(|e| format!("{host} stopped answering: {e}"))?;
        }
        raw.stream().get_ref().set_read_timeout(Some(Duration::from_secs(60))).ok();
        return Ok((s, raw));
    }
    Err(last)
}

fn err(e: imap::Error) -> String {
    match &e {
        // Only the kind of answer is written down, not the mail in it.
        imap::Error::Parse(imap::error::ParseError::Invalid(d)) => {
            let last = d.trim_ascii_end().rsplit(|b| *b == b'\n').next().unwrap_or_default();
            eprintln!("mail server: unreadable answer of {} bytes, last line starts with {:?}", d.len(), String::from_utf8_lossy(&last[..last.len().min(70)]));
        }
        _ => eprintln!("mail server: {e}"),
    }
    match e {
        imap::Error::Io(_) | imap::Error::ConnectionLost => "The connection to the mail server was lost. The app tries again by itself.".into(),
        imap::Error::No(_) | imap::Error::Bad(_) => format!("The mail server could not do this just now. Your mail is safe, and the app tries again by itself. ({e})"),
        _ => format!("The mail server gave an answer that the app could not read. Your mail is safe. ({e})"),
    }
}

/// Fetches messages by number. A message the server refuses is left out, and does not hold up the others.
fn some<T: Read + Write>(s: &mut Session<T>, ids: &[u32], what: &str) -> Result<Vec<imap::types::ZeroCopy<Vec<imap::types::Fetch>>>, String> {
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let list = ids.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
    match s.uid_fetch(list, what) {
        Ok(f) => Ok(vec![f]),
        Err(imap::Error::No(_)) if ids.len() > 1 => {
            let (a, b) = ids.split_at(ids.len() / 2);
            let mut out = some(s, a, what)?;
            out.extend(some(s, b, what)?);
            Ok(out)
        }
        Err(imap::Error::No(e)) => {
            eprintln!("message {} left out: {e}", ids[0]);
            Ok(vec![])
        }
        Err(e) => Err(err(e)),
    }
}

/// The numbers of the newest messages in the open folder.
fn latest<T: Read + Write>(s: &mut Session<T>, exists: u32, count: u32) -> Result<Vec<u32>, String> {
    let mut all: Vec<u32> = s.uid_search(format!("{}:{exists}", exists.saturating_sub(count - 1).max(1))).map_err(err)?.into_iter().collect();
    all.sort_unstable();
    Ok(all)
}

/// Bring `state` up to date with the newest messages.
pub fn sync<T: Read + Write>(s: &mut Session<T>, state: &mut State, now: i64) -> Result<(), String> {
    let gmail = s.capabilities().map_err(err)?.has_str("X-GM-EXT-1");
    // Knowing who the person writes to helps the filter, but the inbox works without it.
    if let Err(e) = read_sent(s, state) {
        eprintln!("sent mail: {e}");
    }
    let inbox = s.examine("INBOX").map_err(err)?;
    if state.validity != inbox.uid_validity {
        state.validity = inbox.uid_validity;
        state.messages.clear();
        state.opened.clear();
        state.settled.clear();
        state.flags.clear();
        state.aside.clear();
        state.removed.clear();
        state.events.retain(|e| e.uid == 0);
        state.ledger = 0;
    }
    let mut new: Vec<Msg> = vec![];
    let mut names = std::collections::BTreeMap::new();
    if inbox.exists > 0 {
        let ids = latest(s, inbox.exists, RECENT)?;
        let got = some(s, &ids, "(UID FLAGS INTERNALDATE BODY.PEEK[HEADER])")?;
        for f in got.iter().flat_map(|g| g.iter()) {
            let (Some(uid), Some(raw)) = (f.uid, f.header()) else { continue };
            let mut m = message::headers(raw, &state.user);
            m.uid = uid;
            (m.direct, m.cc) = message::addressed(raw, &[&state.user, &state.alias]);
            m.with.retain(|a| !a.eq_ignore_ascii_case(&state.alias));
            if !m.bulk {
                names.extend(message::recipients(raw).into_iter().filter(|(_, n)| !n.is_empty()));
            }
            if let Some(d) = f.internal_date() {
                m.date = d.timestamp();
            }
            m.unread = !f.flags().contains(&imap::types::Flag::Seen);
            m.answered = f.flags().contains(&imap::types::Flag::Answered);
            m.flagged = f.flags().contains(&imap::types::Flag::Flagged);
            new.push(m);
        }
    }
    state.names = names;
    if let (true, Some(first)) = (gmail, new.iter().map(|m| m.uid).min()) {
        for tab in ["promotions", "social", "forums"] {
            let found = s.uid_search(format!("UID {first}:* X-GM-RAW \"category:{tab}\"")).map_err(err)?;
            for m in new.iter_mut().filter(|m| found.contains(&m.uid)) {
                m.tab = Some(tab.into());
            }
        }
    }
    let mut old: HashMap<u32, Msg> = std::mem::take(&mut state.messages).into_iter().map(|m| (m.uid, m)).collect();
    if state.excerpts != EXCERPTS {
        old.clear();
        state.excerpts = EXCERPTS;
        // Payments are read again too.
        state.events.retain(|e| e.uid == 0 || e.kind.is_empty());
        state.ledger = 0;
    }
    for m in &mut new {
        if let Some(o) = old.remove(&m.uid) {
            (m.excerpt, m.files, m.invite) = (o.excerpt, o.files, o.invite);
        }
    }
    new.sort_by_key(|m| std::cmp::Reverse((m.date, m.uid)));
    // Only mail that will be shown needs its first lines. Notices of a past trip and calls for papers still belong in the calendar.
    let want: Vec<u32> = new.iter().filter(|m| m.excerpt.is_empty() && !matches!(state.place(m, now), Place::Aside(r) if r != "Past trip update" && !(crate::deadlines::likely(&m.subject) && r != "Promotion" && !r.starts_with("You chose")))).map(|m| m.uid).collect();
    let mut cut: Vec<u32> = vec![];
    for group in want.chunks(20) {
        let got = some(s, group, &format!("(UID BODY.PEEK[]<0.{START}>)"))?;
        for f in got.iter().flat_map(|g| g.iter()) {
            if let (Some(uid), Some(raw)) = (f.uid, f.body()) {
                if let Some(m) = new.iter_mut().find(|m| m.uid == uid) {
                    m.excerpt = message::excerpt(raw);
                    (m.files, m.invite) = message::attached(raw);
                    if raw.len() >= START as usize {
                        cut.push(uid);
                    }
                    for e in events::find(raw, m.date) {
                        events::merge(&mut state.events, events::Event { uid, addr: m.addr.to_lowercase(), ..e });
                    }
                }
            }
        }
    }
    // The names of the files in long mail, without the files.
    let mut more = outline(s, &state.user, &cut)?;
    for m in &mut new {
        if let Some((files, invite)) = more.remove(&m.uid) {
            m.files.extend(files.into_iter().filter(|k| !m.files.contains(k)).collect::<Vec<_>>());
            m.invite |= invite;
        }
    }
    let present: HashSet<u32> = new.iter().map(|m| m.uid).collect();
    state.opened.retain(|u| present.contains(u));
    state.settled.retain(|u| present.contains(u));
    state.flags.retain(|u, _| present.contains(u));
    state.aside.retain(|u| present.contains(u));
    state.removed.retain(|r| present.contains(&r.uid));
    state.messages = new;
    state.synced = now;
    Ok(())
}

/// Payment dates from bills and receipts that came after the message `after`. The first time it looks back 13 months, so that yearly payments are found.
pub fn payments<T: Read + Write>(s: &mut Session<T>, new: &[Msg], after: u32, now: i64) -> Result<Vec<events::Event>, String> {
    s.examine("INBOX").map_err(err)?;
    let mut out = vec![];
    // Offers use the same words as bills.
    let offers: HashSet<u32> = new.iter().filter(|m| m.tab.as_deref() == Some("promotions")).map(|m| m.uid).collect();
    let mut want: HashSet<u32> = new.iter().filter(|m| m.uid > after && (bills::likely(&m.subject) || bills::moves(&m.subject))).map(|m| m.uid).collect();
    if after == 0 {
        let since = chrono::DateTime::from_timestamp(now - 400 * 86_400, 0).unwrap_or_default().format("%d-%b-%Y");
        for w in bills::SUBJECTS.iter().chain(bills::MOVES) {
            want.extend(s.uid_search(format!("SINCE {since} SUBJECT \"{w}\"")).map_err(err)?);
        }
    }
    let mut want: Vec<u32> = want.difference(&offers).copied().collect();
    want.sort_by_key(|u| std::cmp::Reverse(*u));
    want.truncate(600);
    for group in want.chunks(20) {
        for f in some(s, group, &format!("(UID INTERNALDATE BODY.PEEK[]<0.{START}>)"))?.iter().flat_map(|g| g.iter()) {
            let (Some(uid), Some(raw)) = (f.uid, f.body()) else { continue };
            let m = message::headers(raw, "");
            let addr = m.addr.to_lowercase();
            let sent = f.internal_date().map_or(m.date, |d| d.timestamp());
            if let Some(e) = bills::find(raw, &m.name, &addr, sent) {
                out.push(events::Event { uid, addr, ..e });
            }
        }
    }
    Ok(out)
}

/// The folder's name depends on the language of the account, so it is found by its role.
pub fn folder<T: Read + Write>(s: &mut Session<T>, role: &str) -> Result<Option<String>, String> {
    let all = s.list(Some(""), Some("*")).map_err(err)?;
    let names: &[&str] = match role {
        "\\Sent" => &["sent", "sent items", "sent messages", "sent mail", "&xfjt0zab-", "&xfjt0zcutvy-", "&xfjt0zabkk5o9g-"],
        "\\Trash" => &["trash", "deleted items", "deleted messages", "deleted", "&xfjsijzk-", "&xfjsijzkkk5o9g-", "&v4nxpmh2-"],
        _ => &["junk", "spam", "junk email", "junk e-mail", "&v4nxppcutvy-", "&v4nxpnux-"],
    };
    let last = |n: &imap::types::Name| n.name().rsplit(n.delimiter().unwrap_or("/")).next().unwrap_or("").to_lowercase();
    let found = all.iter().find(|n| n.attributes().iter().any(|a| matches!(a, imap::types::NameAttribute::Custom(c) if c.eq_ignore_ascii_case(role)))).or_else(|| all.iter().find(|n| names.contains(&last(n).as_str())));
    Ok(found.map(|n| n.name().to_string()))
}

/// The newest messages in one of the account's own folders: "\\Trash", "\\Sent" or "\\Junk". `name` is what the server calls it.
pub fn newest<T: Read + Write>(s: &mut Session<T>, me: &str, role: &str, name: &str, count: u32) -> Result<Vec<Msg>, String> {
    let n = s.examine(name).map_err(err)?.exists;
    if n == 0 {
        return Ok(vec![]);
    }
    let ids = latest(s, n, count)?;
    let got = some(s, &ids, "(UID INTERNALDATE BODY.PEEK[HEADER])")?;
    let mut all: Vec<Msg> = got
        .iter()
        .flat_map(|g| g.iter())
        .filter_map(|f| {
            let mut m = message::headers(f.header()?, me);
            if role == "\\Sent" {
                m.name = format!("To {}", message::sent(f.header()?).0.join(", "));
            }
            m.uid = f.uid?;
            m.date = f.internal_date().map_or(m.date, |d| d.timestamp());
            Some(m)
        })
        .collect();
    all.reverse();
    Ok(all)
}

/// The files of long messages, from the headers of their parts. A message without a second part is not asked for a third.
fn outline<T: Read + Write>(s: &mut Session<T>, me: &str, uids: &[u32]) -> Result<HashMap<u32, (Vec<crate::filter::Attached>, bool)>, String> {
    // A server that answered this in a way the app cannot read is not asked again. Its mail matters more than the names of files.
    static UNABLE: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let unable = || UNABLE.lock().unwrap_or_else(|e| e.into_inner());
    if unable().iter().any(|u| u == me) {
        return Ok(Default::default());
    }
    let mut heads: HashMap<u32, Vec<u8>> = HashMap::new();
    let mut left = uids.to_vec();
    for n in 2..=12 {
        let path = SectionPath::Part(vec![n], Some(MessageSection::Mime));
        let mut had = vec![];
        for group in left.chunks(20) {
            let got = some(s, group, &format!("(UID BODY.PEEK[{n}.MIME])")).inspect_err(|_| unable().push(me.to_string()))?;
            for f in got.iter().flat_map(|g| g.iter()) {
                let (Some(uid), Some(head)) = (f.uid, f.section(&path).filter(|h| !h.trim_ascii().is_empty())) else { continue };
                heads.entry(uid).or_default().extend([b"--scholia\r\n", head.trim_ascii_end(), b"\r\n\r\nx\r\n"].concat());
                had.push(uid);
            }
        }
        left = had;
    }
    Ok(heads.into_iter().map(|(uid, h)| (uid, message::attached(&[b"Content-Type: multipart/mixed; boundary=scholia\r\n\r\n", &h[..], b"--scholia--\r\n"].concat()))).collect())
}

/// A message, whether the person sent it, and the names of the people it went to.
pub type Found = (bool, Msg, Vec<(String, String)>);

/// Reads the newest `most` of these messages in the open folder. The first lines are those around `word`, if there is one.
fn gather<T: Read + Write>(s: &mut Session<T>, me: &str, sent: bool, found: HashSet<u32>, most: usize, word: &str, out: &mut Vec<Found>) -> Result<(), String> {
    let mut found: Vec<u32> = found.into_iter().collect();
    found.sort_unstable_by_key(|u| std::cmp::Reverse(*u));
    found.truncate(most);
    let mut long = vec![];
    for group in found.chunks(20) {
        for f in some(s, group, "(UID FLAGS INTERNALDATE BODY.PEEK[]<0.12000>)")?.iter().flat_map(|g| g.iter()) {
            let (Some(uid), Some(raw)) = (f.uid, f.body()) else { continue };
            let mut m = message::headers(raw, me);
            m.uid = uid;
            m.date = f.internal_date().map_or(m.date, |d| d.timestamp());
            m.unread = !sent && !f.flags().contains(&imap::types::Flag::Seen);
            m.excerpt = message::around(raw, word).unwrap_or_else(|| message::excerpt(raw));
            (m.files, m.invite) = message::attached(raw);
            if raw.len() >= 12_000 {
                long.push(uid);
            }
            out.push((sent, m, message::recipients(raw).into_iter().filter(|(_, n)| !n.is_empty()).collect()));
        }
    }
    let mut more = outline(s, me, &long)?;
    for (_, m, _) in out.iter_mut().filter(|(w, ..)| *w == sent) {
        if let Some((files, invite)) = more.remove(&m.uid) {
            m.files.extend(files.into_iter().filter(|k| !m.files.contains(k)).collect::<Vec<_>>());
            m.invite |= invite;
        }
    }
    Ok(())
}

/// Everything in the header lines of a message that a person would look for, in small letters.
fn header_words(e: &imap_proto::types::Envelope) -> String {
    let one = |b: Option<&[u8]>| String::from_utf8_lossy(b.unwrap_or_default()).replace(['\r', '\n'], " ");
    let list = |l: &Option<Vec<imap_proto::types::Address>>| l.iter().flatten().map(|a| {
        let name = one(a.name).replace('"', "");
        let name = if name.starts_with("=?") { name } else { format!("\"{name}\"") };
        format!("{name} <{}@{}>", one(a.mailbox), one(a.host))
    }).collect::<Vec<_>>().join(", ");
    let raw = format!("From: {}\r\nTo: {}\r\nCc: {}\r\nSubject: {}\r\n\r\n", list(&e.from), list(&e.to), list(&e.cc), one(e.subject));
    message::words(raw.as_bytes())
}

/// The header lines of the newest messages in the open folder. Not every server can search for a sender, so the app looks itself.
/// They are kept while the app runs, and only new messages are read.
fn index<T: Read + Write>(s: &mut Session<T>, me: &str, folder: &str, exists: u32, validity: Option<u32>) -> Result<HashMap<u32, String>, String> {
    const MOST: u32 = 5000;
    type Kept = (Option<u32>, HashMap<u32, String>);
    static KEPT: Mutex<Option<HashMap<(String, String), Kept>>> = Mutex::new(None);
    // Servers whose short form of the header lines cannot be read.
    static LONG: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let kept = || KEPT.lock().unwrap_or_else(|e| e.into_inner());
    let long = || LONG.lock().unwrap_or_else(|e| e.into_inner());
    let key = (me.to_string(), folder.to_string());
    let mut have = kept().get_or_insert_default().get(&key).filter(|k| k.0 == validity).map(|k| k.1.clone()).unwrap_or_default();
    let full = long().iter().any(|u| u == me);
    let ids = latest(s, exists, if full { 1500 } else { MOST })?;
    let there: HashSet<u32> = ids.iter().copied().collect();
    have.retain(|u, _| there.contains(u));
    let new: Vec<u32> = ids.into_iter().filter(|u| !have.contains_key(u)).collect();
    for group in new.chunks(250) {
        let got = some(s, group, if full { "(UID BODY.PEEK[HEADER])" } else { "(UID ENVELOPE)" }).inspect_err(|_| if !full { long().push(me.to_string()) })?;
        for f in got.iter().flat_map(|g| g.iter()) {
            let words = if full { f.header().map(message::words) } else { f.envelope().map(header_words) };
            if let (Some(uid), Some(w)) = (f.uid, words) {
                have.insert(uid, w);
            }
        }
    }
    eprintln!("index: {exists} messages, {} new, {} known", new.len(), have.len());
    kept().get_or_insert_default().insert(key, (validity, have.clone()));
    Ok(have)
}

/// Mail in the inbox and in Sent with all of these words, in its text, its subject or its names.
pub fn search<T: Read + Write>(s: &mut Session<T>, me: &str, words: &[String]) -> Result<Vec<Found>, String> {
    let words: Vec<String> = words.iter().map(|w| w.chars().filter(|c| !c.is_control() && *c != '"' && *c != '\\').collect::<String>()).filter(|w| !w.trim().is_empty()).take(8).collect();
    let mut out = vec![];
    if words.is_empty() {
        return Ok(out);
    }
    let gmail = s.capabilities().map_err(err)?.has_str("X-GM-EXT-1");
    let set = if words.iter().all(|w| w.is_ascii()) { "" } else { "CHARSET UTF-8 " };
    let query = if gmail { format!("{set}X-GM-RAW \"{}\"", words.join(" ")) } else { set.to_string() + &words.iter().map(|w| format!("TEXT \"{w}\"")).collect::<Vec<_>>().join(" ") };
    for sent in [false, true] {
        let name = if sent { folder(s, "\\Sent")? } else { Some("INBOX".into()) };
        let Some(name) = name else { continue };
        let open = s.examine(&name).map_err(err)?;
        if open.exists == 0 {
            continue;
        }
        let mut found = match s.uid_search(&query) {
            // Some servers cannot search for other letters than English ones in the text, but can in the subject.
            Err(imap::Error::No(_) | imap::Error::Bad(_)) if !gmail => s.uid_search(set.to_string() + &words.iter().map(|w| format!("SUBJECT \"{w}\"")).collect::<Vec<_>>().join(" ")).map_err(err)?,
            r => r.map_err(err)?,
        };
        if !gmail {
            let low: Vec<String> = words.iter().map(|w| w.to_lowercase()).collect();
            found.extend(index(s, me, &name, open.exists, open.uid_validity)?.into_iter().filter(|(_, h)| low.iter().all(|w| h.contains(w))).map(|(u, _)| u));
        }
        gather(s, me, sent, found, 60, &words[0], &mut out)?;
    }
    out.sort_by_key(|(_, m, _)| std::cmp::Reverse(m.date));
    Ok(out)
}

/// The newest mail from some people, and to them. The first value says whether the account sent it.
pub fn between<T: Read + Write>(s: &mut Session<T>, me: &str, people: &[String]) -> Result<Vec<Found>, String> {
    let people: Vec<&String> = people.iter().filter(|p| p.contains('@') && p.chars().all(|c| c.is_ascii_graphic() && c != '"' && c != '\\')).take(80).collect();
    let gmail = s.capabilities().map_err(err)?.has_str("X-GM-EXT-1");
    let mut out = vec![];
    for sent in [false, true] {
        let name = if sent { folder(s, "\\Sent")? } else { Some("INBOX".into()) };
        let Some(name) = name else { continue };
        let open = s.examine(&name).map_err(err)?;
        if open.exists == 0 {
            continue;
        }
        let mut found: HashSet<u32> = HashSet::new();
        // Mail counts with any of them on it, whoever else is there.
        if !gmail {
            let marks: Vec<String> = people.iter().map(|p| format!("<{}>", p.to_lowercase())).collect();
            found.extend(index(s, me, &name, open.exists, open.uid_validity)?.into_iter().filter(|(_, h)| marks.iter().any(|p| h.contains(p))).map(|(u, _)| u));
        }
        for p in people.iter().filter(|_| gmail) {
            let to = format!("OR TO \"{p}\" CC \"{p}\"");
            let mut one: Vec<u32> = s.uid_search(if sent { to } else { format!("OR FROM \"{p}\" {to}") }).map_err(err)?.into_iter().collect();
            one.sort_unstable_by_key(|u| std::cmp::Reverse(*u));
            found.extend(one.into_iter().take(150));
        }
        gather(s, me, sent, found, 400, "", &mut out)?;
    }
    out.sort_by_key(|(_, m, _)| std::cmp::Reverse(m.date));
    Ok(out)
}

fn read_sent<T: Read + Write>(s: &mut Session<T>, state: &mut State) -> Result<(), String> {
    let Some(folder) = folder(s, "\\Sent")? else { return Ok(()) };
    let gmail = s.capabilities().map_err(err)?.has_str("X-GM-EXT-1");
    let sent = s.examine(folder).map_err(err)?;
    if sent.exists == 0 {
        return Ok(());
    }
    if state.sent_validity != sent.uid_validity || state.name.is_empty() || state.people.is_empty() {
        state.sent_validity = sent.uid_validity;
        state.sent_uid = 0;
        state.people.clear();
    }
    let ids: Vec<u32> = latest(s, sent.exists, 1000)?.into_iter().filter(|u| *u > state.sent_uid).collect();
    // Not every server gives a choice of header lines.
    let got = some(s, &ids, if gmail { "(UID INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM TO CC IN-REPLY-TO)])" } else { "(UID INTERNALDATE BODY.PEEK[HEADER])" })?;
    eprintln!("sent mail: {} messages, {} new", sent.exists, ids.len());
    for f in got.iter().flat_map(|g| g.iter()) {
        let (Some(uid), Some(raw)) = (f.uid, f.header()) else { continue };
        state.sent_uid = state.sent_uid.max(uid);
        let (to, answered) = message::sent(raw);
        for (addr, name) in message::recipients(raw) {
            let p = state.people.entry(addr).or_default();
            p.sent += 1;
            p.last = p.last.max(f.internal_date().map_or(0, |d| d.timestamp()));
            if !name.is_empty() {
                p.name = name;
            }
        }
        state.known.extend(to);
        let from = message::headers(raw, "");
        if from.addr.eq_ignore_ascii_case(&state.user) && from.name != from.addr {
            state.name = from.name;
        }
        state.answered.extend(answered);
    }
    // Without a name in the sent mail the address stands in, or everything would be read again each time.
    if state.name.is_empty() {
        state.name = state.user.clone();
    }
    Ok(())
}

pub struct Quick<T: Read + Write = Tls> {
    s: Session<T>,
    hand: T,
    /// The folder that is open on it.
    at: String,
    used: Instant,
}

/// Longer messages show their first part before the rest is here.
pub const FIRST: usize = 200_000;
/// A connection that rested this long may be gone without a sign.
const RESTED: Duration = Duration::from_secs(20);

impl<T: Read + Write + SetReadTimeout> Quick<T> {
    fn patience(&mut self, seconds: u64) {
        self.hand.set_read_timeout(Some(Duration::from_secs(seconds))).ok();
    }

    /// Whether the server still answers. A dead connection is found out in three seconds, not after a minute.
    pub fn alive(&mut self) -> bool {
        self.patience(3);
        // Not NOOP: 163.com ends a connection that hears nothing else for three minutes.
        let ok = self.s.capabilities().is_ok();
        self.patience(60);
        self.used = Instant::now();
        ok
    }

    /// Opens the folder of a message ahead of time.
    pub fn enter(&mut self, name: &str) -> Result<(), String> {
        if self.at != name {
            self.at.clear();
            self.s.examine(name).map_err(err)?;
            self.at = name.into();
        }
        Ok(())
    }

    /// The first part of a message, or all of it. None if it is not there. The flag says that there may be more.
    fn raw(&mut self, name: &str, uid: u32, whole: bool) -> Result<Option<(Vec<u8>, bool)>, String> {
        let what = if whole { "(UID BODY.PEEK[])".to_string() } else { format!("(UID BODY.PEEK[]<0.{FIRST}>)") };
        for _ in 0..2 {
            let fresh = self.at != name;
            self.enter(name)?;
            let got = self.s.uid_fetch(uid.to_string(), &what).map_err(err)?;
            if let Some(b) = got.iter().find(|f| f.uid == Some(uid)).and_then(|f| f.body()) {
                return Ok(Some((b.to_vec(), !whole && b.len() >= FIRST)));
            }
            if fresh {
                break;
            }
            // The folder was opened before this message came in.
            self.at.clear();
        }
        Ok(None)
    }
}

/// Reads a message on the kept connection, or on a new one if that is gone.
pub fn raw<T: Read + Write + SetReadTimeout>(slot: &mut Option<Quick<T>>, connect: impl Fn() -> Result<Quick<T>, String>, name: &str, uid: u32, whole: bool) -> Result<(Vec<u8>, bool), String> {
    let gone = || "This message is no longer there.".to_string();
    if slot.as_mut().is_some_and(|q| q.used.elapsed() > RESTED && !q.alive()) {
        *slot = None;
    }
    if let Some(q) = slot {
        q.patience(8);
        if let Ok(got) = q.raw(name, uid, whole) {
            q.patience(60);
            q.used = Instant::now();
            return got.ok_or_else(gone);
        }
        *slot = None;
    }
    let mut q = connect()?;
    let got = q.raw(name, uid, whole)?;
    q.used = Instant::now();
    *slot = Some(q);
    got.ok_or_else(gone)
}

/// Reads whole messages of a folder ahead of time, without the very large ones. `keep` says whether to go on.
pub fn ahead<T: Read + Write>(s: &mut Session<T>, name: &str, uids: &[u32], most: u32, mut keep: impl FnMut(u32, &[u8]) -> bool) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    s.examine(name).map_err(err)?;
    let sizes: HashMap<u32, u32> = some(s, uids, "(UID RFC822.SIZE)")?.iter().flat_map(|g| g.iter()).filter_map(|f| Some((f.uid?, f.size?))).collect();
    for uid in uids.iter().filter(|u| sizes.get(u).is_some_and(|n| *n <= most)) {
        let got = s.uid_fetch(uid.to_string(), "(UID BODY.PEEK[])").map_err(err)?;
        let Some(body) = got.iter().find(|f| f.uid == Some(*uid)).and_then(|f| f.body()) else { continue };
        if !keep(*uid, body) {
            break;
        }
    }
    Ok(())
}

/// Keeps a copy of a sent message. Gmail does this by itself.
pub fn keep_sent(s: &mut Session, raw: &[u8]) -> Result<(), String> {
    match folder(s, "\\Sent")? {
        Some(f) => s.append_with_flags(f, raw, &[imap::types::Flag::Seen]).map_err(err),
        None => Err("no folder for sent mail".into()),
    }
}

/// Whether the server reports news by itself. Those that do not, such as 163.com, close a connection after a minute of silence.
pub fn reports<T: Read + Write>(s: &mut Session<T>) -> Result<bool, String> {
    Ok(s.capabilities().map_err(err)?.has_str("IDLE"))
}

/// Returns when something in the inbox changed, or after nine minutes.
pub fn wait(s: &mut Session) -> Result<bool, String> {
    if !reports(s)? {
        return ask(s, Duration::from_secs(30), 4);
    }
    let out = s.idle().and_then(|i| i.wait_with_timeout(Duration::from_secs(540))).map_err(err)?;
    Ok(out == imap::extensions::idle::WaitOutcome::MailboxChanged)
}

/// For servers that cannot report news by themselves, such as 163.com: asks often, so that the connection is never silent for long.
/// Not every server mentions new mail in its answer, so after `times` questions the inbox counts as changed.
fn ask<T: Read + Write>(s: &mut Session<T>, every: Duration, times: u32) -> Result<bool, String> {
    while s.unsolicited_responses.try_recv().is_ok() {}
    for _ in 0..times {
        std::thread::sleep(every);
        s.noop().map_err(err)?;
        if s.unsolicited_responses.try_iter().any(|r| matches!(r, imap::types::UnsolicitedResponse::Exists(_))) {
            return Ok(true);
        }
    }
    Ok(true)
}

/// How long to wait before the next try, after this many tries in a row that failed. Many sign-ins in a short time make some servers refuse more of them.
pub fn pause(failed: u32, refused: bool) -> Duration {
    Duration::from_secs(match failed { 0 | 1 => 2, 2 => 10, 3 => 30, 4.. if refused => 180, _ => 60 })
}

/// What the window shows after a failure. A connection that ended and comes back at once is nothing the person has to know about.
pub fn shown(worked: bool, failed: u32) -> Option<bool> {
    match failed {
        _ if !worked => Some(false),
        0 | 1 => Some(true),
        2 => None,
        _ => Some(false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_short_break_is_not_shown() {
        assert_eq!([1, 2, 3].map(|n| shown(true, n)), [Some(true), None, Some(false)]);
        assert_eq!(shown(false, 1), Some(false));
        assert!((1..3).map(|n| pause(n, true).as_secs()).sum::<u64>() < 15 && pause(50, true).as_secs() == 180 && pause(50, false).as_secs() == 60);
    }

    #[test]
    fn asks_a_server_that_does_not_report_news() {
        let (mut s, log) = server();
        s.examine("INBOX").unwrap();
        assert!(ask(&mut s, Duration::from_millis(5), 3).unwrap());
        assert_eq!(log.lock().unwrap().iter().filter(|l| l.ends_with("NOOP")).count(), 3);
    }

    #[test]
    fn reads_the_short_header_lines() {
        let line = "* 5 FETCH (UID 9 ENVELOPE (\"Tue, 1 Dec 2026 10:00:00 +0800\" \"=?utf-8?Q?Lake_=E6=B9=96?=\" ((\"=?utf-8?B?546L5bCP5piO?=\" NIL \"Wang\" \"d.cn\")) NIL NIL ((\"Li, Bo\" NIL \"bo\" \"x.org\")(NIL NIL \"me\" \"x.org\")) NIL NIL NIL \"<1@x>\"))\r\n";
        let Ok((_, imap_proto::Response::Fetch(_, a))) = imap_proto::parse_response(line.as_bytes()) else { panic!() };
        let w = a.iter().find_map(|x| if let imap_proto::types::AttributeValue::Envelope(e) = x { Some(header_words(e)) } else { None }).unwrap();
        assert!(w.contains("王小明 <wang@d.cn>") && w.contains("<bo@x.org>") && w.contains("<me@x.org>") && w.contains("lake 湖"), "{w}");
    }

    #[test]
    fn mends_an_answer_without_the_part() {
        let fix = |s: &str| { let mut b = s.as_bytes().to_vec(); mend(&mut b); String::from_utf8(b).unwrap() };
        assert_eq!(fix("* 6962 FETCH (UID 1594 )\r\n* 7 FETCH (UID 8 )\r\na OK\r\n"), "* 6962 FETCH (UID 01594)\r\n* 7 FETCH (UID 08)\r\na OK\r\n");
        assert!(imap_proto::parse_response(fix("* 6962 FETCH (UID 1594 )\r\n").as_bytes()).is_ok());
        for same in ["See (5 )\r\n", "* 7 FETCH (UID 8 BODY[] {3}\r\n5 )\r\n", " )\r\n"] {
            assert_eq!(fix(same), same);
        }
    }
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;

    #[test]
    fn the_introduction_leaves_nothing_behind() {
        let answer = b"* ID (\"name\" \"GImap\" \"vendor\" \"Google, Inc.\")\r\nscholia OK Success\r\n* next";
        struct Both<'a>(&'a [u8], Vec<u8>);
        impl Read for Both<'_> { fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> { self.0.read(b) } }
        impl Write for Both<'_> {
            fn write(&mut self, b: &[u8]) -> std::io::Result<usize> { self.1.write(b) }
            fn flush(&mut self) -> std::io::Result<()> { Ok(()) }
        }
        let mut s = Both(answer, vec![]);
        introduce(&mut s).unwrap();
        assert_eq!(s.0, b"* next");
        assert!(s.1.starts_with(b"scholia ID (") && s.1.ends_with(b")\r\n"));
    }

    /// A tiny mail server with three messages.
    fn server() -> (Session<TcpStream>, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let log = Arc::new(Mutex::new(Vec::new()));
        let seen = log.clone();
        std::thread::spawn(move || {
            let (mut w, _) = l.accept().unwrap();
            let mut r = BufReader::new(w.try_clone().unwrap());
            w.write_all(b"* OK ready\r\n").unwrap();
            let mut line = String::new();
            let mut folder = String::new();
            while { line.clear(); r.read_line(&mut line).unwrap_or(0) > 0 } {
                seen.lock().unwrap().push(line.trim().to_string());
                let (tag, cmd) = line.trim().split_once(' ').unwrap();
                let lit = |n: u32, uid: u32, sec: &str, t: &str| format!("* {n} FETCH (UID {uid} FLAGS () INTERNALDATE \"01-Dec-2026 10:0{n}:00 +0000\" BODY[{sec} {{{}}}\r\n{t})\r\n", t.len());
                let body = if cmd.starts_with("CAPABILITY") { "* CAPABILITY IMAP4rev1 IDLE X-GM-EXT-1\r\n".to_string() }
                    else if cmd.starts_with("LIST") { "* LIST (\\HasNoChildren) \"/\" \"INBOX\"\r\n* LIST (\\HasNoChildren \\Sent) \"/\" \"[Gmail]/&XfJT0ZCuTvY-\"\r\n".into() }
                    else if cmd.starts_with("EXAMINE") {
                        folder = cmd.into();
                        format!("* {} EXISTS\r\n* OK [UIDVALIDITY 7] ok\r\n", if cmd.contains("INBOX") { 4 } else { 1 })
                    }
                    else if cmd.starts_with("UID SEARCH 1:4") { "* SEARCH 11 12 13 14\r\n".into() }
                    else if cmd.starts_with("UID SEARCH 1:1") { "* SEARCH 5\r\n".into() }
                    // The server cannot give this message.
                    else if cmd.starts_with("UID FETCH") && cmd.contains("14") {
                        w.write_all(format!("{tag} NO Some messages could not be FETCHed (Failure)\r\n").as_bytes()).unwrap();
                        continue;
                    }
                    else if cmd.starts_with("UID SEARCH") { if cmd.contains("promotions") { "* SEARCH 12\r\n".into() } else { "* SEARCH\r\n".into() } }
                    else if !folder.contains("INBOX") { lit(1, 5, "HEADER.FIELDS (FROM TO CC IN-REPLY-TO)]", "From: Me Myself <me@x.org>\r\nTo: Ann Example <ann@x.org>\r\nIn-Reply-To: <old@x>\r\n\r\n") }
                    else if cmd.starts_with("UID FETCH") && !cmd.contains("PEEK[HEADER]") {
                        let sec = if cmd.contains("<0.") { "]<0>" } else { "]" };
                        [(1, 11, "ann@x.org", "Could you read the draft?"), (3, 13, "bob@x.org", "See you soon")].iter()
                            .filter(|x| cmd.contains(&x.1.to_string())).map(|x| lit(x.0, x.1, sec, &format!("From: {}\r\nSubject: s\r\n\r\n{}\r\n", x.2, x.3))).collect()
                    }
                    else if cmd.contains("FETCH") {
                        let all = [lit(1, 11, "HEADER]", "From: Ann <ann@x.org>\r\nTo: me@x.org\r\nSubject: Draft\r\n\r\n"), lit(2, 12, "HEADER]", "From: shop@x.org\r\nTo: me@x.org\r\nSubject: Sale\r\n\r\n"), lit(3, 13, "HEADER]", "From: bob@x.org\r\nTo: me@x.org\r\nMessage-ID: <old@x>\r\nSubject: Thursday\r\n\r\n")];
                        all.into_iter().zip(["11", "12", "13"]).filter(|x| cmd.contains(x.1)).map(|x| x.0).collect()
                    } else { String::new() };
                w.write_all(format!("{body}{tag} OK done\r\n").as_bytes()).unwrap();
            }
        });
        let mut c = imap::Client::new(TcpStream::connect(addr).unwrap());
        c.read_greeting().unwrap();
        (c.login("me@x.org", "p").map_err(|e| e.0).unwrap(), log)
    }

    fn kept((s, _): (Session<TcpStream>, Arc<Mutex<Vec<String>>>), rested: u64) -> Quick<TcpStream> {
        let hand = s_hand();
        Quick { s, hand, at: String::new(), used: Instant::now() - Duration::from_secs(rested) }
    }

    /// The tests of slow servers use a socket of their own for the waiting time.
    fn s_hand() -> TcpStream {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        TcpStream::connect(l.local_addr().unwrap()).unwrap()
    }

    #[test]
    fn opens_messages_without_asking_twice() {
        let srv = server();
        let log = srv.1.clone();
        let mut slot = Some(kept(srv, 0));
        let none = || Err("no new connection".to_string());
        let (b, more) = raw(&mut slot, none, "INBOX", 11, false).unwrap();
        assert!(String::from_utf8(b).unwrap().contains("draft") && !more);
        assert!(String::from_utf8(raw(&mut slot, none, "INBOX", 13, true).unwrap().0).unwrap().contains("soon"));
        let count = |w: &str| log.lock().unwrap().iter().filter(|l| l.contains(w)).count();
        assert_eq!((count("EXAMINE"), count("NOOP")), (1, 0));
        assert!(!log.lock().unwrap().iter().any(|l| l.contains("BODY[")));
        assert!(raw(&mut slot, none, "INBOX", 99, true).unwrap_err().contains("no longer"));
        assert!(slot.is_some(), "a missing message does not end the connection");
    }

    /// A network that dropped the connection does not say so: nothing answers any more.
    /// On Windows the copy of a plain connection has its own waiting time, so this stand-in cannot show it there. The app's own `Tls` shares one.
    #[cfg(not(windows))]
    #[test]
    fn a_silent_connection_is_replaced_quickly() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut w, _) = l.accept().unwrap();
            let mut r = BufReader::new(w.try_clone().unwrap());
            w.write_all(b"* OK ready\r\n").unwrap();
            let mut line = String::new();
            r.read_line(&mut line).unwrap();
            w.write_all(format!("{} OK in\r\n", line.split(' ').next().unwrap()).as_bytes()).unwrap();
            std::thread::sleep(Duration::from_secs(90));
        });
        let tcp = TcpStream::connect(addr).unwrap();
        tcp.set_read_timeout(Some(Duration::from_secs(60))).unwrap();
        let hand = tcp.try_clone().unwrap();
        let mut c = imap::Client::new(tcp);
        c.read_greeting().unwrap();
        let s = c.login("me", "p").map_err(|e| e.0).unwrap();
        let mut slot = Some(Quick { s, hand, at: "INBOX".into(), used: Instant::now() - Duration::from_secs(600) });
        let t = Instant::now();
        assert!(raw(&mut slot, || Ok(kept(server(), 0)), "INBOX", 11, false).is_ok());
        assert!(t.elapsed() < Duration::from_secs(5), "{:?}", t.elapsed());
    }

    #[test]
    fn syncs_without_changing_the_mailbox() {
        let (mut s, log) = server();
        let mut st = State { user: "me@x.org".into(), ..Default::default() };
        sync(&mut s, &mut st, 0).unwrap();
        let rows: Vec<_> = st.rows(0).iter().map(|r| (r.uid, r.place, r.excerpt.to_string())).collect();
        assert_eq!(rows, [
            (13, Place::Notice, "See you soon".into()),
            (12, Place::Aside("Promotion"), "".into()),
            (11, Place::Reply, "Could you read the draft?".into()),
        ]);
        assert_eq!(st.name, "Me Myself");
        assert_eq!((st.people["ann@x.org"].name.as_str(), st.people["ann@x.org"].sent), ("Ann Example", 1));
        assert!(st.known.contains("ann@x.org") && st.answered.contains("old@x") && st.unread(0) == 2);

        let before = log.lock().unwrap().len();
        sync(&mut s, &mut st, 0).unwrap();
        assert!(!log.lock().unwrap()[before..].iter().any(|l| l.contains("<0.")), "first lines are read once");
        let all = log.lock().unwrap().join("\n");
        for bad in ["SELECT", "STORE", "EXPUNGE", "COPY", "MOVE", "APPEND"] {
            assert!(!all.contains(bad), "{bad}");
        }
        assert!(!all.contains("BODY["), "always PEEK");
    }
}
