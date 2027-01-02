//! What the app remembers between runs. Passwords are not in here.
use crate::events::Event;
use crate::filter::{kind, place, Kind, Msg, Place, Rule};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::path::Path;

/// Where an account reads and sends. "host", or "host:587" for sending with STARTTLS, "host:994" for another port.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Server {
    pub imap: String,
    pub smtp: String,
}

impl Default for Server {
    fn default() -> Self {
        Server { imap: "imap.gmail.com".into(), smtp: "smtp.gmail.com".into() }
    }
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct State {
    pub user: String,
    /// The name on mail this account sent before.
    pub name: String,
    /// The name the person wants on mail from this account.
    pub nick: String,
    /// Another address of the same mailbox, which the provider set up. New mail goes out from it.
    pub alias: String,
    pub signature: String,
    pub server: Server,
    pub validity: Option<u32>,
    pub messages: Vec<Msg>,
    /// Sender address to the person's choice.
    pub rules: BTreeMap<String, Rule>,
    /// Sender address to the inbox group the person chose.
    pub kinds: BTreeMap<String, Kind>,
    /// Messages opened in this app. Gmail itself is not changed.
    pub opened: HashSet<u32>,
    /// Messages the person marked as needing no reply.
    pub settled: HashSet<u32>,
    /// Single messages that the person set aside. Others from the same sender stay.
    pub aside: HashSet<u32>,
    /// Flags set or taken off in this app. They win over those in the mailbox.
    pub flags: BTreeMap<u32, bool>,
    /// What the person moved out of the inbox, newest first, so that it can be put back.
    pub removed: Vec<Removed>,
    pub events: Vec<Event>,
    /// Events the person took off the calendar.
    pub dropped: HashSet<String>,
    pub known: HashSet<String>,
    pub answered: HashSet<String>,
    /// People this account wrote to, by address.
    pub people: BTreeMap<String, Person>,
    /// Names of everybody on the mail in the inbox, by address.
    pub names: BTreeMap<String, String>,
    pub sent_validity: Option<u32>,
    pub sent_uid: u32,
    pub synced: i64,
    /// Which version of the first-lines code made the excerpts.
    pub excerpts: u32,
    /// Bills, receipts and transfers were read up to this message. It has the name of the version that began to read them in a new way, so that they are read again once.
    #[serde(rename = "ledger34")]
    pub ledger: u32,
}

/// Reads a file of the app. One that is damaged is set aside, so that nothing is written over it, and the copy from the last start takes its place.
pub fn read<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
    let raw = match std::fs::read(path) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return T::default(),
        Err(_) => vec![],
    };
    if let Ok(v) = serde_json::from_slice(&raw) {
        return v;
    }
    set_aside(path);
    let good = path.with_extension("good");
    let Some((raw, v)) = std::fs::read(good).ok().and_then(|b| serde_json::from_slice(&b).ok().map(|v| (b, v))) else { return T::default() };
    std::fs::write(path, raw).ok();
    v
}

/// Gives a damaged file another name.
pub fn set_aside(path: &Path) {
    let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    std::fs::rename(path, path.with_extension(format!("damaged-{at}"))).ok();
}

/// Keeps a copy of a file that can be read, for the case that it is damaged later.
pub fn secure(path: &Path) {
    if std::fs::read(path).is_ok_and(|b| serde_json::from_slice::<serde::de::IgnoredAny>(&b).is_ok()) {
        let (new, good) = (path.with_extension("good-new"), path.with_extension("good"));
        if std::fs::copy(path, &new).is_ok() {
            std::fs::rename(new, good).ok();
        }
    }
}

/// What the person made in an account. It stays when the account is removed, and comes back with it.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Left {
    /// Events the person wrote, when no other account was there to have them.
    pub events: Vec<Event>,
    pub accounts: BTreeMap<String, Own>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Own {
    pub nick: String,
    pub alias: String,
    pub signature: String,
    pub rules: BTreeMap<String, Rule>,
    pub kinds: BTreeMap<String, Kind>,
}

impl Left {
    /// Takes what is the person's own out of an account. The events are for `events`, or for another account.
    pub fn take(&mut self, s: &State) {
        self.accounts.insert(s.user.to_lowercase(), Own { nick: s.nick.clone(), alias: s.alias.clone(), signature: s.signature.clone(), rules: s.rules.clone(), kinds: s.kinds.clone() });
    }

