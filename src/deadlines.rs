//! Finds days that a message names as a deadline: "open until January 11, 2027", "submit by 1 February", "截止日期：1月11日".
use crate::events::{date, Event, DATE};
use crate::message::{plain, tidy};
use chrono::NaiveDate;
use mail_parser::Message;
use regex::Regex;
use std::sync::LazyLock;

static DAY: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!(r"(?i:{DATE})|\b\d{{1,2}}(?:st|nd|rd|th)?\s+of\s+(?i:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:,?\s+20\d\d)?|\b20\d\d-\d\d-\d\d\b|(?:20\d\d\s?年\s?)?\d{{1,2}}\s?月\s?\d{{1,2}}\s?[日号]")).unwrap());
/// Right before the day.
static BEFORE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)(?:\b(?:by|before|until|till|thru|through|due|no later than|not later than|deadline|closes?|closing|ends?|extended to|on or before)|截止(?:日期|时间|到|至|于)?|截稿(?:日期|时间)?|(?:最晚|最迟)(?:于|在)?)(?:\s+(?:is|are|was|will be|has been|date|on|to|the|at|by|now|extended|end of(?: day)?|midnight|noon|close of business|cob|eod|\d{1,2}(?::\d\d)?\s?(?:am|pm|p\.m\.|a\.m\.)?(?:\s?\(?[A-Z]{2,4}\)?)?,?))*\s*[:：=–—-]?\s*(?:为|是)?\s*\(?$").unwrap());
/// "Abstract submission: January 11", "Early registration – 3 March" in a list of dates.
static LISTED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:submissions?|deadline|registration|applications?|notification(?: of acceptance)?|camera[- ]ready|manuscripts?|abstracts?|papers?)(?:\s+(?:due|deadline|date|closes?|ends?|opens?))?\s*[:–—-]\s*$").unwrap());
/// "The deadline for applications is".
static NAMED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:deadline|due date|last day)\b[^.;:]{0,60}?(?:\b(?:is|are|will be|remains)(?:\s+on)?|:)\s*$").unwrap());
static AFTER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^\s*(?:\([^)]{1,30}\)\s*)?(?:(?:is|are|was)\s+(?:the\s+|our\s+)?(?:\w+\s+){0,3}(?:deadline|due date|last day)|deadline\b|(?:\d{1,2}[:：点]\d{0,2}\s*)?(?:之前|以前|前|截止|截稿))").unwrap());
static TASK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:submi\w+|abstracts?|regist\w+|appl(?:y|ications?)|nominat\w+|proposals?|manuscripts?|papers?|review(?:s|ed|er|ers|ing)?|revis\w+|respond|response|reply|replies|rsvp|return|send|complete|sign[- ]?up|confirm|deadline|due|upload|provide|vote|fill|notif\w+|accept\w*|decisions?|comments?|feedback|draft|report|thesis|grant|call for|enrol\w*|book|let (?:me|us) know|finish|deliver|hand in)\b|提交|投稿|报名|注册|申请|回复|反馈|截止|截稿|审稿|修改|上交|完成|填写|发给|交").unwrap());
/// Money and offers have their own rules or no place here.
static OTHER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)[$€£¥]\s?\d|\b(?:\d+\s?% off|sale|coupon|promo\w*|discount|offers?|subscription|free trial|invoice|autopay|statement|delivery|shipped|arriv\w+|parcel|valid|expires?|cookies?|terms of (?:use|service)|privacy policy)\b|优惠|促销|快递|发货").unwrap());
static ANSWER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)-{3,} ?Original Message|\bwrote:|写道[:：]|\bFrom: .{3,120}?\bSent: |发件人[:：]").unwrap());
static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^(?:(?:re|aw|回复|答复)\s*[:：]\s*)").unwrap());
static HEAD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^(?:(?:re|fwd?|aw|wg|tr|回复|答复|转发)\s*[:：]\s*|\[[^\]]{1,40}\]\s*)+").unwrap());

/// Subjects of mail that often carries deadlines. Such mail is read even when it is a newsletter.
pub fn likely(subject: &str) -> bool {
    static CALL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:abstracts?|conference|workshop|symposium|call for|submissions?|deadline|proposals?|fellowships?|scholarships?|nominations?|summer school|registration)\b|征稿|会议|截止|报名|申请|通知").unwrap());
    CALL.is_match(subject)
}

/// What has to be done by then, in a word or two.
fn what(near: &str) -> &'static str {
    let s = near.to_lowercase();
    let has = |w: &[&str]| w.iter().any(|w| s.contains(w));
    // The word closest to the day decides, so the clause is passed in and not the whole sentence.
    if has(&["be reviewed", "reviewed by", "notif", "decision", "acceptance", "录用通知"]) {
        "Decision"
    } else if has(&["abstract", "摘要"]) {
        "Abstract due"
    } else if has(&["regist", "sign up", "sign-up", "enrol", "报名", "注册"]) {
        "Registration closes"
    } else if has(&["rsvp", "reply", "respond", "response", "let me know", "let us know", "confirm", "回复", "反馈"]) {
        "Reply by"
    } else if has(&["appl", "nominat", "申请"]) {
        "Application due"
    } else if has(&["proposal", "grant"]) {
        "Proposal due"
    } else if has(&["revis", "修改", "修回"]) {
        "Revision due"
    } else if has(&["review", "审稿"]) {
        "Review due"
    } else if has(&["submi", "manuscript", "paper", "投稿", "提交", "截稿"]) {
        "Submission due"
    } else {
        "Deadline"
    }
}

