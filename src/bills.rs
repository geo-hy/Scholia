//! Finds payment dates in bills, receipts and subscription notices, and works out the next ones.
use crate::events::{date, Event, DATE};
use crate::message::plain;
use chrono::{Datelike, Months, NaiveDate};
use mail_parser::MessageParser;
use regex::Regex;
use std::collections::HashMap;
use std::sync::LazyLock;

/// Words in the subject of mail that may name a payment. Used to search the mailbox as well.
pub const SUBJECTS: &[&str] = &["bill", "receipt", "invoice", "subscription", "renew", "payment", "membership", "statement"];
const MORE: &[&str] = &["账单", "收据", "订阅", "续订", "续费", "扣款", "扣费", "会员", "缴费", "発票", "发票"];

pub fn likely(subject: &str) -> bool {
    let s = subject.to_lowercase();
    SUBJECTS.iter().chain(MORE).any(|w| s.contains(w))
}

/// Words in the subject of mail about a transfer.
pub const MOVES: &[&str] = &["transfer", "sent you", "you sent", "you've sent", "sent a payment", "deposited"];

pub fn moves(subject: &str) -> bool {
    let s = subject.to_lowercase().replace('’', "'");
    MOVES.iter().chain(&["you've received", "you received", "转账", "汇款", "到账"]).any(|w| s.contains(w))
}

const MONEY: &str = r"(?:(?:CA|US|AU|NZ|HK|SG|C|A)?\s?[$€£¥￥]\s?\d[\d,]*(?:\.\d{2})?(?:\s?(?:CAD|USD|AUD|NZD|HKD|SGD|EUR|GBP|CNY|RMB|JPY)\b)?|(?:CAD|USD|AUD|NZD|HKD|SGD|EUR|GBP|CNY|RMB|JPY)\s?\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s?(?:CAD|USD|AUD|NZD|HKD|SGD|EUR|GBP|CNY|RMB|JPY)\b|\d[\d,]*(?:\.\d{1,2})?\s?元)";
static CASH: LazyLock<Regex> = LazyLock::new(|| Regex::new(MONEY).unwrap());
static TOTAL: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:total|amount due|balance due|payment of|合计|总额|金额)[^$€£¥￥\d]{{0,20}}?({MONEY})")).unwrap());
static DAY: LazyLock<String> = LazyLock::new(|| format!(r"((?i:{DATE})|20\d\d-\d\d-\d\d|(?:20\d\d\s?年\s?)?\d{{1,2}}\s?月\s?\d{{1,2}}\s?日)"));
static ENDS: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:expires?|ends?|(?:cancelled|canceled))\s+(?i:on\s+)?{0}|将?于\s*{0}\s*(?:结束|到期|取消)", *DAY)).unwrap());
static RENEWS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"(?i:renews?|renewed|renewal|re-?bill(?:ed)?)(?i:\s+automatically)?\s+(?i:on\s+)?{0}|(?i:renewal price)\s.{{0,30}}?(?i:starting)\s+{0}|(?i:next\s+(?:billing|payment|charge|renewal|invoice))(?i:\s+date)?(?i:\s+is|\s+will be)?(?i:\s+on)?:?\s*{0}|(?:下次|下一次)(?:扣款|扣费|续订|续费|付款)(?:日期|时间)?(?:为|是)?[:：]?\s*{0}|将?[于在]\s*{0}\s*(?:自动)?(?:续订|续费|扣款|扣费)", *DAY)).unwrap()
});
static DUE: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:please pay|payable|pay|payment)\b(?:[^.]|\.\d){{0,50}}?\b(?i:by|before|no later than)\s+{0}|(?i:payment date|due date|payment due|due on|due by|due)(?i:\s+is)?:?\s*{0}|(?i:withdraw|charge|debit)[^.]{{0,90}}?\b(?i:on|on or after)\s+{0}|(?:还款日|到期还款日|缴费截止)(?:期)?(?:为|是)?[:：]?\s*{0}", *DAY)).unwrap());
static ITEM: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?:@\S+|Expiring|{MONEY})\s+(.{{3,90}}?)\s+\((?i:annual|yearly|monthly|weekly|\d+ (?:months?|years?))\)\s+(?:Renews|Expires)")).unwrap());
static APP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\bApp\s+(.{2,60}?)\s+Subscription\s+.{2,60}?\s+Content Provider").unwrap());
static HEAD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"Subscription Confirmed\s+(.{2,60}?)\s+Dear").unwrap());
static QUOTED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"“([^”]{2,40})”").unwrap());

