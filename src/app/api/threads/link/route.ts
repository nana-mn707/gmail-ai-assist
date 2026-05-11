import { createServerSupabaseClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

// スレッドを紐づける
export async function POST(request: Request) {
  try {
    const supabase = createServerSupabaseClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { parentThreadId, childThreadId } = await request.json();

    if (!parentThreadId || !childThreadId) {
      return NextResponse.json({ error: 'parentThreadId and childThreadId are required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('thread_links')
      .insert({ parent_thread_id: parentThreadId, child_thread_id: childThreadId });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

// 紐づけを解除する
export async function DELETE(request: Request) {
  try {
    const supabase = createServerSupabaseClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { parentThreadId, childThreadId } = await request.json();

    const { error } = await supabase
      .from('thread_links')
      .delete()
      .eq('parent_thread_id', parentThreadId)
      .eq('child_thread_id', childThreadId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
