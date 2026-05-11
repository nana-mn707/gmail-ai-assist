// サイドパネルをGmailでのみ有効化
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Gmailタブでのみサイドパネルを有効に
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!tab.url) return;
  const isGmail = tab.url.startsWith('https://mail.google.com');
  await chrome.sidePanel.setOptions({
    tabId,
    path: 'sidepanel.html',
    enabled: isGmail,
  });
});

// content scriptからのメッセージを受信してサイドパネルに転送
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GMAIL_THREAD_CHANGED') {
    // サイドパネルに転送
    chrome.runtime.sendMessage(message).catch(() => {
      // サイドパネルが開いていない場合は無視
    });
  }
  return false;
});
