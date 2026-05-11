'use client';

import { useState } from 'react';

interface CalendarButtonProps {
  threadId: string;
}

export default function CalendarButton({ threadId }: CalendarButtonProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    htmlLink?: string;
    error?: string;
  } | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualData, setManualData] = useState({
    summary: '',
    startDateTime: '',
    endDateTime: '',
    description: '',
  });

  const handleAutoCreate = async () => {
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/threads/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId }),
      });
      const data = await res.json();

      if (!res.ok) {
        // 日時が抽出できなかった場合は手動入力を表示
        if (data.error?.includes('Could not determine')) {
          setShowManual(true);
          setResult(null);
        } else {
          setResult({ success: false, error: data.error });
        }
      } else {
        setResult({ success: true, htmlLink: data.htmlLink });
      }
    } catch (err) {
      setResult({ success: false, error: (err as Error).message });
    } finally {
      setLoading(false);
    }
  };

  const handleManualCreate = async () => {
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/threads/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId,
          ...manualData,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setResult({ success: false, error: data.error });
      } else {
        setResult({ success: true, htmlLink: data.htmlLink });
        setShowManual(false);
      }
    } catch (err) {
      setResult({ success: false, error: (err as Error).message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900">カレンダー登録</h3>
        <div className="flex gap-2">
          <button
            onClick={handleAutoCreate}
            disabled={loading}
            className="rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-700 disabled:opacity-50"
          >
            {loading ? '処理中...' : 'カレンダー登録'}
          </button>
          <button
            onClick={() => setShowManual(!showManual)}
            className="rounded-md bg-gray-100 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-200"
          >
            手動入力
          </button>
        </div>
      </div>

      {showManual && (
        <div className="mb-3 space-y-3 rounded-md bg-gray-50 p-3">
          <div>
            <label className="block text-xs font-medium text-gray-700">イベント名</label>
            <input
              type="text"
              value={manualData.summary}
              onChange={(e) => setManualData({ ...manualData, summary: e.target.value })}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              placeholder="ミーティング"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700">開始日時</label>
              <input
                type="datetime-local"
                value={manualData.startDateTime}
                onChange={(e) =>
                  setManualData({ ...manualData, startDateTime: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700">終了日時</label>
              <input
                type="datetime-local"
                value={manualData.endDateTime}
                onChange={(e) =>
                  setManualData({ ...manualData, endDateTime: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700">説明</label>
            <textarea
              value={manualData.description}
              onChange={(e) =>
                setManualData({ ...manualData, description: e.target.value })
              }
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              rows={2}
            />
          </div>
          <button
            onClick={handleManualCreate}
            disabled={loading || !manualData.summary || !manualData.startDateTime}
            className="rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-700 disabled:opacity-50"
          >
            登録
          </button>
        </div>
      )}

      {result && (
        <div
          className={`rounded-md p-3 text-sm ${
            result.success
              ? 'bg-green-50 text-green-700'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {result.success ? (
            <>
              カレンダーに登録しました。
              {result.htmlLink && (
                <a
                  href={result.htmlLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 underline"
                >
                  Googleカレンダーで確認
                </a>
              )}
            </>
          ) : (
            result.error
          )}
        </div>
      )}
    </div>
  );
}
