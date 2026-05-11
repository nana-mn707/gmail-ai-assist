'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Thread, Message } from '@/lib/types';
import Header from '@/components/Header';
import SummaryCard from '@/components/SummaryCard';
import MessageList from '@/components/MessageList';
import ReplyGenerator from '@/components/ReplyGenerator';
import CalendarButton from '@/components/CalendarButton';
import LinkedThreads from '@/components/LinkedThreads';
import Link from 'next/link';

export default function ThreadDetailPage() {
  const params = useParams();
  const router = useRouter();
  const threadId = params.id as string;

  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  const supabase = createClient();

  const fetchData = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login');
      return;
    }
    if (user.email) setUserEmail(user.email);

    const [threadResult, messagesResult] = await Promise.all([
      supabase.from('threads').select('*').eq('id', threadId).single(),
      supabase
        .from('messages')
        .select('*')
        .eq('thread_id', threadId)
        .order('received_at', { ascending: true }),
    ]);

    if (threadResult.data) setThread(threadResult.data);
    if (messagesResult.data) setMessages(messagesResult.data);
    setLoading(false);
  }, [supabase, threadId, router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      const res = await fetch('/api/threads/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId }),
      });
      if (res.ok) {
        await fetchData();
      }
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="mx-auto max-w-4xl px-4 py-8 text-center">
          <p className="text-gray-500">スレッドが見つかりません。</p>
          <Link href="/dashboard" className="mt-4 inline-block text-blue-600 hover:underline">
            ダッシュボードに戻る
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="mx-auto max-w-4xl px-4 py-6">
        {/* Breadcrumb */}
        <div className="mb-4">
          <Link
            href="/dashboard"
            className="text-sm text-blue-600 hover:underline"
          >
            &larr; ダッシュボードに戻る
          </Link>
        </div>

        {/* Thread Header */}
        <div className="mb-6">
          <h1 className="text-xl font-bold text-gray-900">
            {thread.title || `スレッド: ${thread.thread_id.substring(0, 20)}...`}
          </h1>
          {!thread.summary && (
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="mt-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              {analyzing ? 'AI分析中...' : 'AI分析を実行'}
            </button>
          )}
        </div>

        {/* 詳細情報 */}
        <div className="mb-6">
          <SummaryCard thread={thread} onUpdate={fetchData} />
        </div>

        {/* 関連スレッド */}
        <div className="mb-6">
          <LinkedThreads threadId={threadId} />
        </div>

        {/* Actions */}
        <div className="mb-6 grid gap-4 md:grid-cols-2">
          <ReplyGenerator threadId={threadId} />
          <CalendarButton threadId={threadId} />
        </div>

        {/* Messages */}
        <div>
          <h2 className="mb-3 text-lg font-semibold text-gray-900">
            メッセージ ({messages.length}件)
          </h2>
          <MessageList messages={messages} userEmail={userEmail} />
        </div>
      </main>
    </div>
  );
}
