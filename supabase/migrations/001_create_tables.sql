-- gen_random_uuid() is built-in on modern PostgreSQL / Supabase

-- ============================================
-- tokens テーブル: Google OAuth トークン管理
-- ============================================
CREATE TABLE tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expiry_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- ============================================
-- threads テーブル: メールスレッド管理
-- ============================================
CREATE TABLE threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  thread_id TEXT NOT NULL,
  title TEXT,
  summary TEXT,
  category TEXT CHECK (category IN ('イベント', '取材', '営業', 'その他')),
  status TEXT DEFAULT '未対応' CHECK (status IN ('未対応', '返信待ち', '調整中', '完了')),
  last_message_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, thread_id)
);

-- ============================================
-- messages テーブル: 個別メッセージ
-- ============================================
CREATE TABLE messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  gmail_message_id TEXT NOT NULL,
  from_email TEXT,
  subject TEXT,
  body TEXT,
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(gmail_message_id)
);

-- ============================================
-- インデックス
-- ============================================
CREATE INDEX idx_threads_user_id ON threads(user_id);
CREATE INDEX idx_threads_last_message_at ON threads(last_message_at DESC);
CREATE INDEX idx_messages_thread_id ON messages(thread_id);
CREATE INDEX idx_tokens_user_id ON tokens(user_id);

-- ============================================
-- RLS (Row Level Security)
-- ============================================
ALTER TABLE tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- tokens: ユーザー自身のトークンのみアクセス可
CREATE POLICY "Users can manage own tokens"
  ON tokens FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- threads: ユーザー自身のスレッドのみアクセス可
CREATE POLICY "Users can manage own threads"
  ON threads FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- messages: ユーザー自身のスレッドのメッセージのみアクセス可
CREATE POLICY "Users can view own messages"
  ON messages FOR ALL
  USING (
    thread_id IN (
      SELECT id FROM threads WHERE user_id = auth.uid()
    )
  );

-- ============================================
-- Service Role用ポリシー (Edge Functions用)
-- ============================================
CREATE POLICY "Service role full access on tokens"
  ON tokens FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Service role full access on threads"
  ON threads FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Service role full access on messages"
  ON messages FOR ALL
  USING (true)
  WITH CHECK (true);
