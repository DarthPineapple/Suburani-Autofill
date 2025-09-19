// background.js - MV3 service worker

// background.js - MV3 service worker

// The background service worker now only handles messages from the content script.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  // simple ping
  if (msg.ping === 'are_you_there') {
    sendResponse({ pong: true });
    return;
  }

  if (msg.from === 'content_script') {
    console.log('background received from content script:', msg.event, msg.url);
    if (msg.event === 'page_loaded') {
      chrome.storage.local.set({ lastSuburaniContentLoad: Date.now() });
      sendResponse({ ack: true });
      return;
    }
  }

  // no default action
});
