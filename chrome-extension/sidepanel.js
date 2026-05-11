const SUPABASE_URL = 'https://mwmnavoivqmoetivkrve.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im13bW5hdm9pdnFtb2V0aXZrcnZlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3OTk0NTIsImV4cCI6MjA4OTM3NTQ1Mn0.lOMUiW0VepA8ie1_Rt9_-r_u0q5rTDDEyzYUzcsISIg';

let currentSession = null;
let currentThread = null;
let saveTimeout = null;

// ---- Supabase REST helpers ----

async function supabaseGet(table, params = '') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${currentSession.access_token}`,
    },
  });
  return res.json();
}

async function supabaseUpdate(table, id, data) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}`, {
    method: 'PATCH',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${currentSession.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(data),
  });
  return res.ok;
}

// ---- セッション管理 ----

async function loadSession() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['supabase_session'], (result) => {
      resolve(result.supabase_session || null);
    });
  });
}

async function saveSession(session) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ supabase_session: session }, resolve);
  });
}

async function clearSession() {
  return new Promise((resolve) => {
    chrome.storage.local.remove(['supabase_session'], resolve);
  });
}

// Google OAuth via chrome.identity
async function loginWithGoogle() {
  const btn = document.getElementById('google-login-btn');
  const errEl = document.getElementById('login-error');
  btn.disabled = true;
  btn.textContent = 'ログイン中...';
  errEl.style.display = 'none';

  try {
    const redirectUrl = chrome.identity.getRedirectURL();

    // Supabase OAuth URL
    const authUrl = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}&scopes=${encodeURIComponent('https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar.events')}`;

    // Chrome Identity APIでOAuth実行
    const responseUrl = await new Promise((resolve, reject) => {
      chrome.identity.launchWebAuthFlow(
        { url: authUrl, interactive: true },
        (url) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(url);
          }
        }
      );
    });

    // レスポンスURLからトークンを抽出
    const hashParams = new URLSearchParams(responseUrl.split('#')[1] || '');
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');

    if (!accessToken) {
      throw new Error('アクセストークンの取得に失敗しました');
    }

    // ユーザー情報を取得
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const user = await userRes.json();

    const session = {
      access_token: accessToken,
      refresh_token: refreshToken,
      user: { id: user.id, email: user.email },
    };

    await saveSession(session);
    currentSession = session;
    showView('main-view');
    document.getElementById('user-email').textContent = user.email || '';
    showState('empty-state');
  } catch (e) {
    errEl.textContent = e.message;
    errEl.style.display = '';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Googleでログイン';
  }
}

// トークンのリフレッシュ
async function refreshSession() {
  if (!currentSession?.refresh_token) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: currentSession.refresh_token }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    currentSession.access_token = data.access_token;
    currentSession.refresh_token = data.refresh_token;
    await saveSession(currentSession);
    return true;
  } catch {
    return false;
  }
}

// ---- UI切替 ----

function showView(viewId) {
  ['login-view', 'main-view'].forEach((id) => {
    document.getElementById(id).style.display = id === viewId ? '' : 'none';
  });
}

function showState(stateId) {
  ['empty-state', 'loading-state', 'thread-detail', 'not-found-state'].forEach((id) => {
    document.getElementById(id).style.display = id === stateId ? '' : 'none';
  });
}

// ---- スレッド詳細表示 ----

const statusBadge = {
  '未対応': 'badge-red',
  '返信待ち': 'badge-yellow',
  '調整中': 'badge-orange',
  '完了': 'badge-green',
};

const categoryBadge = {
  'イベント': 'badge-purple',
  '取材': 'badge-blue',
  '営業': 'badge-green',
  'その他': 'badge-gray',
};

function formatDate(dateStr) {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('ja-JP', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
}

function renderThread(thread) {
  currentThread = thread;

  document.getElementById('d-replied').innerHTML = thread.has_replied
    ? '<span class="badge badge-green">返信済み</span>'
    : '<span class="badge badge-unreplied">未返信</span>';

  const sc = statusBadge[thread.status] || 'badge-gray';
  document.getElementById('d-status').innerHTML = `<span class="badge ${sc}">${thread.status}</span>`;

  document.getElementById('d-date').textContent = formatDate(thread.last_message_at);
  document.getElementById('d-company').textContent = thread.company_name || '-';

  const catEl = document.getElementById('d-category');
  if (thread.category) {
    const cc = categoryBadge[thread.category] || 'badge-gray';
    catEl.innerHTML = `<span class="badge ${cc}">${thread.category}</span>`;
  } else {
    catEl.textContent = '-';
  }

  document.getElementById('d-title').textContent = thread.title || '-';
  document.getElementById('d-summary').textContent = thread.summary || '-';
  document.getElementById('d-progress').textContent = thread.progress || '-';

  const calCheckbox = document.getElementById('d-calendar');
  calCheckbox.checked = thread.has_calendar_event || false;
  document.getElementById('d-calendar-text').textContent = calCheckbox.checked ? 'あり' : 'なし';

  document.getElementById('analyze-section').style.display = thread.summary ? 'none' : '';
  document.getElementById('d-notes').value = thread.notes || '';

  showState('thread-detail');
}

async function loadThread({ subject, sender }) {
  if (!currentSession) return;
  if (!subject && !sender) {
    showState('empty-state');
    return;
  }
  showState('loading-state');

  try {
    let threads = null;

    // 件名でDB検索（部分一致）
    if (subject) {
      // 件名の前後空白を除去し、Supabase ilike用にエスケープ
      const q = subject.replace(/[%_]/g, '\\$&');
      threads = await supabaseGet('threads',
        `title=ilike.*${encodeURIComponent(q)}*&is_filtered=eq.false&select=*&order=last_message_at.desc&limit=1`
      );
    }

    // 401の場合はトークンをリフレッシュしてリトライ
    if (threads && (threads.code === 'PGRST301' || threads.message?.includes('JWT'))) {
      const refreshed = await refreshSession();
      if (refreshed) {
        if (subject) {
          const q = subject.replace(/[%_]/g, '\\$&');
          threads = await supabaseGet('threads',
            `title=ilike.*${encodeURIComponent(q)}*&is_filtered=eq.false&select=*&order=last_message_at.desc&limit=1`
          );
        }
      } else {
        await clearSession();
        currentSession = null;
        showView('login-view');
        return;
      }
    }

    // 件名で見つからなければメッセージの件名で検索
    if ((!Array.isArray(threads) || threads.length === 0) && subject) {
      const q = subject.replace(/[%_]/g, '\\$&');
      // messagesテーブルのsubjectで検索
      const messages = await supabaseGet('messages',
        `subject=ilike.*${encodeURIComponent(q)}*&select=thread_id&limit=1`
      );
      if (Array.isArray(messages) && messages.length > 0) {
        threads = await supabaseGet('threads',
          `id=eq.${messages[0].thread_id}&is_filtered=eq.false&select=*`
        );
      }
    }

    if (Array.isArray(threads) && threads.length > 0) {
      renderThread(threads[0]);
    } else {
      showState('not-found-state');
    }
  } catch (e) {
    console.error('Thread load error:', e);
    showState('not-found-state');
  }
}

// ---- イベントハンドラ ----

document.getElementById('google-login-btn').addEventListener('click', loginWithGoogle);

document.getElementById('logout-btn').addEventListener('click', async () => {
  await clearSession();
  currentSession = null;
  currentThread = null;
  showView('login-view');
});

document.getElementById('refresh-btn').addEventListener('click', () => {
  if (currentThread) {
    loadThread({ subject: currentThread.title, sender: null });
  } else {
    fetchCurrentThread();
  }
});

document.getElementById('analyze-btn').addEventListener('click', async () => {
  if (!currentThread || !currentSession) return;
  const btn = document.getElementById('analyze-btn');
  btn.disabled = true;
  btn.textContent = 'AI分析中...';

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/analyze-thread`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${currentSession.access_token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ threadId: currentThread.id }),
    });
    if (res.ok) {
      await loadThread({ subject: currentThread.title, sender: null });
    } else {
      const data = await res.json();
      alert('分析失敗: ' + (data.error || res.status));
    }
  } catch (e) {
    alert('分析エラー: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'AI分析を実行';
  }
});

