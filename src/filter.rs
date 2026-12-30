//! Decides which messages belong in the inbox. Works on headers only, on this computer.
use serde::{Deserialize, Serialize};

/// A file that came with a message, and its sort, such as "PDF".
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Attached {
    pub name: String,
    pub kind: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Msg {
    pub uid: u32,
    pub id: String,
    pub name: String,
    pub addr: String,
    pub subject: String,
    /// Seconds since 1970.
    pub date: i64,
    pub unread: bool,
    pub answered: bool,
    /// Addressed to the account itself, not only through a list or a blind copy.
    pub direct: bool,
    /// The account only gets a copy: it is under Cc and not under To.
    #[serde(default)]
    pub cc: bool,
    /// Gmail's own tab: "promotions", "social" or "forums".
    pub tab: Option<String>,
    pub unsubscribe: bool,
    pub bulk: bool,
    pub reply: bool,
    pub excerpt: String,
    /// Flagged in the mailbox itself.
    #[serde(default)]
    pub flagged: bool,
    /// The attached files, without the pictures inside the text.
    #[serde(default)]
    pub files: Vec<Attached>,
    /// Who else got it, without the account itself.
    #[serde(default)]
    pub with: Vec<String>,
    /// It carries a calendar invitation.
    #[serde(default)]
    pub invite: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "place", content = "reason", rename_all = "lowercase")]
pub enum Place {
    Reply,
    Notice,
    Aside(&'static str),
}
use Place::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Rule {
    Show,
    Hide,
}

/// Where a message sits in the inbox.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    People,
    Research,
    Travel,
    Transfers,
    Bills,
    Parcels,
    Security,
    Home,
    Other,
}

const RESEARCH: &[&str] = &[
    "manuscript", "your submission", "your abstract", "your proposal", "invitation to review", "review invitation", "reviewer invitation",
    "review request", "request to review", "decision on", "major revision", "minor revision", "proofs of your", "审稿", "稿件", "投稿", "返修", "査読", "심사",
];
/// Wording of mass invitations, which often use the same words as real journal mail.
const SOLICITING: &[&str] = &["call for", "submit your", "special issue", "publish your", "publish with", "征稿"];
const CODE: &[&str] = &["verification code", "security code", "sign-in code", "login code", "one-time", "passcode", "verify your", "confirm your email", "验证码", "验证您的", "認証コード", "인증번호"];
const SECURITY: &[&str] = &["security alert", "new sign-in", "new sign in", "new login", "sign in alert", "suspicious", "added to your account", "password was", "password has", "password reset", "reset your password", "安全提醒", "安全警报"];
const TRIP_NOW: &[&str] = &["boarding", "check in for", "check-in for", "time to check in", "seat change", "gate change", "travel advisory", "登机", "值机"];
const TRIP: &[&str] = &["booking confirmation", "reservation confirmed", "reservation confirmation", "your reservation", "itinerary", "your flight", "flight cancel", "flight delay", "航班", "行程", "预订确认"];
const RECEIPT: &[&str] = &["receipt", "trip with uber", "order confirm", "your order", "order has been received", "收据", "領収書"];
const TRANSFER: &[&str] = &["e-transfer", "etransfer", "you've received $", "sent you $", "money transfer", "wire transfer", "转账", "汇款", "到账", "振込", "송금"];
const PARCEL: &[&str] = &["package", "parcel", "shipment", "has shipped", "out for delivery", "delivered", "delivery update", "tracking number", "快递", "包裹", "配達"];
const HOME: &[&str] = &["residents", "elevator", "property management", "garbage chute", "tenant", "landlord", "your lease", "your building", "物业"];
const POLICY: &[&str] = &["privacy notice", "privacy policy", "privacy statement", "terms of service", "terms of use", "user agreement", "隐私政策", "服务条款"];
/// Publishers, manuscript systems and research services.
const SCHOLARLY: &[&str] = &[
    "wiley.", "elsevier.", "sciencedirect.", "springer", "nature.com", "agu.org", "copernicus.org", "egu.eu", "editorialmanager.", "manuscriptcentral.", "scholarone.", "ejournalsubmission.", "orcid.org", "mdpi.",
    "ieee.org", "acm.org", "acs.org", "rsc.org", "aaas.org", "sciencemag.org", "tandfonline.", "taylorandfrancis.", "oup.com", "cambridge.org", "frontiersin.", "arxiv.org", "zenodo.org", "zotero.org", "overleaf.", "researchgate.",
];
const ACCOUNT: &[&str] = &[
    "invoice", "payment due", "payment failed", "payment declined", "bill is ready", "your bill", "refund", "important information", "important notice",
    "will expire", "has expired", "e-billing", "账单", "退款", "到期", "福利即将结束",
];
const ASKS: &[&str] = &["?", "？", "could you", "can you", "would you", "let me know", "please", "能否", "可否", "麻烦", "请问", "请你", "请您", "请帮", "请回复", "请确认", "お願い", "부탁"];
/// Notices to a whole school or department. Nobody waits for an answer.
const EVERYONE: &[&str] = &["各位老师", "各位同学", "各位同事", "全体师生", "全体教职工", "关于举办", "关于开展", "的通知"];
const DAY: i64 = 86_400;

