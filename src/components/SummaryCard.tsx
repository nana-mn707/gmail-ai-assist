'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Thread } from '@/lib/types';

interface SummaryCardProps {
  thread: Thread;
  onUpdate?: () => void;
}

const categoryColors: Record<string, string> = {
  'イベント': 'bg-purple-100 text-purple-800 border-purple-200',
  '取材': 'bg-blue-100 text-blue-800 border-blue-200',
  '営業': 'bg-green-100 text-green-800 border-green-200',
  'その他': 'bg-gray-100 text-gray-800 border-gray-200',
};

const statusColors: Record<string, string> = {
  '未対応': 'bg-red-50 text-red-700 border-red-200',
  '返信待ち': 'bg-yellow-50 text-yellow-700 border-yellow-200',
  '調整中': 'bg-orange-50 text-orange-700 border-orange-200',
  '完了': 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function buildGmailUrl(threadId: string): string {
  return `https://mail.google.com/mail/u/0/#inbox/${threadId}`;
}

export default function SummaryCard({ thread, onUpdate }: SummaryCardProps) {
  const [notes, setNotes] = useState(thread.notes || '');
  const [hasCalendar, setHasCalendar] = useState(thread.has_calendar_event || false);
  const [saving, setSaving] = useState(false);
  const [parentThread, setParentThread] = useState<Thread | null>(null);
  const [childThreads, setChildThreads] = useState<Thread[]>([]);
  const supabase = createClient();

  // 紐づけスレッド取得
  const fetchLinks = useCallback(async () => {
    // 依頼元（親）を取得
    const { data: asChild } = await supabase
      .from('thread_links')
      .select('parent_thread_id')
      .eq('child_thread_id', thread.id);

    if (asChild && asChild.length > 0) {
      const { data: pt } = await supabase
        .from('threads')
        .select('*')
        .eq('id', asChild[0].parent_thread_id)
        .single();
      if (pt) setParentThread(pt);
    }

    // 対応メール（子）を取得
    const { data: asParent } = await supabase
      .from('thread_links')
      .select('child_thread_id')
      .eq('parent_thread_id', thread.id);

    if (asParent && asParent.length > 0) {
      const children: Thread[] = [];
      for (const row of asParent) {
        const { data: ct } = await supabase
          .from('threads')
          .select('*')
          .eq('id', row.child_thread_id)
          .single();
        if (ct) children.push(ct);
      }
      setChildThreads(children);
    }
  }, [supabase, thread.id]);

  useEffect(() => {
    fetchLinks();
  }, [fetchLinks]);

  // notes/calendarが外部更新された場合に同期
  useEffect(() => {
    setNotes(thread.notes || '');
    setHasCalendar(thread.has_calendar_event || false);
  }, [thread.notes, thread.has_calendar_event]);

  const saveField = async (field: 'notes' | 'has_calendar_event', value: unknown) => {
    setSaving(true);
    await fetch('/api/threads/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId: thread.id, [field]: value }),
    });
    setSaving(false);
    onUpdate?.();
  };

  if (!thread.summary) {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <p className="text-sm text-gray-500">
          まだ分析されていません。「AI分析」ボタンを押してください。
        </p>
      </div>
    );
  }

  const rows: { label: string; value: React.ReactNode }[] = [
    {
      label: 'ステータス',
      value: (
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            statusColors[thread.status] || statusColors['未対応']
          }`}
        >
          {thread.status}
        </span>
      ),
    },
    {
      label: '日付',
      value: formatDate(thread.last_message_at),
    },
    {
      label: '会社名',
      value: thread.company_name || '-',
    },
    {
      label: '部類',
      value: thread.category ? (
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            categoryColors[thread.category] || categoryColors['その他']
          }`}
        >
          {thread.category}
        </span>
      ) : '-',
    },
    {
      label: 'タイトル',
      value: <span className="font-medium">{thread.title || '-'}</span>,
    },
    {
      label: '内容',
      value: thread.summary || '-',
    },
    {
      label: '進捗',
      value: thread.progress || '-',
    },
    {
      label: '元メールURL',
      value: parentThread ? (
        <a
          href={buildGmailUrl(parentThread.thread_id)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline text-xs"
        >
          {parentThread.title || '依頼元メール'} — Gmailで開く
        </a>
      ) : (
        <span className="text-xs text-gray-400">
          未紐づけ（関連スレッドから「依頼元を紐づけ」で設定）
        </span>
      ),
    },
    {
      label: 'やり取りメールURL',
      value: childThreads.length > 0 ? (
        <div className="space-y-1">
          {childThreads.map((ct) => (
            <a
              key={ct.id}
              href={buildGmailUrl(ct.thread_id)}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-blue-600 hover:underline text-xs"
            >
              {ct.title || '対応メール'} — Gmailで開く
            </a>
          ))}
        </div>
      ) : (
        <a
          href={buildGmailUrl(thread.thread_id)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline text-xs"
        >
          このスレッド — Gmailで開く
        </a>
      ),
    },
    {
      label: 'カレンダー記載',
      value: (
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={hasCalendar}
            onChange={(e) => {
              setHasCalendar(e.target.checked);
              saveField('has_calendar_event', e.target.checked);
            }}
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <span className="text-sm">{hasCalendar ? 'あり' : 'なし'}</span>
        </label>
      ),
    },
  ];

  return (
    <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
      <div className="border-b border-gray-100 bg-gray-50 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-gray-700">詳細情報</h3>
      </div>

      <div className="divide-y divide-gray-100">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[140px_1fr] px-4 py-2.5">
            <dt className="text-xs font-medium text-gray-500 pt-0.5">{row.label}</dt>
            <dd className="text-sm text-gray-900">{row.value}</dd>
          </div>
        ))}

        {/* 備考（編集可能） */}
        <div className="grid grid-cols-[140px_1fr] px-4 py-2.5">
          <dt className="text-xs font-medium text-gray-500 pt-1.5">備考等</dt>
          <dd>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => saveField('notes', notes)}
              rows={2}
              placeholder="メモを入力..."
              className="w-full rounded-md border border-gray-200 px-2.5 py-1.5 text-sm text-gray-900 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none"
            />
            {saving && (
              <span className="text-[10px] text-gray-400">保存中...</span>
            )}
          </dd>
        </div>
      </div>
    </div>
  );
}