document.getElementById('d-calendar').addEventListener('change', async (e) => {
  const checked = e.target.checked;
  document.getElementById('d-calendar-text').textContent = checked ? 'あり' : 'なし';
  if (currentThread) {
    await supabaseUpdate('threads', currentThread.id, { has_calendar_event: checked });
  }
});

document.getElementById('d-notes').addEventListener('input', () => {
  clearTimeout(saveTimeout);
  document.getElementById('save-status').textContent = '';
  saveTimeout = setTimeout(async () => {
    if (!currentThread) return;
    document.getElementById('save-status').textContent = '保存中...';
    const notes = document.getElementById('d-notes').value;
    const ok = await supabaseUpdate('threads', currentThread.id, { notes });
    document.getElementById('save-status').textContent = ok ? '保存済み' : '保存失敗';
    setTimeout(() => { document.getElementById('save-status').textContent = ''; }, 2000);
  }, 500);
});

// ---- content scriptからのメッセージ受信 ----

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'GMAIL_THREAD_CHANGED') {
    if (message.threadHash) {
      loadThread({ subject: message.subject, sender: message.sender });
    } else {
      showState('empty-state');
      currentThread = null;
    }
  }
});

// ---- アクティブタブからスレッドID取得 ----

async function fetchCurrentThread() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && tab.url.includes('mail.google.com')) {
      // URLハッシュでスレッド表示中か確認
      const hash = new URL(tab.url).hash;
      if (hash) {
        const parts = hash.split('/');
        const lastPart = parts[parts.length - 1];
        if (/^[A-Za-z0-9]{12,}$/.test(lastPart)) {
          // タブタイトルから件名を抽出
          let subject = null;
          if (tab.title && tab.title.includes(' - ') && tab.title.endsWith(' - Gmail')) {
            subject = tab.title.replace(/ - Gmail$/, '').replace(/ - [^ ]+@[^ ]+$/, '').trim();
            if (subject === 'Gmail' || subject === '受信トレイ' || subject === 'Inbox') {
              subject = null;
            }
          }

          // content scriptにも問い合わせ
          chrome.tabs.sendMessage(tab.id, { type: 'GET_CURRENT_THREAD' }, (response) => {
            const s = response?.subject || subject;
            const sender = response?.sender || null;
            if (s || sender) {
              loadThread({ subject: s, sender });
            }
          });
          return;
        }
      }
    }
  } catch (e) {
    console.log('Tab query failed:', e);
  }
}

// ---- 初期化 ----

async function init() {
  const session = await loadSession();
  if (session) {
    currentSession = session;
    // トークンの有効性を確認
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
    });
    if (res.ok) {
      showView('main-view');
      document.getElementById('user-email').textContent = session.user?.email || '';
      showState('empty-state');
      // 現在開いているスレッドを自動取得
      fetchCurrentThread();
    } else {
      const refreshed = await refreshSession();
      if (refreshed) {
        showView('main-view');
        document.getElementById('user-email').textContent = session.user?.email || '';
        showState('empty-state');
        fetchCurrentThread();
      } else {
        await clearSession();
        currentSession = null;
        showView('login-view');
      }
    }
  } else {
    showView('login-view');
  }
}

init();
