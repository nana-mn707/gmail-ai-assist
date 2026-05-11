'use client';

import { useState } from 'react';

interface ReplyGeneratorProps {
  threadId: string;
}

export default function ReplyGenerator({ threadId }: ReplyGeneratorProps) {
  const [reply, setReply] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setReply(null);
    setSaved(false);

    try {
      const res = await fetch('/api/threads/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId, saveDraft: false }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || '返信生成に失敗しました');
      setReply(data.reply);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/threads/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId, saveDraft: true }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || '下書き保存に失敗しました');
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900">返信文生成</h3>
        <button
          onClick={handleGenerate}
          disabled={loading}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? '生成中...' : '返信を生成'}
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {reply && (
        <div>
          <textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            className="w-full rounded-md border border-gray-300 p-3 text-sm text-gray-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            rows={8}
          />
          <div className="mt-2 flex gap-2">
            <button
              onClick={handleSaveDraft}
              disabled={saving}
              className="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-green-700 disabled:opacity-50"
            >
              {saving ? '保存中...' : 'Gmailに下書き保存'}
            </button>
            <button
              onClick={() => navigator.clipboard.writeText(reply)}
              className="rounded-md bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
            >
              コピー
            </button>
          </div>
          {saved && (
            <p className="mt-2 text-sm text-green-600">
              Gmailに下書きとして保存しました。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