/// The sentence around a place in the text, and where the place is in it.
fn sentence(text: &str, from: usize, to: usize) -> (&str, usize) {
    let end_of = |(i, c): (usize, char), rest: &str| match c {
        '。' | '！' | '？' | '；' | '•' => true,
        // "Jan. 11" and "p.m." do not end a sentence.
        '.' | '!' | '?' => rest[i + c.len_utf8()..].starts_with(' ') && rest[i + c.len_utf8()..].trim_start().starts_with(|c: char| c.is_uppercase()) && rest[..i].rsplit(|c: char| !c.is_alphanumeric()).next().is_some_and(|w| w.len() > 3 || w.chars().any(|c| c.is_ascii_digit())),
        _ => false,
    };
    let start = text[..from].char_indices().rev().take(260).find(|x| end_of(*x, text)).map_or_else(|| text[..from].char_indices().rev().nth(259).map_or(0, |c| c.0), |(i, c)| i + c.len_utf8());
    let stop = text[to..].char_indices().take(160).find(|(i, c)| end_of((to + i, *c), text)).map_or_else(|| text[to..].char_indices().nth(160).map_or(text.len(), |c| to + c.0), |(i, c)| to + i + c.len_utf8());
    (&text[start..stop], from - start)
}

pub fn in_text(subject: &str, text: &str, sent: NaiveDate) -> Vec<Event> {
    // What an answer carries along was said before.
    let text = if RE.is_match(subject) { ANSWER.find(text).map_or(text, |m| &text[..m.start()]) } else { text };
    let name = tidy(&HEAD.replace(subject, ""));
    let mut out: Vec<Event> = vec![];
    for m in DAY.find_iter(text) {
        let said = m.as_str();
        // "may 5 times" is no day.
        if said.starts_with("may ") {
            continue;
        }
        let Some(day) = date(&said.replace(" of ", " ").replace('号', "日"), sent).filter(|d| (0..=400).contains(&(*d - sent).num_days())) else { continue };
        let (s, at) = sentence(text, m.start(), m.end());
        let (left, right) = (&s[..at], &s[at + said.len()..]);
        // "February 26, 2027 and will be reviewed by …": what stands before an earlier day belongs to that day.
        let clause = DAY.find_iter(left).last().map_or(left, |d| &left[d.end()..]);
        let cue = BEFORE.is_match(left) && TASK.is_match(s) || LISTED.is_match(left) || NAMED.is_match(left) || AFTER.is_match(right) && (TASK.is_match(s) || right.contains("deadline"));
        if !cue || OTHER.is_match(s) {
            continue;
        }
        let kind = if TASK.is_match(clause) { what(clause) } else { what(&format!("{clause} {}", right.chars().take(50).collect::<String>())) };
        let start = day.to_string();
        if out.iter().any(|e| e.start == start) {
            continue;
        }
        let title = if name.is_empty() { kind.to_string() } else { format!("{kind}: {name}") };
        out.push(Event { id: format!("due {start} {}", name.to_lowercase()), title, start, kind: "due".into(), note: tidy(s), ..Default::default() });
        if out.len() == 6 {
            break;
        }
    }
    out
}

pub fn find(m: &Message, sent: NaiveDate) -> Vec<Event> {
    let subject = m.subject().unwrap_or("");
    if crate::bills::likely(subject) { vec![] } else { in_text(subject, &plain(m), sent) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(subject: &str, text: &str) -> Vec<String> {
        in_text(subject, text, NaiveDate::from_ymd_opt(2026, 12, 20).unwrap()).into_iter().map(|e| format!("{} {}", e.start, e.title)).collect()
    }

    #[test]
    fn finds_deadlines() {
        assert_eq!(read("Lakes 2027", "Hello all. Abstract submissions are now open until January 11, 2027 and will be reviewed by a program committee by February 1, 2027. The meeting is on May 5, 2027 in Halifax."), ["2027-01-11 Abstract due: Lakes 2027", "2027-02-01 Decision: Lakes 2027"]);
        for (s, want) in [
            ("The deadline for applications is January 15.", "2027-01-15 Application due: X"),
            ("Please return your review no later than 11:59 pm on Friday, Jan. 8, 2027.", "2027-01-08 Review due: X"),
            ("Important dates Abstract submission: 11 January 2027 Early registration: 3 March 2027", "2027-01-11 Abstract due: X"),
            ("January 20, 2027 is the final deadline.", "2027-01-20 Deadline: X"),
            ("Submission deadline extended to 12th of January 2027!", "2027-01-12 Submission due: X"),
            ("请在1月8日之前提交摘要。", "2027-01-08 Abstract due: X"),
            ("投稿截止日期：2027年2月15日", "2027-02-15 Submission due: X"),
            ("Could you send comments by 2027-01-05?", "2027-01-05 Deadline: X"),
        ] {
            assert_eq!(read("Fwd: X", s).first().map(String::as_str), Some(want), "{s}");
        }
    }

    #[test]
    fn leaves_other_days_alone() {
        for s in ["The meeting is on January 11, 2027.", "We measured it until May 3, 2026 and will submit.", "Sale ends January 3! Save 30% off.", "It may 5 times be reviewed by may 5 people.", "Your parcel arrives by January 2.", "Pay $30 by January 9 to complete it.", "I was away until January 4.", "Submitted on December 1, 2026."] {
            assert!(read("X", s).is_empty(), "{s}: {:?}", read("X", s));
        }
        assert!(read("Re: X", "Thanks! On Dec 19, 2026, Bo wrote: Please submit by January 9.").is_empty());
    }
}