fn has(text: &str, words: &[&str]) -> bool {
    words.iter().any(|w| text.contains(w))
}

fn security(s: &str) -> bool {
    has(s, SECURITY) || s.contains("new") && has(s, &["sign in", "sign-in", "login"])
}

/// An address that no person writes from.
pub fn automatic(addr: &str) -> bool {
    let local: String = addr.split('@').next().unwrap_or("").to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect();
    has(&local, &["noreply", "norply", "donotreply", "notification", "newsletter", "mailer", "alerts"])
}

/// A shared address such as info@ or uber@uber.com. Useful mail may come from it, but nobody waits for a reply.
fn role(addr: &str) -> bool {
    let addr = addr.to_lowercase();
    let (local, domain) = addr.split_once('@').unwrap_or((&addr, ""));
    const ROLES: &[&str] = &["info", "hello", "orders", "order", "notify", "catch", "contact", "team", "news", "service", "services", "communications", "billing", "account", "accounts", "marketing", "surveys"];
    automatic(&addr) || ROLES.contains(&local) || domain.split('.').any(|d| d == local)
}

/// The inbox group of a message that is shown.
pub fn kind(m: &Msg, known: bool) -> Kind {
    let (s, addr) = (m.subject.to_lowercase(), m.addr.to_lowercase());
    let domain = addr.split('@').nth(1).unwrap_or("");
    let person = !role(&addr) && !m.unsubscribe && !m.bulk;
    if person && (known || m.reply) {
        Kind::People
    } else if has(&s, RESEARCH) && !has(&s, SOLICITING) {
        Kind::Research
    } else if has(&s, TRANSFER) {
        Kind::Transfers
    } else if has(&s, CODE) || security(&s) {
        Kind::Security
    } else if has(&m.excerpt.to_lowercase(), &["security incident", "data breach", "unauthorized access"]) {
        Kind::Security
    } else if has(domain, SCHOLARLY) {
        Kind::Research
    } else if has(&s, TRIP) || has(&s, TRIP_NOW) {
        Kind::Travel
    } else if has(&s, PARCEL) {
        Kind::Parcels
    } else if has(&s, HOME) || domain.contains("condo") {
        Kind::Home
    } else if has(&s, ACCOUNT) {
        Kind::Bills
    } else if person {
        Kind::People
    } else {
        Kind::Other
    }
}