const WHO: &str = r"(.{2,70}?)";
static CAME: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?:(?i:received)(?i:\s+a (?:payment|transfer) of)?\s+(?P<a>{MONEY})\s+(?i:from)\s+(?P<w>{WHO})(?:\s+(?i:and|has|is|on|via)\b|[.!,]?\s*$|[.!]\s)|(?P<w2>{WHO})\s+(?i:sent you)\s+(?P<a2>{MONEY})|(?:到账|收到|转入)[^¥￥$\d]{{0,20}}?(?P<a3>{MONEY}))")).unwrap());
static WENT: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?:(?i:your)\s+(?P<a>{MONEY})\s+(?i:transfer|payment)\s+(?i:to)\s+(?P<w>{WHO})\s+(?i:has|was|is)\b|(?i:you sent|you['’]ve sent|you have sent|transfer of)\s+(?i:an? (?:payment|transfer) of\s+)?(?P<a2>{MONEY})(?:\s*\([A-Z]{{3}}\))?\s+(?i:to)\s+(?P<w2>{WHO})(?:\s+(?i:has|was|is|on|via)\b|[.!,]?\s*$|[.!]\s)|(?:转出|汇出)[^¥￥$\d]{{0,20}}?(?P<a3>{MONEY}))")).unwrap());
static NO_MOVE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:request(?:s|ed|ing)?|remind(?:er|s)?|cancel+ed|expire[sd]?|expiring|declined|failed|returned)\b|退回|失败|取消").unwrap());
/// A bill that is ready, in words that a problem statement or a book on invoices does not use.
static BILLED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:bill|invoice|e-?bill|e?statement)\b.{0,40}\b(?:is|are|now)\s+(?:now\s+)?(?:ready|available|here)\b|(?:电子)?账单").unwrap());

/// Words that say the money has gone already. "Not yet paid" and "to be paid" do not.
static PAID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:paid|receipt|thank(?:s| you) for your (?:\w+ )?(?:payment|purchase|order|subscription)|payment (?:confirmation|(?:was |is |has been )?(?:received|successful|complete|confirmed|processed|accepted))|(?:was|were|been|have) charged)\b|已支付|已付|支付成功|付款成功|缴费成功|扣款成功|收据").unwrap());
static NOT_PAID: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:not|be|yet|until|if|when|once|unless|already|amount|total)\s+(?:been\s+)?paid\b(?:\s*[:：]?\s*[$€£¥￥]?\s?0(?:\.00)?\b)?").unwrap());
fn has_paid(subject: &str, text: &str) -> bool {
    // "Amount paid $20.00" is a payment, and "Amount paid $0.00" is none.
    let text = NOT_PAID.replace_all(text, |c: &regex::Captures| { let w = c[0].to_lowercase(); if (w.starts_with("amount") || w.starts_with("total") || w.starts_with("already")) && !w.ends_with('0') { "paid" } else { "" } }.to_string());
    PAID.is_match(subject) || PAID.is_match(&text)
}

/// One way to write each currency: "CAD 3.99", "C$3.99" and "$3.99 CAD" are "CA$3.99". A plain "$" stays, as only the person knows which one it is.
fn cash(s: &str) -> String {
    let (number, rest): (String, String) = s.chars().filter(|c| !c.is_whitespace()).partition(|c| c.is_ascii_digit() || matches!(c, ',' | '.'));
    let has = |w: &str| rest.contains(w);
    let sign = if has("HK") { "HK$" } else if has("NZ") { "NZ$" } else if has("SG") { "SG$" } else if has("AU") || rest == "A$" { "A$" } else if has("US") { "US$" } else if has("CA") || rest == "C$" { "CA$" } else if has("EUR") || has("€") { "€" } else if has("GBP") || has("£") { "£" } else if has("JPY") { "JP¥" } else if has("CNY") || has("RMB") || has("元") || has("¥") || has("￥") { "¥" } else { "$" };
    format!("{sign}{}", number.trim_matches([',', '.']))
}

