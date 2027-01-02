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
    Codes,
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
    "review request", "request to review", "decision on", "major revision", "minor revision", "proofs of your", "accepted for publication", "article has been accepted", "paper has been accepted", "your proofs", "proofs are ready", "proof is ready", "page proofs", "article proofs",
    "review is due", "review due", "your review is", "your review of the", "your review of paper", "your review report", "your review assignment", "overdue review", "revision is due", "revision due", "co-authorship", "coauthorship", "listed as a co-author", "listed as co-author", "contribution to the manuscript", "verify your contribution", "confirm your contribution", "confirm your co-author", "verify your co-author", "录用", "校样", "审稿", "稿件", "投稿", "返修", "査読", "심사",
];
/// Wording of mass invitations, which often use the same words as real journal mail.
const SOLICITING: &[&str] = &["call for", "submit your", "special issue", "publish your", "publish with", "征稿"];
/// Said of the review of a stay or a purchase, and not of a paper.
const SHOPPING: &[&str] = &["your stay", "your order", "your purchase", "your visit", "your trip", "your recent", "your experience", "your review matters", "your review is important", "your review helps", "write your review", "write a review", "leave a review", "performance review", "your host"];
/// Who writes of the reviews of stays, trips and purchases.
const TRADE: &[&str] = &["airbnb.", "booking.com", "expedia.", "vrbo.", "hotels.com", "agoda.", "tripadvisor.", "trip.com", "yelp.", "uber.", "amazon.", "ebay.", "etsy.", "trustpilot."];
/// Services that hold meetings.
const HOSTS: &[&str] = &["zoom.us", "zoom.com", "webex.com", "teams.microsoft.com", "gotomeeting.com", "meeting.tencent.com"];
/// Systems in which papers are submitted and reviewed. What they send is about a paper.
const SYSTEMS: &[&str] = &["easychair.", "openreview.net", "hotcrp.", "msr-cmt.", "cmt3.", "softconf.", "confex.", "editorialmanager.", "manuscriptcentral.", "scholarone.", "ejournalsubmission."];
/// Words that stand for a code to sign in with, and as often for that of a meeting or a booking.
const LOOSE: &[&str] = &["passcode", "access code", "confirmation code"];
/// Said of what one goes into with a code.
const ENTRY: &[&str] = &["meeting", "conference", "class", "building", "door", "dataset", "database"];
/// Offers, also when they come with a link to a webinar.
const OFFER: &[&str] = &["% off", "discount", "coupon", "free trial", "special offer", "limited time", "on sale", "upgrade now", "buy now", "pricing", "demo", "优惠", "促销"];
/// What the makers of a system tell all of its users.
const CIRCULAR: &[&str] = &["newsletter", "call for", "征稿", "what's new", "what’s new", "new features", "product update", "webinar", "tips for", "survey", "submit your next", "your next paper", "your next submission"];
const MEETING: &[&str] = &["zoom", "webinar", "meeting id", "meeting link", "join the meeting", "join meeting", "seminar", "lecture", "colloquium", "workshop", "webex", "microsoft teams", "dial-in", "dial in", "腾讯会议", "会议号", "讲座"];
const BOOKING: &[&str] = &["booking", "reservation", "flight", "hotel", "itinerary"];
const CODE: &[&str] = &["verification code", "security code", "sign-in code", "login code", "one-time code", "one-time pass", "one-time pin", "one-time link", "passcode", "access code", "confirmation code", "authentication code", "verification pin", "verify your email", "verify your device", "verify your identity", "verify your account", "verify your login", "verify your sign", "verify your phone", "verify your new", "confirm your email", "验证码", "校验码", "动态码", "验证您的", "認証コード", "인증번호"];
/// Said next to a code when the subject does not call it one, as in "Do not share: 1234".
const SECRET: &[&str] = &["do not share", "don't share", "don’t share", "请勿分享", "请勿泄露", "请勿转发", "切勿分享", "切勿泄露"];
const SECURITY: &[&str] = &["security alert", "new sign-in", "new sign in", "new login", "sign in alert", "suspicious", "added to your account", "password was", "password has", "password reset", "reset your password", "安全提醒", "安全警报", "登录提醒", "登录通知", "登录安全", "新设备登录", "异地登录", "异常登录", "账号安全", "帐号安全", "账户安全", "重置密码", "密码重置", "密码已"];
/// The mail service itself writes from here: on signing in, on the account, and to welcome its new users.
const SERVICE: &[&str] = &["service.netease.com"];
const TRIP_NOW: &[&str] = &["boarding", "check in for", "check-in for", "time to check in", "seat change", "gate change", "travel advisory", "登机", "值机"];
const TRIP: &[&str] = &["booking confirmation", "reservation confirmed", "reservation confirmation", "your reservation", "itinerary", "your flight", "flight cancel", "flight delay", "航班", "行程", "预订确认"];
const RECEIPT: &[&str] = &["receipt", "trip with uber", "order confirm", "your order", "order has been received", "收据", "領収書"];
const TRANSFER: &[&str] = &["e-transfer", "etransfer", "you've received $", "sent you $", "money transfer", "wire transfer", "转账", "汇款", "到账", "振込", "송금"];
const PARCEL: &[&str] = &["package", "parcel", "shipment", "has shipped", "out for delivery", "delivered", "delivery update", "tracking number", "快递", "包裹", "配達"];
/// Other things that are called a package.
const NOT_PARCEL: &[&str] = &["r package", "python package", "julia package", "matlab package", "latex package", "software package", "data package", "work package", "package for r", "package manager", "compensation package", "benefits package", "delivered a"];
/// What the systems of journals say about a paper or a review of the person.
const JOURNAL: &[&str] = &["your article", "your paper", "your manuscript", "has been accepted", "proof", "review", "revision", "manuscript", "submission", "co-author", "contribution", "production"];
const HOME: &[&str] = &["residents", "elevator", "property management", "garbage chute", "tenant", "landlord", "your lease", "your building", "物业"];
const POLICY: &[&str] = &["privacy notice", "privacy policy", "privacy statement", "terms of service", "terms of use", "user agreement", "隐私政策", "服务条款"];
/// Publishers, manuscript systems and research services.
const SCHOLARLY: &[&str] = &[
    "wiley.", "elsevier.", "sciencedirect.", "springer", "nature.com", "agu.org", "copernicus.org", "egu.eu", "editorialmanager.", "manuscriptcentral.", "scholarone.", "ejournalsubmission.", "orcid.org", "mdpi.",
    "ieee.org", "acm.org", "acs.org", "rsc.org", "aaas.org", "sciencemag.org", "tandfonline.", "taylorandfrancis.", "oup.com", "cambridge.org", "frontiersin.", "arxiv.org", "zenodo.org", "zotero.org", "overleaf.", "researchgate.",
];
const ACCOUNT: &[&str] = &[
    "invoice", "payment due", "payment failed", "payment declined", "bill is ready", "your bill", "refund", "important information", "important notice",
    "statement is ready", "statement is available", "statement is now", "statement available", "statement ready", "your statement", "new statement", "estatement", "e-statement", "account statement", "card statement", "monthly statement", "bank statement", "minimum payment", "payment is due", "payment reminder", "对账单",
    "will expire", "has expired", "e-billing", "账单", "退款", "到期", "福利即将结束",
];
const ASKS: &[&str] = &["?", "？", "could you", "can you", "would you", "let me know", "please", "能否", "可否", "麻烦", "请问", "请你", "请您", "请帮", "请回复", "请确认", "お願い", "부탁"];
/// Notices to a whole school or department. Nobody waits for an answer.
const EVERYONE: &[&str] = &["各位老师", "各位同学", "各位同事", "全体师生", "全体教职工", "关于举办", "关于开展", "的通知"];
const DAY: i64 = 86_400;

