# Vendored copy of on-selected-text 0.1.6

Upstream: https://github.com/uxiew/on-selected-text (MIT OR Apache-2.0, by yetone and contributors).

Local patch, applied through `[patch.crates-io]` in `src-tauri/Cargo.toml`:

- macOS `active_app_name()` uses `objc2-app-kit` `NSWorkspace.frontmostApplication` instead of
  `active-win-pos-rs`. The latter depends on `appkit-nsworkspace-bindings`, whose bindgen 0.68
  build script segfaults against the Xcode 26 / clang 21 macOS SDK.

- macOS always queries AX first and tries the native clipboard transaction after an empty AX result.
  A non-empty AXSelectedText wins over stale/zero range metadata. Removed per-app provider caching
  because one window's fallback strategy is not evidence about another window's current selection.

Before removing this vendor copy, verify both the Xcode SDK compatibility and these selection
semantics against the replacement upstream implementation.
