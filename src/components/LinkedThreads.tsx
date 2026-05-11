'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Thread } from '@/lib/types';
import Link from 'next/link';

interface LinkedThreadsProps {
  threadId: string;
}

interface LinkedThread {
  id: string;
  role: '依頼元' | '対応';
  thread: Thread;
}

export default function LinkedThreads({ threadId }: LinkedThreadsProps) {
  const [linkedThreads, setLinkedThreads] = useState<LinkedThread[]>([]);
  const [allThreads, setAllThreads] = useState<Thread[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [linkRole, setLinkRole] = useState<'parent' | 'child'>('parent');
  const [searchQuery, setSearchQuery] = useState('');
  const supabase = createClient();

  const fetchLinkedThreads = useCallback(async () => {
    // このスレッドが子（対応メール）の場合 → 親（依頼元）を取得
    const { data: asChild } = await supabase
      .from('thread_links')
      .select('parent_thread_id')
      .eq('child_thread_id', threadId);

    // このスレッドが親（依頼元）の場合 → 子（対応メール）を取得
    const { data: asParent } = await supabase
      .from('thread_links')
      .select('child_thread_id')
      .eq('parent_thread_id', threadId);

    const linked: LinkedThread[] = [];

    if (asChild) {
      for (const row of asChild) {
        const { data: t } = await supabase
          .from('threads')
          .select('*')
          .eq('id', row.parent_thread_id)
          .single();
        if (t) linked.push({ id: row.parent_thread_id, role: '依頼元', thread: t });
      }
    }

    if (asParent) {
      for (const row of asParent) {
        const { data: t } = await supabase
          .from('threads')
          .select('*')
          .eq('id', row.child_thread_id)
          .single();
        if (t) linked.push({ id: row.child_thread_id, role: '対応', thread: t });
      }
    }

    setLinkedThreads(linked);
  }, [supabase, threadId]);

  useEffect(() => {
    fetchLinkedThreads();
  }, [fetchLinkedThreads]);

  const openPicker = async (role: 'parent' | 'child') => {
    setLinkRole(role);
    setSearchQuery('');

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: threads } = await supabase
      .from('threads')
      .select('*')
      .eq('user_id', user.id)
      .neq('id', threadId)
      .order('last_message_at', { ascending: false })
      .limit(50);

    setAllThreads(threads || []);
    setShowPicker(true);
  };

  const handleLink = async (targetId: string) => {
    const parentId = linkRole === 'parent' ? targetId : threadId;
    const childId = linkRole === 'parent' ? threadId : targetId;

    await fetch('/api/threads/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentThreadId: parentId, childThreadId: childId }),
    });

    setShowPicker(false);
    fetchLinkedThreads();
  };

  const handleUnlink = async (targetId: string, role: string) => {
    const parentId = role === '依頼元' ? targetId : threadId;
    const childId = role === '依頼元' ? threadId : targetId;

    await fetch('/api/threads/link', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentThreadId: parentId, childThreadId: childId }),
    });

    fetchLinkedThreads();
  };

  const filteredThreads = allThreads.filter((t) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (t.title || '').toLowerCase().includes(q);
  });

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-gray-900 mb-3">関連スレッド</h3>

      {/* 紐づけ済みスレッド */}
      {linkedThreads.length > 0 ? (
        <div className="space-y-2 mb-3">
          {linkedThreads.map((lt) => (
            <div
              key={lt.id}
              className="flex items-center gap-2 rounded-md border border-gray-100 bg-gray-50 p-2"
            >
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  lt.role === '依頼元'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-blue-100 text-blue-800 border border-blue-300'
                }`}
              >
                {lt.role}
              </span>
              <Link
                href={`/threads/${lt.id}`}
                className="flex-1 text-sm text-blue-600 hover:underline truncate"
              >
                {lt.thread.title || 'タイトルなし'}
              </Link>
              <button
                onClick={() => handleUnlink(lt.id, lt.role)}
                className="text-xs text-gray-400 hover:text-red-500"
                title="紐づけ解除"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-gray-400 mb-3">紐づけされたスレッドはありません</p>
      )}

      {/* 紐づけボタン */}
      <div className="flex gap-2">
        <button
          onClick={() => openPicker('parent')}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          + 依頼元を紐づけ
        </button>
        <button
          onClick={() => openPicker('child')}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          + 対応メールを紐づけ
        </button>
      </div>

      {/* スレッド選択モーダル */}
      {showPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h4 className="text-sm font-semibold text-gray-900 mb-3">
              {linkRole === 'parent' ? '依頼元スレッドを選択' : '対応メールスレッドを選択'}
            </h4>

            <input
              type="text"
              placeholder="スレッド名で検索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm mb-3 focus:border-blue-500 focus:outline-none"
            />

            <div className="max-h-60 overflow-y-auto space-y-1">
              {filteredThreads.map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleLink(t.id)}
                  className="w-full text-left rounded-md px-3 py-2 text-sm hover:bg-blue-50 transition"
                >
                  <div className="font-medium text-gray-900 truncate">
                    {t.title || 'タイトルなし'}
                  </div>
                  <div className="text-xs text-gray-400">
                    {t.last_message_at
                      ? new Date(t.last_message_at).toLocaleDateString('ja-JP')
                      : '-'}
                    {t.category && ` / ${t.category}`}
                  </div>
                </button>
              ))}
              {filteredThreads.length === 0 && (
                <p className="text-xs text-gray-400 text-center py-4">
                  スレッドが見つかりません
                </p>
              )}
            </div>

            <button
              onClick={() => setShowPicker(false)}
              className="mt-3 w-full rounded-md border border-gray-300 py-2 text-sm text-gray-600 hover:bg-gray-50"
            >
              キャンセル
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
