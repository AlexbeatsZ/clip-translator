# UI / UX

Read this before changing `src/` (settings window, result panel) or `src-tauri/src/overlay.rs`.

## Principles

- Native-feeling utility, not a landing page: system font, 13px base, grouped rows like macOS System Settings, light/dark from `prefers-color-scheme`. No marketing copy, no decorative illustrations.
- The app lives in the menu bar / tray. Closing the settings window hides it; macOS switches to `Accessory` activation policy (no Dock icon) while settings are closed and back to `Regular` while open.
- First launch (no API key stored) opens settings; later launches start silently. A second launch focuses the existing instance (single-instance plugin).

## Settings window (`src/settings/`)

- Sidebar: 通用 / 翻译服务 / 图片翻译 / 关于. A dot marks 翻译服务 when the active provider has no key.
- 通用 starts with a readiness card: either "已就绪" (with a "翻译剪贴板" test button) or a to-do list (missing key, missing Accessibility permission) with one action each.
- Shortcut recorder uses `KeyboardEvent.code` (physical key), never `event.key` — ⌥T yields "†" on macOS. It suspends the registered global hotkey while recording so pressing the current combination does not start a translation. A shortcut needs ⌘/⌃/⌥ (or Ctrl/Alt/Win), except F-keys.
- Provider key: password field → save to OS vault → automatic test request ("Hello, world!") with inline result. Configured keys show 测试连接 / 更换 / 移除 (two-step confirm). Keys are never read back into the UI.
- Preferences save immediately on change; there is no Save button.

## Result panel (`src/result/ResultPanel.tsx`, `src-tauri/src/overlay.rs`)

- Opens next to the mouse cursor on the cursor's monitor, flips above the cursor near the bottom edge, and is clamped to the work area.
- Sizes itself to content: the web view measures its natural height and calls `fit_result_panel`; the backend keeps the top-left corner and re-clamps to the screen. Text results are 420pt wide; image results follow the image's point width (400–720pt).
- Never takes focus when shown (macOS non-activating `NSPanel`, joins full-screen Spaces). Closes on Esc (once focused), the × button, or any click in another app (global mouse-down monitor; does not need Accessibility). The pin button keeps it open.
- States: loading (Material 3 circular/indeterminate linear progress + optional image pipeline track), editable text result, image result, error. Each request carries a `requestId`; stale progress/results are ignored on both sides.
- Text result: editable 原文 textarea → language route + filled 翻译 button → translation → footer with provider name, 复制原文 (text) and 复制译文 (filled). Source and translation share the same 15px system font, weight, line-height and on-surface color. Source grows to 240px and then scrolls internally.
- Clear source with the trailing 清空原文 icon; also clear the old translation/error, cancel its pending UI update, and focus the textarea. Keep empty translation disabled. Enter inserts a newline; ⌘/Ctrl+Enter submits except during IME composition.
- Translate and language changes use the current edited draft through `translate_text`; retry also uses that draft, without recapturing the clipboard. Editing/clearing during a request invalidates its result. Allow editing while loading and never replace the editor with a loading screen.
- An empty selection + empty clipboard opens the same editor with the saved provider/languages, so manual translation is available without copying anything.
- Panel styling follows Material 3: tonal surfaces, purple primary, 16px content shapes, pill buttons, circular icon state layers, light/dark tokens, and eased indeterminate progress. Honor prefers-reduced-motion. Keep these tokens scoped to the result panel.
- Image result: segmented 译图 / 原图 / 文字; actions 复制译图, 保存 (to Downloads, with 显示 link). If translation fails the OCR text is still viewable and copyable. If reconstruction fails the result falls back to text with a notice.
- Errors carry an `errorCode`: `missing-key` offers "配置 … 密钥" (opens settings), `no-input` opens the manual editor, others offer 重试.

## Previewing the UI without the desktop shell

`pnpm dev` and open `http://localhost:1420/` in a browser: `src/lib/mock.ts` stands in for the backend (dev builds only).

- Settings: `?configured=0` (no key), `&ax=denied`, `&platform=windows`.
- Panel: `?view=result&mock=text|long|image|ocr|loading|missing-key|no-input`.

Dev builds also forward web-view errors and a boot line to the `tauri dev` terminal as `[webview] …` (see `src/main.tsx`, `vite.config.ts`).

## Regression checks

- `pnpm test:panel` runs Playwright against the dev mock with the installed Chrome channel. Covers draft translation, matching source/result typography, clear during a request, keyboard submission, empty-input editing, language changes, long text and reduced motion.
- `cargo test --test native-input -- --ignored --nocapture captures_foreground_input` needs a foreground fixture and `CLIPLINGO_EXPECT_SOURCE`, `CLIPLINGO_EXPECT_TEXT`, `CLIPLINGO_EXPECT_CLIPBOARD`. Back up/restore the user's complete clipboard around the fixture; ordinary test runs skip this OS-dependent test.
- Windows: `cargo test --locked --test native-panel -- --ignored --nocapture` opens a real panel and checks native HWND visibility across repeated show/hide cycles, including pinned and repeated-hide cases, and verifies that showing it keeps the foreground window. It does not capture input or call a translation provider. Requires an unlocked desktop; skipped by ordinary tests. Test executables embed the Common Controls v6 dependency required by Wry.
- macOS direct-copy fixture: `cargo test -p on-selected-text --lib -- --ignored --nocapture native_copy_reads_current_selection_and_restores_clipboard`, with `CLIPLINGO_EXPECT_TEXT` and the same clipboard-preserving foreground fixture. This tests native copy separately from AX.
