fn main() {
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        let host = std::env::var("HOST").unwrap_or_default();
        let target_arch = std::env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
        let same_arch = cfg!(target_os = "linux")
            || target_arch.is_empty()
            || host.starts_with(&target_arch);

        if same_arch
            && std::process::Command::new("pkg-config")
                .args(["--exists", "libraw"])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        {
            if let Ok(out) = std::process::Command::new("pkg-config")
                .args(["--libs-only-L", "libraw"])
                .output()
            {
                let stdout = String::from_utf8_lossy(&out.stdout);
                for flag in stdout.split_whitespace() {
                    if let Some(dir) = flag.strip_prefix("-L") {
                        println!("cargo:rustc-link-search=native={dir}");
                    }
                }
            }
            println!("cargo:rustc-link-lib=raw");
            println!("cargo:rustc-cfg=has_libraw");
        }
    }

    println!("cargo::rustc-check-cfg=cfg(has_libraw)");
    tauri_build::build()
}

