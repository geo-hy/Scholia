//! Passwords of mailboxes and keys of models. On the Mac all of them are one item of the keychain, as macOS asks
//! for each item, and after each update anew. On Windows nothing is asked, and each has an item of its own.
#[cfg(target_os = "macos")]
use crate::lock;
use crate::Res;

pub const SERVICE: &str = "Scholia";

#[cfg(not(target_os = "macos"))]
fn entry(user: &str) -> Res<keyring::Entry> {
    keyring::Entry::new(SERVICE, user).map_err(|e| format!("The system keychain is not available: {e}"))
}

/// None when there is no such password.
#[cfg(not(target_os = "macos"))]
pub fn get(user: &str) -> Res<Option<String>> {
    match entry(user)?.get_password() {
        Ok(p) => Ok(Some(p)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(not(target_os = "macos"))]
pub fn set(user: &str, password: &str) -> Res<()> {
    entry(user)?.set_password(password).map_err(|e| e.to_string())
}

#[cfg(not(target_os = "macos"))]
pub fn remove(user: &str) -> Res<()> {
    match entry(user)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// The person wants to try again after a no.
#[cfg(not(target_os = "macos"))]
pub fn ask_again() {}

#[cfg(target_os = "macos")]
pub use mac::{ask_again, get, remove, set};

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use security_framework::item::{ItemClass, ItemSearchOptions, Reference, SearchResult};
    use serde::{Deserialize, Serialize};
    use std::collections::BTreeMap;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::Mutex;

    #[derive(Clone, Default, Serialize, Deserialize)]
    pub struct Kept {
        /// The version that made the item. macOS lets only that one read it without a question.
        by: String,
        all: BTreeMap<String, String>,
    }

    pub struct Vault {
        pub service: &'static str,
        pub by: &'static str,
        /// What was read, and the name of the item it is in. Held while macOS asks, so that it asks once for all mailboxes.
        pub kept: Mutex<Option<(Kept, Option<usize>)>>,
        /// How often macOS said no, and the last reason.
        pub no: (AtomicU64, Mutex<String>),
        /// Set when the person pressed Deny. The mailboxes try again by themselves, and macOS must not ask each time.
        pub shut: AtomicBool,
    }

    pub const DENIED: &str = "macOS did not let Scholia read its passwords. Press Try again, then Allow";
    /// The codes of macOS for a press on Deny and for a wrong password of the keychain.
    fn why(e: keyring::Error) -> (String, bool) {
        let code = match &e { keyring::Error::PlatformFailure(x) | keyring::Error::NoStorageAccess(x) => x.downcast_ref::<security_framework::base::Error>().map(|x| x.code()), _ => None };
        if matches!(code, Some(-128 | -25293)) { (DENIED.into(), true) } else { (e.to_string(), false) }
    }

    const NAMES: [&str; 2] = ["All passwords", "All passwords (2)"];
    static VAULT: Vault = Vault { service: SERVICE, by: env!("CARGO_PKG_VERSION"), kept: Mutex::new(None), no: (AtomicU64::new(0), Mutex::new(String::new())), shut: AtomicBool::new(false) };

    impl Vault {
        fn item(&self, user: &str) -> Res<keyring::Entry> {
            keyring::Entry::new(self.service, user).map_err(|e| format!("The system keychain is not available: {e}"))
        }

        /// Finds an item without its contents, which macOS allows without a question.
        fn found(&self, user: &str) -> Vec<Reference> {
            ItemSearchOptions::new().class(ItemClass::generic_password()).service(self.service).account(user).load_refs(true).limit(4).search().unwrap_or_default().into_iter().filter_map(|r| if let SearchResult::Ref(r) = r { Some(r) } else { None }).collect()
        }

        /// True when it is gone. The library for keychains reads an item before it removes it, and macOS would ask for that.
        pub fn drop_item(&self, user: &str) -> bool {
            for r in self.found(user) {
                if let Reference::KeychainItem(i) = r {
                    i.delete();
                }
            }
            self.found(user).is_empty()
        }

        fn noted(&self, e: keyring::Error) -> String {
            let (e, denied) = why(e);
            if denied {
                self.shut.store(true, Ordering::SeqCst);
            }
            e
        }

        fn read(&self) -> Res<(Kept, Option<usize>)> {
            for (i, name) in NAMES.iter().enumerate() {
                match self.item(name)?.get_password() {
                    Ok(t) => return Ok((serde_json::from_str(&t).map_err(|e| e.to_string())?, Some(i))),
                    Err(keyring::Error::NoEntry) => {}
                    Err(e) => return Err(self.noted(e)),
                }
            }
            Ok(Default::default())
        }

        /// The new item is there before the old one goes. An item that this version made can be read by it without a question,
        /// also when the person pressed Allow and not Always Allow.
        fn write(&self, k: &mut Kept, at: &mut Option<usize>) -> Res<()> {
            let own = k.by == self.by;
            k.by = self.by.into();
            let text = serde_json::to_string(k).map_err(|e| e.to_string())?;
            let to = match *at { Some(i) if own => i, Some(i) => 1 - i, None => 0 };
            self.item(NAMES[to])?.set_password(&text).map_err(|e| e.to_string())?;
            if let Some(old) = at.filter(|o| *o != to) {
                if !self.drop_item(NAMES[old]) {
                    self.drop_item(NAMES[to]);
                    return Err("The old item could not be replaced.".into());
                }
            }
            *at = Some(to);
            Ok(())
        }

        fn with<T>(&self, f: impl FnOnce(&Self, &mut Kept, &mut Option<usize>) -> Res<T>) -> Res<T> {
            let before = self.no.0.load(Ordering::SeqCst);
            let mut held = lock(&self.kept);
            if held.is_none() {
                if self.shut.load(Ordering::SeqCst) {
                    return Err(DENIED.into());
                }
                // Somebody pressed Deny while this one waited: that answer is for all that waited.
                if self.no.0.load(Ordering::SeqCst) != before {
                    return Err(lock(&self.no.1).clone());
                }
                match self.read() {
                    Ok((mut k, mut at)) => {
                        if at.is_some() && k.by != self.by {
                            let (k0, at0) = (k.clone(), at);
                            if self.write(&mut k, &mut at).is_err() {
                                (k, at) = (k0, at0);
                            }
                        }
                        *held = Some((k, at));
                    }
                    Err(e) => {
                        *lock(&self.no.1) = e.clone();
                        self.no.0.fetch_add(1, Ordering::SeqCst);
                        return Err(e);
                    }
                }
            }
            let (k, at) = held.as_mut().ok_or("The keychain was not read.")?;
            f(self, k, at)
        }

        pub fn get(&self, user: &str) -> Res<Option<String>> {
            self.with(|v, k, at| {
                if let Some(p) = k.all.get(user) {
                    return Ok(Some(p.clone()));
                }
                // Before 0.33.1 each password had an item of its own. It is taken over once.
                if v.shut.load(Ordering::SeqCst) {
                    return Err(DENIED.into());
                }
                let p = match v.item(user)?.get_password() {
                    Ok(p) => p,
                    Err(keyring::Error::NoEntry) => return Ok(None),
                    Err(e) => return Err(v.noted(e)),
                };
                let mut next = k.clone();
                next.all.insert(user.into(), p.clone());
                if v.write(&mut next, at).is_ok() {
                    *k = next;
                    v.drop_item(user);
                }
                Ok(Some(p))
            })
        }

        pub fn set(&self, user: &str, password: &str) -> Res<()> {
            self.shut.store(false, Ordering::SeqCst);
            self.with(|v, k, at| {
                let mut next = k.clone();
                next.all.insert(user.into(), password.into());
                v.write(&mut next, at)?;
                *k = next;
                v.drop_item(user);
                Ok(())
            })
        }

        pub fn remove(&self, user: &str) -> Res<()> {
            self.with(|v, k, at| {
                if k.all.contains_key(user) {
                    let mut next = k.clone();
                    next.all.remove(user);
                    v.write(&mut next, at)?;
                    *k = next;
                }
                if v.drop_item(user) { Ok(()) } else { Err("The item could not be removed.".into()) }
            })
        }
    }

    pub fn ask_again() { VAULT.shut.store(false, Ordering::SeqCst) }
    pub fn get(user: &str) -> Res<Option<String>> { VAULT.get(user) }
    pub fn set(user: &str, password: &str) -> Res<()> { VAULT.set(user, password) }
    pub fn remove(user: &str) -> Res<()> { VAULT.remove(user) }

    #[cfg(test)]
    mod tests {
        use super::*;
        fn vault(by: &'static str) -> Vault {
            Vault { service: "Scholia test", by, kept: Mutex::new(None), no: (AtomicU64::new(0), Mutex::new(String::new())), shut: AtomicBool::new(false) }
        }

        #[test]
        fn a_no_is_kept_until_the_person_tries_again() {
            let v = vault("1");
            let no = |c| keyring::Error::PlatformFailure(Box::new(security_framework::base::Error::from_code(c)));
            assert_ne!(v.noted(no(-25308)), DENIED);
            assert!(!v.shut.load(Ordering::SeqCst));
            assert_eq!(v.noted(no(-128)), DENIED);
            // Nothing is read, so macOS is not asked.
            assert_eq!(v.get("a@example.org").unwrap_err(), DENIED);
        }

        /// Writes only to items of its own in the keychain, with invented words, and never lets macOS ask.
        /// Run by hand, with VAULT=make, then VAULT=read from a copy with another signature.
        #[test]
        #[ignore]
        fn keychain() {
            let _quiet = security_framework::os::macos::keychain::SecKeychain::disable_user_interaction().unwrap();
            let v = vault("1");
            match std::env::var("VAULT").as_deref() {
                Ok("make") => {
                    v.item("old@example.org").unwrap().set_password("first").unwrap();
                    assert_eq!(v.get("old@example.org").unwrap().as_deref(), Some("first"));
                    assert!(v.found("old@example.org").is_empty());
                    v.set("Gemini key", "second").unwrap();
                    assert_eq!(v.get("none").unwrap(), None);
                    // A later version makes an item of its own.
                    let w = vault("2");
                    assert_eq!(w.get("Gemini key").unwrap().as_deref(), Some("second"));
                    assert!(w.found(NAMES[0]).is_empty() && !w.found(NAMES[1]).is_empty());
                    w.remove("Gemini key").unwrap();
                    let w = vault("2");
                    assert_eq!(w.get("Gemini key").unwrap(), None);
                    assert_eq!(w.get("old@example.org").unwrap().as_deref(), Some("first"));
                }
                // Another program may not read it, but it may find and remove it without a question.
                Ok("read") => {
                    println!("read: {:?}", v.get("old@example.org").map(|_| "read"));
                    assert!(!v.found(NAMES[1]).is_empty());
                    assert!(v.drop_item(NAMES[1]) && v.drop_item(NAMES[0]));
                }
                _ => {}
            }
        }
    }
}
