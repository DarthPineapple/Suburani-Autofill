# Suburani Visit Detector

A minimal Chrome/Edge MV3 extension where a content script runs on the Suburani activity page and notifies a lightweight background service worker.

## Files

- `manifest.json` - extension manifest (MV3).
- `background.js` - background service worker that listens to tab updates and activations.
- `content_script.js` - content script injected into the Suburani page that notifies the background when the page loads.

## Install (developer mode)

1. Open `chrome://extensions` in Chrome (or `edge://extensions` in Edge).
2. Enable "Developer mode" in the top-right.
3. Click "Load unpacked" and choose this folder: the workspace root where `manifest.json` lives.
4. Visit `https://hands-up-education.org/suburani_full/activities/vt.html`.

To view logs:

- Page console: open DevTools on the Suburani page (Inspect) to see `Suburani content script running` and any content-script logs.
- Background/service worker console: open `chrome://extensions`, click the "service worker" link for the extension to view background logs such as `background received from content script: page_loaded ...`.

## Notes

This uses `host_permissions` for `https://hands-up-education.org/suburani_full/activities/vt.html` and `storage` permission to persist timestamps. The background has been simplified to only handle messages from the content script.