    /// Gives it back to an account that is added.
    pub fn give(&mut self, s: &mut State) {
        s.events.append(&mut self.events);
        if let Some(o) = self.accounts.remove(&s.user.to_lowercase()) {
            (s.nick, s.alias, s.signature, s.rules, s.kinds) = (o.nick, o.alias, o.signature, o.rules, o.kinds);
        }
    }
}

/// Somebody this account wrote to.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Person {
    pub name: String,
    pub sent: u32,
    pub last: i64,
}

/// A message that left the inbox by a choice, and the choices for its sender before that.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Removed {
    pub uid: u32,
    pub at: i64,
    pub rule: Option<Rule>,
    pub kind: Option<Kind>,
}

#[derive(Debug, Serialize)]
pub struct Row<'a> {
    #[serde(flatten)]
    pub place: Place,
    pub uid: u32,
    pub name: &'a str,
    pub addr: &'a str,
    pub subject: &'a str,
    pub excerpt: &'a str,
    pub date: i64,
    pub unread: bool,
    pub rule: Option<Rule>,
    pub kind: Kind,
    pub chosen: Option<Kind>,
    pub settled: bool,
    pub flagged: bool,
    pub files: &'a [crate::filter::Attached],
    pub with: &'a [String],
    pub cc: bool,
    pub invite: bool,
}

impl State {
    pub fn load(path: &Path) -> State {
        read(path)
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        let new = path.with_extension("new");
        std::fs::write(&new, serde_json::to_vec(self).map_err(|e| e.to_string())?).and_then(|_| std::fs::rename(&new, path)).map_err(|e| format!("Could not save: {e}"))
    }

    pub fn place(&self, m: &Msg, now: i64) -> Place {
        let addr = m.addr.to_lowercase();
        let known = self.knows(&addr);
        let m = Msg { answered: m.answered || self.settled.contains(&m.uid) || self.answered.contains(&m.id), ..m.clone() };
        let to = place(&m, self.rules.get(&addr).copied(), known, now);
        if self.aside.contains(&m.uid) && !matches!(to, Place::Aside(_)) { Place::Aside("You set this message aside") } else { to }
    }

    fn knows(&self, addr: &str) -> bool {
        addr != self.user.to_lowercase() && self.known.contains(addr)
    }