fn has(text: &str, words: &[&str]) -> bool {
    words.iter().any(|w| text.contains(w))
}

/// The words for a code to sign in with. What a meeting or a booking calls its code is none.
fn coded(s: &str, all: &str) -> bool {
    let other = has(all, MEETING) || has(all, BOOKING) || has(all, ENTRY);
    CODE.iter().any(|w| s.contains(w) && !(other && LOOSE.contains(w)))
}

/// A seminar or an online meeting, with what is needed to join it.
fn meeting(m: &Msg) -> bool {
    let all = format!("{} {}", m.subject, m.excerpt).to_lowercase();
    let domain = m.addr.to_lowercase().split('@').nth(1).unwrap_or("").to_string();
    let school = domain.split('.').any(|d| ["edu", "ac", "gov", "uni", "university"].contains(&d) || d.starts_with("uni-") || d.starts_with("univ"));
    let join = ["passcode", "meeting id", "webinar id", "zoom.us/", "join zoom", "会议号"];
    // What goes out to many is a talk only from a school, or with what is needed to get in, and never with an offer.
    let host = HOSTS.iter().any(|h| domain == *h || domain.ends_with(&format!(".{h}")));
    if (host || !(m.unsubscribe || m.bulk)) && all.contains("access code") && has(&all, &["meeting", "seminar", "会议", "组会"]) && !has(&all, OFFER) && !all.contains("webinar") { return true; }
    if m.unsubscribe || m.bulk { return has(&all, MEETING) && !has(&all, OFFER) && (has(&all, &join) || school && has(&all, &["password", "join the meeting", "join meeting"])) && (school || !all.contains("webinar")); }
    has(&all, MEETING) && !has(&all, OFFER) && (has(&all, &join) || has(&all, &["password", "join the meeting", "join meeting"]))
}

