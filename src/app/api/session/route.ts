import { createServerSupabaseClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

// Chrome拡張からセッション情報を取得するAPI
export async function GET() {
  const res = NextResponse.json({});

  // CORSヘッダー（Chrome拡張からのアクセスを許可）
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET');

  try {
    const supabase = createServerSupabaseClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      return NextResponse.json(
        { error: 'Not logged in' },
        { status: 401, headers: { 'Access-Control-Allow-Origin': '*' } }
      );
    }

    return NextResponse.json(
      {
        access_token: session.access_token,
        user: {
          id: session.user.id,
          email: session.user.email,
        },
      },
      { headers: { 'Access-Control-Allow-Origin': '*' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500, headers: { 'Access-Control-Allow-Origin': '*' } }
    );
  }
}