    pub fn rows(&self, now: i64) -> Vec<Row<'_>> {
        self.messages
            .iter()
            .map(|m| Row {
                place: self.place(m, now),
                uid: m.uid,
                name: &m.name,
                addr: &m.addr,
                subject: &m.subject,
                excerpt: &m.excerpt,
                date: m.date,
                unread: m.unread && !self.opened.contains(&m.uid),
                rule: self.rules.get(&m.addr.to_lowercase()).copied(),
                kind: self.kinds.get(&m.addr.to_lowercase()).copied().unwrap_or_else(|| kind(m, self.knows(&m.addr.to_lowercase()))),
                chosen: self.kinds.get(&m.addr.to_lowercase()).copied(),
                settled: self.settled.contains(&m.uid),
                flagged: self.flags.get(&m.uid).copied().unwrap_or(m.flagged),
                files: &m.files,
                with: &m.with,
                cc: m.cc,
                invite: m.invite,
            })
            .collect()
    }

    /// What the calendar shows. Mail from a hidden sender adds nothing.
    pub fn calendar(&self, now: i64) -> Vec<Event> {
        let ok = |e: &&Event| !e.cancelled && !self.dropped.contains(&e.id) && !self.dropped.contains(&e.of) && self.rules.get(&e.addr) != Some(&Rule::Hide);
        let all: Vec<&Event> = self.events.iter().filter(ok).collect();
        let today = chrono::DateTime::from_timestamp(now, 0).map(|d| d.with_timezone(&chrono::Local).date_naive()).unwrap_or_default();
        let next: Vec<Event> = crate::bills::expect(&all, today).into_iter().filter(|e| ok(&e)).collect();
        let twin = |e: &Event| crate::bills::told_twice(e, &all);
        // A meeting of a series that was moved or cancelled does not take place at its old time.
        let gone = |e: &Event| self.events.iter().filter(|x| !x.of.is_empty() && x.of == e.id).map(|x| x.was.clone()).collect::<Vec<_>>();
        all.iter().filter(|e| !twin(e)).map(|e| (*e).clone()).map(|mut e| { if !e.rule.is_empty() { e.skip.extend(gone(&e)); } e }).chain(next).collect()
    }

    /// The person's choice for a sender.
    pub fn choose(&mut self, addr: &str, rule: Option<Rule>, kind: Option<Kind>, now: i64) {
        let addr = addr.to_lowercase();
        let (rule_was, kind_was) = (self.rules.get(&addr).copied(), self.kinds.get(&addr).copied());
        let mine: Vec<&Msg> = self.messages.iter().filter(|m| m.addr.to_lowercase() == addr).collect();
        if rule == Some(Rule::Hide) {
            let gone: Vec<Removed> = mine.iter().filter(|m| !matches!(self.place(m, now), Place::Aside(_))).map(|m| Removed { uid: m.uid, at: now, rule: rule_was, kind: kind_was }).collect();
            self.removed.splice(0..0, gone);
            self.removed.truncate(20);
        } else {
            let back: HashSet<u32> = mine.iter().map(|m| m.uid).collect();
            self.aside.retain(|u| !back.contains(u));
            self.removed.retain(|r| !back.contains(&r.uid));
        }
        match rule {
            Some(r) => self.rules.insert(addr.clone(), r),
            None => self.rules.remove(&addr),
        };
        match kind {
            Some(k) => self.kinds.insert(addr, k),
            None => self.kinds.remove(&addr),
        };
    }

    /// Sets single messages aside, or puts them back.
    pub fn lay_aside(&mut self, uids: &[u32], on: bool, now: i64) {
        for &uid in uids {
            if !on {
                self.aside.remove(&uid);
                self.removed.retain(|r| r.uid != uid);
                continue;
            }
            let Some(m) = self.messages.iter().find(|m| m.uid == uid) else { continue };
            let addr = m.addr.to_lowercase();
            if !matches!(self.place(m, now), Place::Aside(_)) {
                self.removed.insert(0, Removed { uid, at: now, rule: self.rules.get(&addr).copied(), kind: self.kinds.get(&addr).copied() });
            }
            self.aside.insert(uid);
        }
        self.removed.truncate(20);
    }

    /// Unread messages that are worth a number on the app icon.
    pub fn unread(&self, now: i64) -> i64 {
        self.to_read(now).len() as i64
    }

    pub fn to_read(&self, now: i64) -> Vec<Row<'_>> {
        self.rows(now).into_iter().filter(|r| r.unread && !matches!(r.place, Place::Aside(_))).collect()
    }

    /// Messages to read that came after `was`. The first reading of a mailbox is not news, and neither is old mail moved back to the inbox.
    pub fn news(&self, was: &State, now: i64) -> Vec<Row<'_>> {
        let Some(last) = was.messages.iter().map(|m| m.uid).max().filter(|_| was.validity == self.validity) else { return vec![] };
        let own = |a: &str| [&self.user, &self.alias].iter().any(|u| u.eq_ignore_ascii_case(a));
        self.to_read(now).into_iter().filter(|r| r.uid > last && r.date > now - 2 * 86400 && !own(r.addr)).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_only_about_new_mail_worth_reading() {
        let m = |uid, addr: &str, unread, unsubscribe| Msg { uid, addr: addr.into(), unread, unsubscribe, date: 1_000_000, ..Default::default() };
        let st = |messages| State { user: "me@x.org".into(), validity: Some(3), messages, ..Default::default() };
        let was = st(vec![m(1, "ann@x.org", true, false)]);
        let new = st(vec![m(1, "ann@x.org", true, false), m(2, "bo@x.org", true, false), m(3, "bo@x.org", false, false), m(4, "shop@x.org", true, true), m(5, "ME@x.org", true, false)]);
        let uids = |a: &State, b: &State, now| a.news(b, now).iter().map(|r| r.uid).collect::<Vec<_>>();
        assert_eq!(uids(&new, &was, 1_000_100), [2]);
        assert!(uids(&new, &new, 1_000_100).is_empty() && uids(&new, &st(vec![]), 1_000_100).is_empty());
        assert!(uids(&new, &was, 1_000_000 + 3 * 86400).is_empty());
        assert!(uids(&new, &State { validity: Some(4), ..was.clone() }, 1_000_100).is_empty());
    }

    #[test]
    fn sets_one_message_aside_and_back() {
        let m = |uid| Msg { uid, addr: "ann@x.org".into(), unread: true, ..Default::default() };
        let mut s = State { messages: vec![m(1), m(2)], ..Default::default() };
        s.lay_aside(&[1, 9], true, 5);
        assert!(s.unread(5) == 1 && s.removed.len() == 1 && s.aside.len() == 1);
        s.lay_aside(&[1], false, 5);
        assert!(s.unread(5) == 2 && s.removed.is_empty());
        s.lay_aside(&[1], true, 5);
        s.choose("ann@x.org", Some(Rule::Show), None, 5);
        assert!(s.unread(5) == 2 && s.aside.is_empty());
    }

    #[test]
    fn only_wanted_mail_is_counted() {
        let m = |uid, addr: &str, unsubscribe| Msg { uid, addr: addr.into(), unsubscribe, unread: true, ..Default::default() };
        let mut s = State { messages: vec![m(1, "Ann@x.org", false), m(2, "shop@x.org", true), m(3, "bob@x.org", false)], ..Default::default() };
        assert_eq!(s.unread(0), 2);
        s.opened.insert(3);
        assert_eq!(s.unread(0), 1);
        s.rules.insert("ann@x.org".into(), Rule::Hide);
        assert_eq!(s.unread(0), 0);
        s.rules.insert("shop@x.org".into(), Rule::Show);
        assert_eq!(s.unread(0), 1);
    }

    #[test]
    fn a_settled_message_needs_no_reply() {
        let m = Msg { uid: 1, addr: "ann@x.org".into(), subject: "Could you look?".into(), direct: true, ..Default::default() };
        let mut s = State { messages: vec![m.clone(), Msg { uid: 2, ..m }], ..Default::default() };
        s.settled.insert(1);
        let got: Vec<_> = s.rows(0).iter().map(|r| r.place).collect();
        assert_eq!(got, [Place::Notice, Place::Reply], "only this message, not the sender");
    }

    #[test]
    fn a_removed_sender_can_be_put_back() {
        let m = |uid, addr: &str| Msg { uid, addr: addr.into(), ..Default::default() };
        let mut s = State { messages: (1..=25).map(|u| m(u, "ann@x.org")).chain([m(30, "bob@x.org")]).collect(), ..Default::default() };
        s.choose("Ann@x.org", None, Some(Kind::Travel), 5);
        s.choose("Ann@x.org", Some(Rule::Hide), None, 9);
        assert_eq!((s.removed.len(), s.removed[0].kind), (20, Some(Kind::Travel)));
        s.choose("bob@x.org", Some(Rule::Hide), None, 10);
        assert_eq!((s.removed.len(), s.removed[0].uid), (20, 30));
        let r = s.removed[1].clone();
        s.choose("ann@x.org", r.rule, r.kind, 11);
        assert!(s.removed.len() == 1 && s.kinds["ann@x.org"] == Kind::Travel && s.rules.get("ann@x.org").is_none());
    }

    #[test]
    fn a_damaged_file_is_not_lost() {
        let dir = std::env::temp_dir().join(format!("rm-damaged-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("mail.json");
        State { user: "me@x.org".into(), nick: "Me".into(), ..Default::default() }.save(&p).unwrap();
        secure(&p);
        std::fs::write(&p, b"{\"user\":\"me@x.o").unwrap();
        secure(&p);
        assert_eq!(State::load(&p).nick, "Me");
        assert_eq!(State::load(&p).nick, "Me");
        assert!(std::fs::read_dir(&dir).unwrap().flatten().any(|f| f.file_name().to_string_lossy().contains("damaged") && std::fs::read(f.path()).unwrap() == b"{\"user\":\"me@x.o"));
        assert_eq!(State::load(&dir.join("none.json")).user, "");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_removed_account_comes_back_with_what_was_made_in_it() {
        let mut s = State { user: "Me@x.org".into(), signature: "Me".into(), ..Default::default() };
        s.rules.insert("a@x.org".into(), Rule::Hide);
        let mut l = Left { events: vec![Event { title: "Own".into(), ..Default::default() }], ..Default::default() };
        l.take(&s);
        let mut other = State { user: "b@x.org".into(), ..Default::default() };
        l.clone().give(&mut other);
        assert!(other.rules.is_empty() && other.signature.is_empty() && other.events.len() == 1);
        let mut again = State { user: "me@x.org".into(), ..Default::default() };
        l.give(&mut again);
        assert!(again.rules == s.rules && again.signature == "Me" && again.events.len() == 1 && l.accounts.is_empty() && l.events.is_empty());
    }

    #[test]
    fn survives_a_restart() {
        let p = std::env::temp_dir().join(format!("rm-state-{}.json", std::process::id()));
        let mut s = State { user: "me@x.org".into(), ..Default::default() };
        s.rules.insert("a@x.org".into(), Rule::Hide);
        s.save(&p).unwrap();
        assert_eq!(State::load(&p).rules, s.rules);
        std::fs::remove_file(p).unwrap();
    }
}
