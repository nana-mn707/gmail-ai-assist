'use client';

import { Message } from '@/lib/types';

interface MessageListProps {
  messages: Message[];
  userEmail: string;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleString('ja-JP', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 社内メンバーの役職マッピング
const KNOWN_MEMBERS: Record<string, string> = {
  'kei wajima': '社長',
};

function extractName(email: string): string {
  // "Name <addr@example.com>" → "Name"
  const match = email.match(/^"?([^"<]+)"?\s*</);
  if (match) return match[1].trim();
  // addr@example.com → addr
  return email.split('@')[0];
}

function getRole(name: string): string | null {
  const key = name.toLowerCase().trim();
  return KNOWN_MEMBERS[key] || null;
}

function isFromUser(fromEmail: string, userEmail: string): boolean {
  const from = fromEmail.toLowerCase();
  const user = userEmail.toLowerCase();
  return from.includes(user) || user.includes(from.replace(/.*</, '').replace(/>.*/, ''));
}

export default function MessageList({ messages, userEmail }: MessageListProps) {
  if (messages.length === 0) {
    return <p className="text-gray-500">メッセージがありません。</p>;
  }

  return (
    <div className="space-y-3">
      {messages.map((msg) => {
        const isMine = isFromUser(msg.from_email || '', userEmail);
        const senderName = msg.from_email ? extractName(msg.from_email) : '不明';
        const role = !isMine ? getRole(senderName) : null;

        return (
          <div
            key={msg.id}
            className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[75%] ${
                isMine
                  ? 'rounded-2xl rounded-tr-sm bg-blue-600 text-white'
                  : 'rounded-2xl rounded-tl-sm bg-white border border-gray-200 text-gray-900'
              }`}
            >
              {/* ヘッダー */}
              <div
                className={`flex items-center justify-between gap-4 px-4 pt-3 pb-1 ${
                  isMine ? 'text-blue-100' : 'text-gray-400'
                }`}
              >
                <span className="text-xs font-medium truncate flex items-center gap-1.5">
                  {isMine ? 'あなた' : senderName}
                  {role && (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-300">
                      {role}
                    </span>
                  )}
                </span>
                <span className="text-xs whitespace-nowrap">
                  {formatDate(msg.received_at)}
                </span>
              </div>

              {/* 件名 */}
              {msg.subject && (
                <div
                  className={`px-4 pb-1 text-xs font-semibold ${
                    isMine ? 'text-blue-200' : 'text-gray-500'
                  }`}
                >
                  {msg.subject}
                </div>
              )}

              {/* 本文 */}
              <div
                className={`px-4 pb-3 text-sm whitespace-pre-wrap break-words max-h-60 overflow-y-auto ${
                  isMine ? 'text-white' : 'text-gray-700'
                }`}
              >
                {msg.body || '(本文なし)'}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