/// The name in front of "sent you", without a greeting and what was said before it.
static HELLO: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^(?i:hi|hello|dear|hey)\b[^,:!]{0,60}[,:!]\s*").unwrap());
static BEFORE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?:[!?:]|[a-z]{3}\.)\s+").unwrap());
static SENDER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(.{2,70}?)\s+(?i:sent you)\b").unwrap());
fn person(s: &str) -> String {
    let s = BEFORE.split(s).last().unwrap_or("").trim_start_matches("Interac e-Transfer").trim();
    let s = HELLO.replace(s, "");
    let s = s.trim();
    [" has", " have", " just"].iter().find_map(|w| s.strip_suffix(w)).unwrap_or(s).trim().to_string()
}

/// Money that came or went, as the notice of the bank says it. The subject has it all with most banks.
fn moved(subject: &str, text: &str, name: &str, sent: i64, day: NaiveDate) -> Option<Event> {
    if !moves(subject) || NO_MOVE.is_match(subject) {
        return None;
    }
    let start: String = text.chars().take(600).collect();
    let read = |r: &Regex, kind: &str| {
        [subject, &start].iter().find_map(|t| r.captures(t)).map(|c| {
            let part = |l: &[&str]| l.iter().find_map(|n| c.name(n)).map(|m| m.as_str().trim().to_string());
            let who = part(&["w", "w2"]).map(|w| person(&w)).filter(|w| !w.is_empty());
            // "Ann Lee sent you money": the subject has the name without words around it.
            let who = if kind == "in" { SENDER.captures(subject).map(|c| person(&c[1])).filter(|w| !w.is_empty()).or(who) } else { who };
            let low = subject.to_lowercase();
            let done = ["deposit", "accept", "complete", "到账"].iter().any(|w| low.contains(w));
            Event { id: format!("money {kind} {sent}"), kind: kind.into(), title: who.unwrap_or_else(|| name.to_string()), start: day.to_string(), amount: part(&["a", "a2", "a3"]).map(|a| cash(&a)).unwrap_or_default(), every: if kind == "out" && !done { "sent".into() } else { String::new() }, ..Default::default() }
        })
    };
    read(&WENT, "out").or_else(|| read(&CAME, "in"))
}

/// The same money in two messages: a receipt for a bill that is in the calendar, or "sent" and later "deposited" for one transfer.
pub fn told_twice(e: &Event, all: &[&Event]) -> bool {
    let day = |e: &Event| e.start.get(..10).and_then(|s| s.parse::<NaiveDate>().ok());
    let after = |x: &Event| Some((day(x)? - day(e)?).num_days());
    match e.kind.as_str() {
        "paid" | "spent" => all.iter().any(|x| matches!(x.kind.as_str(), "bill" | "renews") && x.addr == e.addr && x.amount == e.amount && after(x).is_some_and(|n| n.abs() < 4)),
        "billed" => all.iter().any(|x| x.kind == "bill" && x.addr == e.addr && after(x).is_some_and(|n| (0..40).contains(&n))),
        "out" if e.every == "sent" => all.iter().any(|x| x.kind == "out" && x.every != "sent" && x.title == e.title && x.amount == e.amount && after(x).is_some_and(|n| (0..=31).contains(&n))),
        _ => false,
    }
}

fn around(text: &str, from: usize, to: usize) -> &str {
    let start = text[..from].char_indices().rev().nth(from.min(119)).map_or(0, |c| c.0);
    let end = text[to..].char_indices().nth(60).map_or(text.len(), |c| to + c.0);
    &text[start..end]
}

fn every(text: &str) -> &'static str {
    let t = text.to_lowercase();
    let has = |w: &[&str]| w.iter().any(|w| t.contains(w));
    if has(&["annual", "year", "每年", "年度", "包年"]) {
        "year"
    } else if has(&["month", "每月", "月度", "包月"]) {
        "month"
    } else {
        ""
    }
}

/// The day a message came, on the clock of this computer.
fn day_of(sent: i64) -> Option<NaiveDate> {
    Some(chrono::DateTime::from_timestamp(sent, 0)?.with_timezone(&chrono::Local).date_naive())
}