/// `known` tells whether the account has written to this sender. `now` is in seconds since 1970.
pub fn place(m: &Msg, rule: Option<Rule>, known: bool, now: i64) -> Place {
    let auto = automatic(&m.addr);
    let person = !role(&m.addr) && !m.unsubscribe && !m.bulk;
    let inbox = || {
        let text = format!("{} {}", m.subject, m.excerpt).to_lowercase();
        if person && m.direct && !m.answered && has(&text, ASKS) && !has(&text, EVERYONE) { Reply } else { Notice }
    };
    match rule {
        Some(Rule::Show) => return inbox(),
        Some(Rule::Hide) => return Aside("You chose to hide this sender"),
        None => {}
    }
    let s = m.subject.to_lowercase();
    if person && (known || m.reply) || has(&s, RESEARCH) && !has(&s, SOLICITING) {
        return inbox();
    }
    match m.tab.as_deref() {
        Some("promotions") => return Aside("Promotion"),
        Some("social") => return Aside("Social network"),
        Some("forums") => return Aside("Mailing list"),
        _ => {}
    }
    let age = now - m.date;
    if has(&s, CODE) {
        return if age > DAY { Aside("Old sign-in code") } else { Notice };
    }
    if security(&s) {
        return Notice;
    }
    if has(&s, TRIP_NOW) {
        return if age > 2 * DAY { Aside("Past trip update") } else { Notice };
    }
    if has(&s, TRIP) {
        return Notice;
    }
    if m.addr.to_lowercase().starts_with("calendar-notification@") {
        return Aside("Calendar reminder");
    }
    if has(&s, TRANSFER) || has(&s, PARCEL) && !m.unsubscribe {
        return Notice;
    }
    if has(&s, POLICY) {
        return Aside("Policy update");
    }
    if has(&s, ACCOUNT) && !s.contains("收据") {
        return Notice;
    }
    if has(&s, RECEIPT) || m.name.to_lowercase().contains("receipt") {
        return Aside("Receipt");
    }
    if m.unsubscribe {
        return Aside("Subscription");
    }
    if m.bulk {
        return Aside("Mailing list");
    }
    if auto {
        return Aside("Automatic sender");
    }
    if has(&m.addr.to_lowercase(), &["survey", "feedback"]) {
        return Aside("Survey");
    }
    inbox()
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_800_000_000;

    fn m(addr: &str, subject: &str) -> Msg {
        Msg { addr: addr.into(), subject: subject.into(), date: NOW - 3600, direct: true, ..Default::default() }
    }
    fn sub(addr: &str, subject: &str) -> Msg {
        Msg { unsubscribe: true, ..m(addr, subject) }
    }
    fn tab(t: &str, x: Msg) -> Msg {
        Msg { tab: Some(t.into()), ..x }
    }
    fn go(x: &Msg) -> Place {
        place(x, None, false, NOW)
    }

    #[test]
    fn noise_is_set_aside() {
        for x in [
            sub("hello@learning.example", "The last reminder from us"),
            sub("updates-noreply@network.example", "Someone recently posted"),
            sub("no-reply@music.example", "Last chance on your offer"),
            m("notification@priority.social.example", "See what 8 others shared"),
            m("noreply@chat.example", "You missed messages"),
            m("guestsurveys@feedback-hotel.example", "Tell us about your stay"),
            m("calendar-notification@google.com", "Notification: Lab meeting @ Tue 10am"),
            m("noreply@ride.example", "Your Monday morning trip with Uber"),
            m("noreply@sim.example", "您来自 GigSky 的收据 #1"),
            tab("promotions", m("hello@shop.example", "Book your New Year's stay")),
            tab("social", m("a@social.example", "New follower")),
        ] {
            assert!(matches!(go(&x), Aside(_)), "{}", x.subject);
        }
    }

    #[test]
    fn useful_automatic_mail_stays() {
        for x in [
            sub("communications@info.airline.example", "Seat change for trip to Denver"),
            sub("communications@info.airline.example", "Travel advisory — Halifax"),
            m("noreply@airline.example", "Booking Confirmation ABC123"),
            m("noreply@code.example", "[Code] Please verify your device"),
            m("notify@payments.example", "Interac e-Transfer: You've received $1.00"),
            sub("phone@e.phone.example", "Important information about your account"),
            m("No-Rply@power.example", "Important Notice: We're Moving to E-Billing"),
            m("noreply@google.example", "Sam，您的会员资格已到期"),
            m("notify@building.example", "Holiday hours of the office"),
            sub("noreply@journal.example", "Invitation to review for a journal"),
            tab("promotions", sub("em@journal.example", "Decision on your manuscript")),
        ] {
            assert_eq!(go(&x), Notice, "{}", x.subject);
        }
    }

    #[test]
    fn inbox_mail_is_grouped() {
        use Kind::*;
        for (x, k) in [
            (m("ann@uni.example", "Lunch?"), People),
            (m("noreply@journal.example", "Decision on your manuscript"), Research),
            (sub("e-service2@email2.wiley.com", "Query limit reached"), Research),
            (sub("communications@info.airline.example", "Your flight is now boarding"), Travel),
            (m("no-reply@ride.example", "Reservation confirmed for Friday"), Travel),
            (m("notify@payments.example", "Interac e-Transfer: You've received $1.00"), Transfers),
            (m("notifications@phone.example", "Sam, your bill is ready"), Bills),
            (m("noreply@google.example", "您的“Google One”订阅福利即将结束"), Bills),
            (m("tracking@parcel.example", "Your package is out for delivery"), Parcels),
            (m("info@points.example", "Alert: New Points sign in"), Security),
            (m("notify@condocontrol.example", "Yoga Room Closure"), Home),
            (m("uber@uber.com", "Something else"), Other),
        ] {
            assert_eq!(kind(&x, false), k, "{}", x.subject);
        }
        assert_eq!(place(&Msg { excerpt: "Is this you? Please check.".into(), ..m("info@points.example", "Alert: New Points sign in") }, None, false, NOW), Notice);
        assert_eq!(go(&m("uber@uber.com", "We’ve updated our Privacy Notices")), Aside("Policy update"));
        assert_eq!(go(&m("orders@shop.example", "Your shop.example order has been received")), Aside("Receipt"));
    }

    #[test]
    fn short_lived_mail_leaves_the_inbox() {
        let old = |x: Msg| Msg { date: NOW - 3 * DAY, ..x };
        assert_eq!(go(&old(m("noreply@code.example", "Please verify your device"))), Aside("Old sign-in code"));
        assert_eq!(go(&old(sub("c@airline.example", "Your flight is now boarding"))), Aside("Past trip update"));
        assert_eq!(go(&old(sub("c@airline.example", "Check in for your trip to Halifax"))), Aside("Past trip update"));
    }

    #[test]
    fn mass_invitations_are_not_journal_mail() {
        assert_eq!(go(&sub("editor@pub.example", "Submit your manuscript to our special issue")), Aside("Subscription"));
    }

    #[test]
    fn people_come_first() {
        let ann = m("ann@uni.example", "Could you check the draft?");
        assert_eq!(go(&ann), Reply);
        assert_eq!(place(&Msg { answered: true, ..ann.clone() }, None, true, NOW), Notice);
        assert_eq!(place(&tab("promotions", ann.clone()), None, true, NOW), Reply);
        // Whoever only gets a copy is not asked, even when the words ask something.
        assert_eq!(go(&Msg { direct: false, cc: true, ..ann.clone() }), Notice);
        assert_eq!(go(&m("ann@uni.example", "Seminar on Thursday")), Notice);
        assert_eq!(go(&m("li@uni.edu.cn", "论文初稿，能否周四前看一下")), Reply);
        assert_eq!(go(&m("office@uni.edu.cn", "关于举办学术讲座的通知，请各位老师同学参加，请您准时")), Notice);
    }

    #[test]
    fn a_persons_choice_wins() {
        let shop = tab("promotions", sub("hello@shop.example", "Sale"));
        assert_eq!(place(&shop, Some(Rule::Show), false, NOW), Notice);
        assert!(matches!(place(&m("ann@uni.example", "Hi?"), Some(Rule::Hide), true, NOW), Aside(_)));
    }
}