/// Four to eight digits that stand alone, also as "123 456" or "G-123456".
/// A year or a day such as 20270115 is no code, unless `any` is asked for.
fn digits(s: &str, any: bool) -> bool {
    let c: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < c.len() {
        if !c[i].is_ascii_digit() { i += 1; continue; }
        let from = i;
        while i < c.len() && (c[i].is_ascii_digit() || (c[i] == ' ' || c[i] == '-') && i - from == 3 && c.get(i + 1).is_some_and(|x| x.is_ascii_digit())) { i += 1; }
        let n = c[from..i].iter().filter(|x| x.is_ascii_digit()).count();
        let price = from > 0 && "$€£¥.,".contains(c[from - 1]) || c.get(i).is_some_and(|x| ".,%".contains(*x)) && c.get(i + 1).is_some_and(|x| x.is_ascii_digit());
        let text: String = c[from..i].iter().collect();
        let day = matches!(text.len(), 4 | 6 | 8) && (text.starts_with("19") || text.starts_with("20")) && (text.len() == 4 || text.get(4..6).and_then(|m| m.parse::<u32>().ok()).is_some_and(|m| (1..=12).contains(&m)));
        if (4..=8).contains(&n) && !price && (any || !day) { return true; }
    }
    false
}

/// A mail that brings a code for signing in. What a person writes about codes is not one, unless the code itself is in the subject.
fn code(m: &Msg, person: bool, known: bool) -> bool {
    if m.reply { return false; }
    let s = m.subject.to_lowercase();
    let all = format!("{s} {}", m.excerpt.to_lowercase());
    if coded(&s, &all) {
        // A person who asks for an access code does not send one.
        let sure = CODE.iter().any(|w| s.contains(w) && !LOOSE.contains(w));
        return digits(&s, false) || !(person && known) && (sure || !person);
    }
    if !digits(&s, true) { return false; }
    // "Do not share: 1234" says no more than that. "Please do not share the 2026 draft" does.
    let rest = SECRET.iter().fold(s.clone(), |t, w| t.replace(w, "")).chars().filter(|c| c.is_alphabetic()).count();
    has(&s, SECRET) && rest <= 8 || digits(&s, false) && coded(&m.excerpt.to_lowercase(), &all) && !person
}

