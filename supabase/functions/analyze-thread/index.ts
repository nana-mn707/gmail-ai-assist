import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization')!;
    const { threadId } = await req.json();

    if (!threadId) {
      return new Response(JSON.stringify({ error: 'threadId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ユーザー認証
    const supabaseAuth = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // スレッドのメッセージ取得
    const { data: messages, error: msgError } = await supabase
      .from('messages')
      .select('*')
      .eq('thread_id', threadId)
      .order('received_at', { ascending: true });

    if (msgError || !messages || messages.length === 0) {
      return new Response(JSON.stringify({ error: 'No messages found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // メールスレッドを文字列に整形
    const threadContent = messages
      .map(
        (m: { from_email: string; subject: string; received_at: string; body: string }) =>
          `From: ${m.from_email}\nSubject: ${m.subject}\nDate: ${m.received_at}\n\n${m.body}`
      )
      .join('\n\n---\n\n');

    // OpenAI API 呼び出し（リトライ付き）
    const openaiBody = JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'あなたはメール分析アシスタントです。必ず指定されたJSON形式のみで回答してください。',
        },
        {
          role: 'user',
          content: `以下のメールスレッドを分析してください。

■ 分類ルール:
- カテゴリ: イベント / 取材 / 営業 / その他
- ステータス: 未対応 / 返信待ち / 調整中 / 完了
- 進捗: メールのやり取り状況を簡潔に（例: 「初回問い合わせ済み」「日程調整中」「先方返信待ち」「合意済み」等）

■ 抽出ルール:
- company_name: 相手先の会社名・組織名（メール署名やドメインから判定。不明なら null）

以下のJSON形式のみで返してください:
{
  "title": "スレッドの簡潔なタイトル",
  "summary": "要約（200文字以内）",
  "category": "カテゴリ",
  "status": "ステータス",
  "company_name": "相手先の会社名 or null",
  "progress": "現在の進捗状況"
}

メールスレッド:
${threadContent.substring(0, 8000)}`,
        },
      ],
      temperature: 0.3,
      max_tokens: 500,
    });

    let openaiData: Record<string, unknown> | null = null;
    let lastError = '';

    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        // レート制限対策: リトライ前に待機（25秒, 45秒）
        await new Promise((r) => setTimeout(r, (attempt * 20 + 5) * 1000));
      }

      const openaiResp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
        },
        body: openaiBody,
      });

      const respData = await openaiResp.json();

      if (openaiResp.ok) {
        openaiData = respData;
        break;
      }

      // レート制限 (429) ならリトライ
      if (openaiResp.status === 429) {
        lastError = respData.error?.message || 'Rate limited';
        continue;
      }

      // それ以外のエラーはリトライしない
      return new Response(JSON.stringify({
        error: `OpenAI API error: ${respData.error?.message || JSON.stringify(respData)}`
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!openaiData) {
      return new Response(JSON.stringify({
        error: `OpenAI rate limit exceeded after retries: ${lastError}`
      }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const content = (openaiData as any).choices?.[0]?.message?.content;

    if (!content) {
      return new Response(JSON.stringify({
        error: `AI analysis failed - no content in response: ${JSON.stringify(openaiData).substring(0, 500)}`
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // JSON パース（コードブロックの除去）
    const jsonStr = content.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
    const analysis = JSON.parse(jsonStr);

    // DB更新
    const { error: updateError } = await supabase
      .from('threads')
      .update({
        title: analysis.title,
        summary: analysis.summary,
        category: analysis.category,
        status: analysis.status,
        company_name: analysis.company_name || null,
        progress: analysis.progress || null,
      })
      .eq('id', threadId);

    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true, analysis }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
