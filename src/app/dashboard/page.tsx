'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Thread } from '@/lib/types';
import Header from '@/components/Header';
import ThreadList from '@/components/ThreadList';

export default function DashboardPage() {
  const router = useRouter();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');

  const supabase = useMemo(() => createClient(), []);

  const fetchThreads = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login');
      return;
    }

    const { data, error: fetchError } = await supabase
      .from('threads')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_filtered', false)
      .order('last_message_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setThreads(data || []);
    }
    setLoading(false);
  }, [supabase, router]);

  useEffect(() => {
    fetchThreads();
  }, [fetchThreads]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    let round = 1;

    try {
      let hasMore = true;
      while (hasMore) {
        setSyncProgress(`同期中... (バッチ ${round})`);
        const res = await fetch('/api/gmail', { method: 'POST' });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || 'Gmail同期に失敗しました');

        hasMore = data.hasMore === true;
        if (hasMore) {
          setSyncProgress(`バッチ ${round} 完了 (残り約${data.remaining}スレッド)... 続行中`);
          round++;
        }
        await fetchThreads();
      }
      setSyncProgress('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncing(false);
      setSyncProgress('');
    }
  };

  const handleAnalyze = async (threadId: string) => {
    setAnalyzingId(threadId);

    try {
      const res = await fetch('/api/threads/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || '分析に失敗しました');

      await fetchThreads();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleAnalyzeAll = async () => {
    const unanalyzed = threads.filter((t) => !t.summary);
    for (const thread of unanalyzed) {
      await handleAnalyze(thread.id);
    }
  };

  const unrepliedCount = threads.filter((t) => !t.has_replied).length;

  const filteredThreads =
    filter === 'all'
      ? threads
      : filter === '未返信'
        ? threads.filter((t) => !t.has_replied)
        : threads.filter((t) => t.category === filter || t.status === filter);

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="mx-auto max-w-4xl px-4 py-6">
        {/* Actions */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">メールスレッド</h1>
            <p className="text-sm text-gray-500">{threads.length} 件のスレッド</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleSync}
              disabled={syncing}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              {syncing ? (syncProgress || 'Gmail同期中...') : 'Gmail同期'}
            </button>
            {threads.some((t) => !t.summary) && (
              <button
                onClick={handleAnalyzeAll}
                disabled={!!analyzingId}
                className="rounded-md bg-purple-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-purple-700 disabled:opacity-50"
              >
                一括AI分析
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="mb-4 flex flex-wrap gap-2">
          {['all', '未返信', 'イベント', '取材', '営業', 'その他', '未対応', '返信待ち', '調整中', '完了'].map(
            (f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filter === f
                    ? f === '未返信' ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
                    : f === '未返信'
                      ? 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                      : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                {f === 'all' ? 'すべて' : f}
                {f === '未返信' && unrepliedCount > 0 && (
                  <span className="ml-1 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1">
                    {unrepliedCount}
                  </span>
                )}
              </button>
            )
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 rounded-md bg-red-50 p-4 text-sm text-red-700">
            <button onClick={() => setError(null)} className="float-right font-bold">
              &times;
            </button>
            {error}
          </div>
        )}

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : (
          <ThreadList
            threads={filteredThreads}
            onAnalyze={handleAnalyze}
            analyzingId={analyzingId}
          />
        )}
      </main>
    </div>
  );
}
