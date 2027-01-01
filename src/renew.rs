//! Puts a new version into the folder of the app on a Mac. The folder itself stays the same one.
//! The Dock and the aliases remember that folder. With another folder in its place, an icon that was kept in the Dock no longer belongs to the app.
use std::ffi::CString;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};

/// The folder "Scholia.app" that runs now.
pub fn bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    let app = exe.ancestors().nth(3)?;
    (app.extension()? == "app" && exe.strip_prefix(app).ok()?.starts_with("Contents/MacOS")).then(|| app.to_path_buf())
}

/// `packed` is the signed archive of the new version, already checked. If anything fails, the app is as it was.
pub fn contents(app: &Path, packed: &[u8], version: &str) -> Result<(), String> {
    let fail = |e: std::io::Error| e.to_string();
    let here = app.metadata().map_err(fail)?.dev();
    // Both have to be on the same disk, so that they can change places in one step.
    let root = [Some(std::env::temp_dir()), app.parent().map(Path::to_path_buf)].into_iter().flatten().find(|d| d.metadata().is_ok_and(|m| m.dev() == here)).ok_or("no place on the same disk")?;
    let dir = tempfile::Builder::new().prefix("scholia-new").tempdir_in(root).map_err(fail)?;
    tar::Archive::new(flate2::read::GzDecoder::new(packed)).unpack(dir.path()).map_err(fail)?;
    let new = std::fs::read_dir(dir.path()).map_err(fail)?.flatten().map(|f| f.path()).find(|p| p.extension().is_some_and(|e| e == "app")).ok_or("no app in the archive")?.join("Contents");
    let list = std::fs::read_to_string(new.join("Info.plist")).map_err(fail)?;
    let name = std::env::current_exe().map_err(fail)?;
    let program = if cfg!(test) { "scholia".into() } else { name.file_name().unwrap_or_default().to_os_string() };
    if !list.contains(&format!("<string>{version}</string>")) || !new.join("MacOS").join(program).is_file() {
        return Err("the archive is not the version that was asked for".into());
    }
    let c = |p: &Path| CString::new(p.as_os_str().as_bytes()).map_err(|e| e.to_string());
    let (a, b) = (c(&new)?, c(&app.join("Contents"))?);
    // SAFETY: both are valid C strings that live through the call.
    if unsafe { libc::renamex_np(a.as_ptr(), b.as_ptr(), libc::RENAME_SWAP) } != 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    // The system looks at the app again. The old contents go with the temporary folder.
    std::process::Command::new("touch").arg(app).status().ok();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folder_of_the_app_stays() {
        let dir = tempfile::tempdir().unwrap();
        let make = |root: &Path, v: &str| {
            let c = root.join("Scholia.app/Contents");
            std::fs::create_dir_all(c.join("MacOS")).unwrap();
            std::fs::write(c.join("MacOS/scholia"), v).unwrap();
            std::fs::write(c.join("Info.plist"), format!("<string>{v}</string>")).unwrap();
        };
        make(&dir.path().join("old"), "1.0.0");
        make(&dir.path().join("new"), "1.0.1");
        let mut t = tar::Builder::new(flate2::write::GzEncoder::new(vec![], flate2::Compression::fast()));
        t.append_dir_all("Scholia.app", dir.path().join("new/Scholia.app")).unwrap();
        let packed = t.into_inner().unwrap().finish().unwrap();
        let app = dir.path().join("old/Scholia.app");
        let (was, read) = (app.metadata().unwrap().ino(), || std::fs::read_to_string(app.join("Contents/MacOS/scholia")).unwrap());
        assert!(contents(&app, &packed, "1.0.2").is_err() && contents(&app, &packed[..40], "1.0.1").is_err());
        assert_eq!(read(), "1.0.0");
        contents(&app, &packed, "1.0.1").unwrap();
        assert_eq!((read().as_str(), app.metadata().unwrap().ino()), ("1.0.1", was));
    }
}
