import LoginButton from '@/components/LoginButton';

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-blue-100">
            <svg
              className="h-8 w-8 text-blue-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Gmail AI Assistant</h1>
          <p className="mt-2 text-sm text-gray-600">
            Gmailのメールを自動で整理・分類・要約します
          </p>
        </div>

        <div className="flex justify-center">
          <LoginButton />
        </div>

        <div className="mt-8 rounded-lg bg-gray-50 p-4">
          <h3 className="mb-2 text-xs font-semibold text-gray-500 uppercase">機能</h3>
          <ul className="space-y-1.5 text-sm text-gray-600">
            <li className="flex items-center gap-2">
              <span className="text-blue-500">&#10003;</span> メールスレッドの自動分類
            </li>
            <li className="flex items-center gap-2">
              <span className="text-blue-500">&#10003;</span> AI による要約生成
            </li>
            <li className="flex items-center gap-2">
              <span className="text-blue-500">&#10003;</span> ワンクリック返信文生成
            </li>
            <li className="flex items-center gap-2">
              <span className="text-blue-500">&#10003;</span> Googleカレンダー連携
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