/// What a message says about a payment. `name` is the sender's name.
pub fn find(raw: &[u8], name: &str, addr: &str, sent: i64) -> Option<Event> {
    let m = MessageParser::default().parse(raw)?;
    let text = plain(&m);
    let subject = m.subject().unwrap_or("");
    let day = day_of(sent)?;
    if let Some(e) = moved(subject, &text, name, sent, day) {
        return Some(e);
    }
    if !likely(subject) {
        return None;
    }
    let hit = |r: &Regex| {
        r.captures_iter(&text).find_map(|c| {
            let whole = c.get(0)?;
            let d = c.iter().skip(1).flatten().next()?;
            let d = date(d.as_str(), day)?;
            // An offer that ended long ago, or a year typed for something else.
            ((-45..=800).contains(&(d - day).num_days())).then(|| (d, whole.start(), whole.end()))
        })
    };
    let total = || TOTAL.captures(&text).map(|c| cash(&c[1]));
    let what = ITEM.captures(&text).or_else(|| APP.captures(&text)).or_else(|| HEAD.captures(&text)).or_else(|| QUOTED.captures(subject)).map(|c| c[1].to_string()).unwrap_or_else(|| {
        // An address in place of a name: the part before ".com" says more.
        let host = name.rsplit_once('@').map(|(_, h)| h.split('.').rev().nth(1).unwrap_or(h));
        host.map_or(name.to_string(), |h| h[..1].to_uppercase() + &h[1..])
    });
    let (kind, (d, a, b)) = if let Some(h) = hit(&RENEWS) {
        ("renews", h)
    } else if let Some(h) = hit(&DUE) {
        ("bill", h)
    } else if let Some(h) = hit(&ENDS).filter(|_| subject.to_lowercase().contains("subscri") || subject.contains("订阅") || subject.contains("会员") || subject.to_lowercase().contains("membership")) {
        ("ends", h)
    } else {
        // A receipt without a date. Two alike a month apart show a subscription.
        let low = text.to_lowercase().replace("subscriptions and purchases", "");
        let regular = ["subscription", "monthly", "membership", "订阅", "会员", "包月"].iter().any(|w| low.contains(w)) && !low.contains("in-app purchase");
        let amount = total().filter(|_| !low.contains("refund"));
        // An invoice that does not say that it was paid is one to pay.
        let open = { let s = subject.to_lowercase(); ["invoice", "bill", "payment", "statement", "发票", "账单"].iter().any(|w| s.contains(w)) && !has_paid(subject, &text) };
        if !regular || amount.is_none() || open {
            // Any other receipt, and a bill that names no day, are kept on the day they came.
            let s = subject.to_lowercase();
            let receipt = ["receipt", "payment", "invoice", "bill", "收据", "发票", "缴费", "扣款"].iter().any(|w| s.contains(w)) && !BILLED.is_match(subject);
            let kind = if receipt && amount.is_some() { if open { "billed" } else { "spent" } } else if BILLED.is_match(subject) { "billed" } else { return None };
            return Some(Event { id: format!("money {kind} {sent}"), kind: kind.into(), title: what, start: day.to_string(), amount: amount.unwrap_or_default(), ..Default::default() });
        }
        let amount = amount?;
        return Some(Event { id: format!("paid {addr} {amount} {day}"), kind: "paid".into(), title: what, start: day.to_string(), amount, ..Default::default() });
    };
    let near = || {
        let after = &text[b..around(&text, a, b).len() + (around(&text, a, b).as_ptr() as usize - text.as_ptr() as usize)];
        CASH.find(&text[a..b]).or_else(|| CASH.find(after)).or_else(|| CASH.find_iter(&text[..a]).last()).map(|m| cash(m.as_str()))
    };
    let amount = if kind == "bill" { total().or_else(near) } else { near() }.unwrap_or_default();
    // The same sender and day: a later notice replaces an earlier one, such as "expires" after "renews".
    Some(Event { id: format!("bill {addr} {d}"), kind: kind.into(), title: what, start: d.to_string(), amount: if kind == "ends" { String::new() } else { amount }, every: every(around(&text, a, b)).into(), ..Default::default() })
}

fn later(d: NaiveDate, every: &str, n: u32) -> Option<NaiveDate> {
    d.checked_add_months(Months::new(if every == "year" { 12 * n } else { n }))
}

/// Two notices about one subscription. Its name can be longer in one of them: "Photo Studio" and "Photo Studio Premium".
fn alike(a: &Event, b: &Event) -> bool {
    a.acct == b.acct && a.addr == b.addr && (a.title.starts_with(&b.title) || b.title.starts_with(&a.title))
}