/// Mail about the person's own papers and reviews. Publishers send it from addresses that nobody reads, often with a link to unsubscribe.
fn research(s: &str, domain: &str, many: bool) -> bool {
    let about = s.contains("review") && has(s, SHOPPING) && !has(domain, SCHOLARLY) && !has(s, &["manuscript", "paper", "submission"]);
    // The system that holds the paper may name the special issue it is for.
    if has(domain, SYSTEMS) { return !has(s, CIRCULAR) && !has(s, OFFER) && (!many || has(s, RESEARCH) || has(s, JOURNAL) || has(s, &["paper", "decision", "reject", "accept"])); }
    !has(s, SOLICITING) && !about && !has(domain, TRADE) && (has(s, RESEARCH) || has(domain, SCHOLARLY) && has(s, JOURNAL))
}

fn policy(s: &str) -> bool {
    has(s, POLICY) || s.contains("privacy") && has(s, &["change", "updat", "statement"])
}

fn parcel(s: &str) -> bool {
    has(&NOT_PARCEL.iter().fold(format!(" {s}"), |t, w| t.replace(&format!(" {w}"), " ")), PARCEL)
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
    if code(m, person, known) {
        Kind::Codes
    } else if person && (known || m.reply) {
        Kind::People
    } else if research(&s, domain, m.unsubscribe || m.bulk) {
        Kind::Research
    } else if has(&s, TRANSFER) {
        Kind::Transfers
    } else if security(&s) {
        Kind::Security
    } else if has(&m.excerpt.to_lowercase(), &["security incident", "data breach", "unauthorized access"]) {
        Kind::Security
    } else if SERVICE.contains(&domain) && !has(&s, ACCOUNT) {
        Kind::Security
    } else if has(domain, SCHOLARLY) {
        Kind::Research
    } else if has(&s, TRIP) || has(&s, TRIP_NOW) {
        Kind::Travel
    } else if parcel(&s) {
        Kind::Parcels
    } else if has(&s, HOME) || domain.contains("condo") {
        Kind::Home
    } else if has(&s, ACCOUNT) && !policy(&s) {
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
    let age = now - m.date;
    if code(m, person, known) {
        return if age > DAY { Aside("Old sign-in code") } else { Notice };
    }
    let domain = m.addr.to_lowercase().split('@').nth(1).unwrap_or("").to_string();
    if person && (known || m.reply) || research(&s, &domain, m.unsubscribe || m.bulk) {
        return inbox();
    }
    match m.tab.as_deref() {
        Some("promotions") => return Aside("Promotion"),
        Some("social") => return Aside("Social network"),
        Some("forums") => return Aside("Mailing list"),
        _ => {}
    }
    if security(&s) {
        return Notice;
    }
    if SERVICE.contains(&domain.as_str()) {
        return if has(&s, &["诚邀评价", "问卷", "调研", "满意度"]) { Aside("Survey") } else { Notice };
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
    if meeting(m) {
        return inbox();
    }
    if has(&s, TRANSFER) || parcel(&s) && !m.unsubscribe {
        return Notice;
    }
    if policy(&s) {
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
    fn the_mail_service_is_not_a_person() {
        for (addr, subject) in [("safe@service.netease.com", "新设备登录提醒"), ("member@service.netease.com", "登录安全，也能按你的习惯来"), ("club@service.netease.com", "邮件办公，如此轻松！欢迎来到网易邮箱！"), ("it@uni.example", "您的账号在异地登录")] {
            let x = Msg { excerpt: "请确认是否本人操作？".into(), ..m(addr, subject) };
            assert_eq!(kind(&x, false), Kind::Security, "{subject}");
            assert_eq!(go(&x), Notice, "{subject}");
        }
        assert_eq!(go(&m("club@service.netease.com", "【诚邀评价】1分钟聊聊您最近的邮箱使用体验")), Aside("Survey"));
        // A friend with a 163 address stays a person.
        assert_eq!(kind(&m("friend@163.com", "周末的安排"), false), Kind::People);
        assert_eq!(kind(&m("friend@163.com", "登录安全的论文"), true), Kind::People);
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
    fn codes_have_their_own_group() {
        for x in [
            m("admin@ride.example", "Do not share: 3397"),
            m("admin@ride.example", "请勿分享：3397"),
            m("noreply@code.example", "[Code] Please verify your device"),
            m("hello@bank.example", "123 456 is your verification code"),
            m("noreply@site.example", "您的验证码"),
            Msg { excerpt: "Enter this verification code to sign in.".into(), ..m("noreply@site.example", "G-482913") },
        ] {
            for known in [false, true] {
                assert_eq!((kind(&x, known), place(&x, None, known, NOW)), (Kind::Codes, Notice), "{}", x.subject);
            }
            assert_eq!(go(&Msg { date: NOW - 3 * DAY, ..x }), Aside("Old sign-in code"));
        }
        for x in [
            m("ann@uni.example", "Please do not share the 2026 draft of our lake paper"),
            m("ann@uni.example", "One-time meeting about the model"),
            Msg { reply: true, ..m("ann@uni.example", "Re: Do not share: 3397") },
            Msg { excerpt: "The verification code of the model is in the folder.".into(), ..m("ann@uni.example", "Model runs 1980 to 2020") },
        ] {
            assert_eq!(kind(&x, true), Kind::People, "{}", x.subject);
        }
        assert_eq!(kind(&m("admin@site.example", "Your sign-in code"), false), Kind::Codes);
        assert_eq!(kind(&m("info@points.example", "Alert: New Points sign in"), false), Kind::Security);
        assert_eq!(kind(&m("notify@payments.example", "Interac e-Transfer: You've received $1500.00"), false), Kind::Transfers);
    }

    #[test]
    fn journals_write_from_addresses_nobody_reads() {
        for x in [
            m("noreply@journal.example", "Please verify your contribution to a submission"),
            m("em@editorialmanager.com", "Verify your co-authorship: Lakes under warming"),
            sub("noreply@wiley.com", "Your article has been accepted"),
            sub("no-reply@springernature.com", "Proofs for your article are ready"),
            m("noreply@journal.example", "Reminder: your review is due in 3 days"),
            m("noreply@proofs.example", "Article proofs available"),
        ] {
            assert_eq!((kind(&x, false), go(&x)), (Kind::Research, Notice), "{}", x.subject);
            assert_eq!(go(&Msg { date: NOW - 5 * DAY, ..x }), Notice);
        }
        assert!(matches!(go(&sub("alerts@wiley.com", "New articles in Journal of Lakes")), Aside(_)));
        assert!(matches!(go(&sub("noreply@mdpi.com", "Call for papers: submit your manuscript")), Aside(_)));
        assert_eq!(kind(&m("bo@uni.example", "New R package for lake models"), false), Kind::People);
        assert_eq!(kind(&m("x@parcel.example", "Your package was delivered"), false), Kind::Parcels);
        assert_eq!(kind(&m("x@parcel.example", "Your package is on its way"), false), Kind::Parcels);
        assert_eq!(kind(&m("noreply@code.example", "Please verify your email"), false), Kind::Codes);
    }

    #[test]
    fn a_meeting_is_not_a_sign_in() {
        for (addr, subject, excerpt) in [
            ("no-reply@zoom.us", "Hydrology seminar, January 2027", "Join Zoom Meeting https://zoom.us/j/1 Meeting ID: 812 3456 7890 Passcode: 482913"),
            ("seminars@uni.example", "Hydrology seminar 20270115", "Passcode: 482913"),
            ("noreply@uni.example", "Zoom link and passcode for the lecture", "Meeting ID 812 3456 7890"),
        ] {
            for age in [3600, 3 * DAY] {
                let x = Msg { excerpt: excerpt.into(), date: NOW - age, ..m(addr, subject) };
                assert!(kind(&x, false) != Kind::Codes && !matches!(go(&x), Aside(_)), "{subject}: {:?} {:?}", kind(&x, false), go(&x));
            }
        }
        assert_eq!(kind(&m("info@hotel.example", "Reservation confirmed: confirmation code 48213"), false), Kind::Travel);
        for s in ["Your one-time passcode for Zoom", "Code for signing in: 482913"] {
            assert_eq!(kind(&Msg { excerpt: "Your verification code is below.".into(), ..m("no-reply@zoom.us", s) }, false), Kind::Codes, "{s}");
        }
        assert_eq!(kind(&m("noreply@bank.example", "Your passcode is 482913"), false), Kind::Codes);
    }

    #[test]
    fn what_looks_like_a_code_a_meeting_or_a_review() {
        let w = |addr: &str, s: &str, x: &str| Msg { excerpt: x.into(), ..m(addr, s) };
        for x in [w("ann@uni.example", "Please send me the 2026 access code documentation", ""), w("ann@uni.example", "Access code for the lab", "It is 48213."), w("ann@uni.example", "Group meeting notice", "Access code 1234")] {
            assert_eq!(kind(&x, false), Kind::People, "{}", x.subject);
            assert!(!matches!(place(&x, None, false, x.date + 5 * DAY), Aside(_)), "{}", x.subject);
        }
        assert_eq!(kind(&m("ann@shop.example", "Verify your email"), false), Kind::Codes);
        for (s, x) in [("Join our free webinar: grow your sales", "Join the meeting with password 1234"), ("50% off this week", "Zoom meeting id 812 3456 7890")] {
            assert!(matches!(go(&Msg { excerpt: x.into(), ..sub("hello@shop.example", s) }), Aside(_)), "{s}");
        }
        assert!(!matches!(go(&Msg { excerpt: "Zoom https://zoom.us/j/1 Passcode 1234".into(), ..sub("seminars@geo.uni.edu", "Seminar on lake ice") }), Aside(_)));
        for s in ["EasyChair newsletter, January", "New features for editors", "Special offer: 20% off"] {
            assert!(matches!(go(&sub("noreply@easychair.org", s)), Aside(_)), "{s}");
        }
        assert_ne!(kind(&m("automated@airbnb.com", "Your review is due"), false), Kind::Research);
        for x in ["Topic: Group meeting. Access code: 1234", "You are invited to a meeting. Access code 99 88 77"] {
            assert!(!matches!(go(&Msg { excerpt: x.into(), ..sub("no-reply@zoom.us", "Group meeting on Friday") }), Aside(_)), "{x}");
        }
        assert!(matches!(go(&sub("noreply@easychair.org", "Submit your next paper with us")), Aside(_)));
        assert_ne!(kind(&m("automated@airbnb.example", "Write your review of the cottage"), false), Kind::Research);
        assert_ne!(kind(&m("hr-noreply@firm.example", "Your performance review is due"), false), Kind::Research);
        assert_eq!(kind(&m("noreply@journal.example", "Your review is due for manuscript 12"), false), Kind::Research);
        assert_ne!(kind(&m("noreply@bank.example", "Your statement on privacy has changed"), false), Kind::Bills);
        assert!(matches!(go(&m("noreply@bank.example", "Your statement on privacy has changed")), Aside(_)));
    }

    #[test]
    fn decisions_and_statements_stay() {
        for (addr, s) in [
            ("noreply@easychair.org", "ICLR 2027 notification for paper 42"), ("noreply@openreview.net", "[ICLR 2027] Paper 42: Reject"),
            ("noreply@openreview.net", "[NeurIPS] A comment was posted on your submission"), ("em@editorialmanager.com", "Decision for the special issue Lakes"),
        ] {
            assert_eq!((kind(&sub(addr, s), false), go(&sub(addr, s))), (Kind::Research, Notice), "{s}");
        }
        assert!(matches!(go(&m("noreply@easychair.org", "Call for papers: ICL 2027")), Aside(_)));
        for s in ["Your credit card statement is ready", "New eStatement available", "您的信用卡电子对账单"] {
            assert_eq!((kind(&sub("noreply@bank.example", s), false), go(&sub("noreply@bank.example", s))), (Kind::Bills, Notice), "{s}");
        }
        for s in ["Leave your review", "Your review matters", "Review request for your stay in Halifax", "Thank you! Your review is important to us"] {
            assert!(kind(&sub("noreply@shop.example", s), false) != Kind::Research && matches!(go(&sub("noreply@shop.example", s)), Aside(_)), "{s}");
        }
        assert_eq!(kind(&m("noreply@journal.example", "Your review is overdue"), false), Kind::Research);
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
