# Changelog

All notable changes to this project are documented in this file.

## 2026-12-10

### Added
- **Admin clipboard image pasting:** Paste screenshots directly from the clipboard via `⌘V` / `Ctrl+V` or the new **Paste Image** button in both New Project and Edit Project views.
- **Automatic proportional image resizing:** Uploaded and pasted screenshots larger than 800×800 are automatically scaled down proportionally in the browser before upload (images already ≤ 800×800 are kept as-is).

### Fixed
- **Admin "+ Upload Images" button bug:** Removed `:where(:not(:focus-within, :active))` from `.visually-hidden` and separated the file `<input>` and `<label for="...">` inside `.upload-control` so clicking the button no longer flashes the raw native file input or shifts layout mid-click.
- **Preserve unsaved edits during screenshot changes:** Uploading, pasting, or removing screenshots while editing a project now keeps unsaved form fields, captions, and screenshot order intact instead of resetting the form.

### Initial Release
- Launched portfolio microsite with Netlify Database, Netlify Blobs, Netlify Functions, public showcase, and password-protected `/admin` UI.
