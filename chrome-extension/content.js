// GmailのスレッドIDと件名を検知してサイドパネルに通知

let lastThreadHash = null;

function extractThreadHash() {
  const hash = window.location.hash;
  if (!hash) return null;
  const parts = hash.split('/');
  if (parts.length >= 2) {
    const lastPart = parts[parts.length - 1];
    if (/^[A-Za-z0-9]{12,}$/.test(lastPart)) {
      return lastPart;
    }
  }
  return null;
}

function extractSubjectFromDOM() {
  // Gmail のページタイトルから件名を取得: "件名 - email - Gmail"
  const title = document.title;
  if (title && title.includes(' - ') && title.endsWith(' - Gmail')) {
    const subject = title.replace(/ - Gmail$/, '').replace(/ - [^ ]+@[^ ]+$/, '').trim();
    if (subject && subject !== 'Gmail' && subject !== '受信トレイ' && subject !== 'Inbox') {
      return subject;
    }
  }

  // DOM内のh2要素（スレッド件名）を探す
  const h2Elements = document.querySelectorAll('h2');
  for (const h2 of h2Elements) {
    const text = h2.textContent?.trim();
    if (text && text.length > 3 && text.length < 200) {
      return text;
    }
  }

  return null;
}

function extractSenderFromDOM() {
  // 送信者情報をDOMから取得（メールヘッダー部分）
  const emailElements = document.querySelectorAll('[email]');
  if (emailElements.length > 0) {
    return emailElements[0].getAttribute('email');
  }
  return null;
}

function checkThreadChange() {
  const threadHash = extractThreadHash();
  if (threadHash && threadHash !== lastThreadHash) {
    lastThreadHash = threadHash;

    // 少し待ってからDOM情報を取得（ページ遷移アニメーション後）
    setTimeout(() => {
      const subject = extractSubjectFromDOM();
      const sender = extractSenderFromDOM();

      chrome.runtime.sendMessage({
        type: 'GMAIL_THREAD_CHANGED',
        threadHash,
        subject,
        sender,
      }).catch(() => {});
    }, 500);
  } else if (!threadHash && lastThreadHash) {
    lastThreadHash = null;
    chrome.runtime.sendMessage({
      type: 'GMAIL_THREAD_CHANGED',
      threadHash: null,
      subject: null,
      sender: null,
    }).catch(() => {});
  }
}

// サイドパネルからの問い合わせに応答
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_CURRENT_THREAD') {
    const threadHash = extractThreadHash();
    const subject = extractSubjectFromDOM();
    const sender = extractSenderFromDOM();
    sendResponse({ threadHash, subject, sender });
  }
  return true;
});

// URLハッシュ変更の監視
window.addEventListener('hashchange', () => {
  setTimeout(checkThreadChange, 300);
});

// DOM変更の監視（デバウンス付き）
let debounceTimer = null;
const observer = new MutationObserver(() => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(checkThreadChange, 500);
});
observer.observe(document.body, { childList: true, subtree: true });

// 初回チェック
setTimeout(checkThreadChange, 2000);
