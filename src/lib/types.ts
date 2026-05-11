// ============================================
// Database Types
// ============================================

export interface Thread {
  id: string;
  user_id: string;
  thread_id: string;
  title: string | null;
  summary: string | null;
  category: 'イベント' | '取材' | '営業' | 'その他' | null;
  status: '未対応' | '返信待ち' | '調整中' | '完了';
  company_name: string | null;
  progress: string | null;
  has_calendar_event: boolean;
  is_filtered: boolean;
  has_replied: boolean;
  notes: string | null;
  last_message_at: string | null;
  created_at: string;
}

export interface Message {
  id: string;
  thread_id: string;
  gmail_message_id: string;
  from_email: string | null;
  subject: string | null;
  body: string | null;
  received_at: string | null;
  created_at: string;
}

export interface Token {
  id: string;
  user_id: string;
  access_token: string;
  refresh_token: string;
  expiry_date: string | null;
}

// ============================================
// API Response Types
// ============================================

export interface ThreadAnalysis {
  title: string;
  summary: string;
  category: 'イベント' | '取材' | '営業' | 'その他';
  status: '未対応' | '返信待ち' | '調整中' | '完了';
}

export interface CalendarEventRequest {
  summary: string;
  description?: string;
  start: string; // ISO 8601
  end: string;   // ISO 8601
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}