/// Payments to come that no message has named yet, for the year after `today`.
pub fn expect(all: &[&Event], today: NaiveDate) -> Vec<Event> {
    let day = |e: &Event| e.start.get(..10).and_then(|s| s.parse::<NaiveDate>().ok());
    let mut series: HashMap<(String, String), Vec<&Event>> = HashMap::new();
    for &e in all.iter().filter(|e| matches!(e.kind.as_str(), "renews" | "bill" | "ends" | "paid")) {
        // Bills of one company vary in amount. Receipts belong together only with the same amount.
        let part = if e.kind == "paid" { format!("paid {}", e.amount) } else if e.kind == "bill" { "bill".into() } else { e.title.clone() };
        series.entry((format!("{} {}", e.acct, e.addr), part)).or_default().push(e);
    }
    let mut out = vec![];
    for mut s in series.into_values() {
        s.sort_by(|a, b| a.start.cmp(&b.start));
        let Some((last, d)) = s.last().and_then(|e| Some((*e, day(e)?))) else { continue };
        let gap = s.len().checked_sub(2).and_then(|i| day(s[i])).map(|p| (d - p).num_days());
        let every = match (last.kind.as_str(), last.every.as_str(), gap) {
            ("ends", ..) => continue,
            ("renews", e, _) if !e.is_empty() => e,
            (_, _, Some(26..=36)) => "month",
            (_, _, Some(360..=370)) => "year",
            _ => continue,
        };
        if all.iter().any(|e| e.kind == "ends" && alike(e, last) && e.start >= last.start) {
            continue;
        }
        // Nothing for so long means that it stopped.
        if (today - d).num_days() > if every == "year" { 400 } else { 45 } {
            continue;
        }
        for n in 1..=13 {
            let Some(x) = later(d, every, n).filter(|x| (*x - today).num_days() <= 366) else { break };
            // A message about that payment is better than the guess, and may name it a little differently.
            if x < today || all.iter().any(|e| alike(e, last) && matches!(e.kind.as_str(), "renews" | "bill" | "ends") && day(e).is_some_and(|d| (d - x).num_days().abs() < 4)) {
                continue;
            }
            out.push(Event { id: format!("next {} {}", last.addr, last.title), start: x.to_string(), about: true, kind: if last.kind == "paid" { "renews".into() } else { last.kind.clone() }, every: every.into(), ..last.clone() });
        }
    }
    out.sort_by(|a, b| a.start.cmp(&b.start));
    debug_assert!(out.iter().all(|e| e.start.len() == 10 && e.start[..4].parse::<i32>().is_ok_and(|y| y >= today.year())));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SENT: i64 = 1_797_310_029; // 15 December 2026
    fn read(subject: &str, body: &str, sent: i64) -> Option<Event> {
        find(format!("From: a@x.org\r\nSubject: {subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n{body}").as_bytes(), "Sender", "a@x.org", sent).map(|e| Event { addr: "a@x.org".into(), ..e })
    }
    fn short(e: &Option<Event>) -> (&str, &str, &str, &str, &str) {
        e.as_ref().map_or(("", "", "", "", ""), |e| (&e.kind, &e.title, &e.start, &e.amount, &e.every))
    }

    #[test]
    fn joins_notices_about_one_subscription() {
        let e = |title: &str, kind: &str, start: &str, every: &str| Event { title: title.into(), kind: kind.into(), start: start.into(), every: every.into(), addr: "a@x.org".into(), ..Default::default() };
        let today = "2026-12-15".parse().unwrap();
        let (a, b) = (e("Photo Studio", "renews", "2026-11-01", "year"), e("Photo Studio Premium 100GB", "renews", "2027-11-01", "year"));
        assert!(expect(&[&a, &b], today).is_empty());
        let (a, b) = (e("Films", "renews", "2026-12-01", "month"), e("Films Lite", "ends", "2026-12-01", ""));
        assert!(expect(&[&a, &b], today).is_empty());
        assert_eq!(expect(&[&a], today).len(), 12);
        let music = read("Your Subscription is Confirmed", "Subscription Confirmed Tune Box Dear Sam, You've accepted the following offer: Subscription Individual Renewal Price $8.50/month, starting Jan 4, 2027", SENT);
        assert_eq!(short(&music), ("renews", "Tune Box", "2027-01-04", "$8.50", "month"));
    }

    #[test]
    fn reads_payment_dates() {
        let bill = "We’ll withdraw the amount of your total bill from your account on or after December 25, 2026. Your bill total: $64.50 (including $7.42 HST) Past due balance: $0.00 Payment date: December 25, 2026";
        assert_eq!(short(&read("Sam, your bill is ready", bill, SENT)), ("bill", "Sender", "2026-12-25", "$64.50", ""));
        let year = "Apple Account: me@x.org Photo Studio for iPad Premium Yearly 100GB (Annual) Renews November 1, 2027 $48.99 Billing and Payment Subtotal $48.99";
        assert_eq!(short(&read("Your receipt from Apple", year, 1_793_572_413)), ("renews", "Photo Studio for iPad Premium Yearly 100GB", "2027-11-01", "$48.99", "year"));
        let trial = "App Lingo: Language & Chess Subscription Super Lingo Content Provider Lingo, Inc Date Accepted Nov 23, 2026 Trial Free for 1 month, starting Nov 23, 2026 Renewal Price $95.99/year, starting Dec 23, 2026 Your subscription automatically renews until cancelled.";
        assert_eq!(short(&read("Your Subscription is Confirmed", trial, 1_795_497_013)), ("renews", "Lingo: Language & Chess", "2026-12-23", "$95.99", "year"));
        let end = "Subscription Expiring Lingo: Language & Chess Super Lingo (Annual) Expires December 23, 2026 $95.99 Your subscription will expire on December 23, 2026. To renew or get more details, review your subscription.";
        assert_eq!(short(&read("Your Subscription is Expiring", end, 1_796_727_392)), ("ends", "Lingo: Language & Chess Super Lingo", "2026-12-23", "", "year"));
        assert_eq!(short(&read("您的“Google One”订阅福利即将结束", "您的“Google One”(100 GB) 订阅将于 12月21日结束。", SENT)), ("ends", "Google One", "2026-12-21", "", ""));
        assert_eq!(short(&read("您的订阅", "下次扣款日期：2027年1月8日，金额 ¥25.00，每月自动续费", SENT)), ("renews", "Sender", "2027-01-08", "¥25.00", "month"));
    }

    #[test]
    fn other_receipts_are_not_payments_to_come() {
        let spent = |e: Option<Event>| e.map(|e| (e.kind, e.amount));
        assert_eq!(spent(read("Your receipt", "Chat $4.99 In-App Purchase TOTAL $5.64 Get help with subscriptions", SENT)), Some(("spent".into(), "$5.64".into())));
        assert_eq!(spent(read("Sales receipt", "Shop Total $120.00 Date 2026-11-23", SENT)), Some(("spent".into(), "$120.00".into())));
        assert!(read("Your hard work deserves a receipt", "This offer ends December 24, 2026", SENT).is_none());
    }

    #[test]
    fn reads_transfers_and_bills_without_a_day() {
        let t = |s: &str| read(s, "Hi SAM,", SENT).map(|e| (e.kind, e.title, e.amount, e.every));
        let is = |k: &str, w: &str, a: &str, e: &str| Some((k.to_string(), w.to_string(), a.to_string(), e.to_string()));
        assert_eq!(t("Interac e-Transfer: Your $1,234.50 transfer to ALEX DOE has been successfully deposited."), is("out", "ALEX DOE", "$1,234.50", ""));
        assert_eq!(t("Interac e-Transfer: Your $71.00 transfer to CORNER SHOP DELIVERY INC. has been successfully deposited."), is("out", "CORNER SHOP DELIVERY INC.", "$71.00", ""));
        assert_eq!(t("Interac e-Transfer: You've received $42.10 from KIM ROE and it has been automatically deposited."), is("in", "KIM ROE", "$42.10", ""));
        assert_eq!(t("INTERAC e-Transfer: Kim Roe sent you $20.00"), is("in", "Kim Roe", "$20.00", ""));
        assert_eq!(t("You sent $15.00 to Kim Roe"), is("out", "Kim Roe", "$15.00", "sent"));
        assert_eq!(t("Interac e-Transfer: Kim Roe requests $20.00 from you"), None);
        assert_eq!(t("Transfer of copyright for your article"), None);
        assert_eq!(t("Your invoice is available"), is("billed", "Sender", "", ""));
        assert_eq!(t("Revised problem statement"), None);
        let e = |kind: &str, start: &str, every: &str| Event { kind: kind.into(), start: start.into(), every: every.into(), title: "K".into(), amount: "$5".into(), ..Default::default() };
        let (a, b, c) = (e("out", "2026-12-01", "sent"), e("out", "2026-12-02", ""), e("in", "2026-12-02", ""));
        let all = [&a, &b, &c];
        assert_eq!(all.map(|x| told_twice(x, &all)), [true, false, false]);
        assert!(expect(&all, "2026-12-15".parse().unwrap()).is_empty());
    }

    #[test]
    fn tells_open_bills_from_paid_ones_and_keeps_the_currency() {
        let t = |s: &str, b: &str| read(s, b, SENT).map(|e| (e.kind, e.title, e.start, e.amount));
        let is = |k: &str, w: &str, d: &str, a: &str| Some((k.to_string(), w.to_string(), d.to_string(), a.to_string()));
        assert_eq!(t("Invoice 12", "Total: US$2,500.00. Please pay by 2027-02-20."), is("bill", "Sender", "2027-02-20", "US$2,500.00"));
        assert_eq!(t("Invoice 12", "Please pay $50.00 by February 20, 2027. Total $50.00"), is("bill", "Sender", "2027-02-20", "$50.00"));
        let day = day_of(SENT).unwrap().to_string();
        assert_eq!(t("Invoice 12", "Total: CAD 80.00. Amount paid: $0.00"), is("billed", "Sender", &day, "CA$80.00"));
        assert_eq!(t("Invoice 12", "Total: $80.00 USD. Amount paid: $80.00"), is("spent", "Sender", &day, "US$80.00"));
        assert_eq!(t("Payment reminder", "Total €12.00 has not been paid"), is("billed", "Sender", &day, "€12.00"));
        assert_eq!(t("Receipt", "Total CA$3.99"), is("spent", "Sender", &day, "CA$3.99"));
        assert_eq!(t("Interac e-Transfer: ANN LEE sent you money.", "Hi Sam, ANN LEE has sent you $50.00 (CAD)."), is("in", "ANN LEE", &day, "$50.00"));
        assert_eq!(t("You've sent a payment", "Hello, Sam. You sent $20.00 USD to Kim Roe. Transaction 1"), is("out", "Kim Roe", &day, "US$20.00"));
        assert_eq!(t("You sent a payment", "Hello Sam, You sent a payment of $20.00 USD to Kim Roe on 2 May"), is("out", "Kim Roe", &day, "US$20.00"));
        assert_eq!(t("You sent 100.00 EUR to Kim Roe", ""), is("out", "Kim Roe", &day, "€100.00"));
        // 1 February 2027, 01:30 in London, is still January in Toronto.
        let at = 1_801_445_400;
        assert_eq!(day_of(at).unwrap(), chrono::DateTime::from_timestamp(at, 0).unwrap().with_timezone(&chrono::Local).date_naive());
    }

    #[test]
    fn expects_the_next_ones() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 29).unwrap();
        let e = |kind: &str, start: &str, amount: &str, every: &str| Event { kind: kind.into(), start: start.into(), amount: amount.into(), every: every.into(), title: "S".into(), addr: "a".into(), ..Default::default() };
        let go = |l: &[Event]| expect(&l.iter().collect::<Vec<_>>(), today).into_iter().map(|e| e.start).collect::<Vec<_>>();
        let phone = go(&[e("bill", "2026-11-25", "$80", ""), e("bill", "2026-12-25", "$79", "")]);
        assert_eq!((phone[0].as_str(), phone.len()), ("2027-01-25", 12));
        assert!(go(&[e("bill", "2026-12-25", "$79", "")]).is_empty(), "one bill shows no rhythm");
        assert_eq!(go(&[e("paid", "2026-10-31", "$9", ""), e("paid", "2026-11-30", "$9", "")])[0], "2026-12-30");
        assert!(go(&[e("renews", "2026-12-23", "$9", "year"), e("ends", "2026-12-24", "", "year")]).is_empty());
        assert!(go(&[e("renews", "2026-06-23", "$9", "month")]).is_empty(), "it stopped long ago");
    }
}
