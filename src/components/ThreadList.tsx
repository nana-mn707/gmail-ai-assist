'use client';

import { Thread } from '@/lib/types';
import Link from 'next/link';

interface ThreadListProps {
  threads: Thread[];
  onAnalyze: (threadId: string) => void;
  analyzingId: string | null;
}

const categoryColors: Record<string, string> = {
  'イベント': 'bg-purple-100 text-purple-800',
  '取材': 'bg-blue-100 text-blue-800',
  '営業': 'bg-green-100 text-green-800',
  'その他': 'bg-gray-100 text-gray-800',
};

const statusColors: Record<string, string> = {
  '未対応': 'bg-red-100 text-red-800',
  '返信待ち': 'bg-yellow-100 text-yellow-800',
  '調整中': 'bg-orange-100 text-orange-800',
  '完了': 'bg-emerald-100 text-emerald-800',
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  return date.toLocaleDateString('ja-JP', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ThreadList({ threads, onAnalyze, analyzingId }: ThreadListProps) {
  if (threads.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-12 text-center">
        <p className="text-gray-500">メールスレッドがありません。同期ボタンを押してください。</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {threads.map((thread) => (
        <div
          key={thread.id}
          className={`rounded-lg border p-4 transition hover:shadow-md ${
            !thread.has_replied
              ? 'border-red-200 bg-red-50/30'
              : 'border-gray-200 bg-white'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {!thread.has_replied && (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    未返信
                  </span>
                )}
                <Link
                  href={`/threads/${thread.id}`}
                  className="block text-base font-semibold text-gray-900 hover:text-blue-600 truncate"
                >
                  {thread.title || `スレッド: ${thread.thread_id.substring(0, 12)}...`}
                </Link>
              </div>

              {thread.summary && (
                <p className="mt-1 text-sm text-gray-600 line-clamp-2">{thread.summary}</p>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {thread.category && (
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      categoryColors[thread.category] || categoryColors['その他']
                    }`}
                  >
                    {thread.category}
                  </span>
                )}
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    statusColors[thread.status] || statusColors['未対応']
                  }`}
                >
                  {thread.status}
                </span>
                <span className="text-xs text-gray-400">
                  {formatDate(thread.last_message_at)}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 gap-2">
              {!thread.summary && (
                <button
                  onClick={() => onAnalyze(thread.id)}
                  disabled={analyzingId === thread.id}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {analyzingId === thread.id ? '分析中...' : 'AI分析'}
                </button>
              )}
              <Link
                href={`/threads/${thread.id}`}
                className="rounded-md bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-200"
              >
                詳細
              </Link>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
