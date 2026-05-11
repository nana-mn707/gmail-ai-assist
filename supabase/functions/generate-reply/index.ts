import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function encodeBase64Url(str: string): string {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  let binary = '';
  for (const byte of data) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization')!;
    const { threadId, saveDraft } = await req.json();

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
    const { data: messages } = await supabase
      .from('messages')
      .select('*')
      .eq('thread_id', threadId)
      .order('received_at', { ascending: true });

    if (!messages || messages.length === 0) {
      return new Response(JSON.stringify({ error: 'No messages found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const lastMessage = messages[messages.length - 1];
    const threadContent = messages
      .map(
        (m: { from_email: string; subject: string; body: string }) =>
          `From: ${m.from_email}\nSubject: ${m.subject}\n\n${m.body}`
      )
      .join('\n\n---\n\n');

    // OpenAI で返信文生成
    const openaiResp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content:
              'あなたはビジネスメールの返信作成アシスタントです。丁寧で適切なビジネスメールの返信文を作成してください。日本語で回答してください。',
          },
          {
            role: 'user',
            content: `以下のメールスレッドに対して、ビジネス的に適切で丁寧な返信文を作成してください。
返信文のみを出力してください（件名や宛先は不要です）。

メールスレッド:
${threadContent.substring(0, 8000)}`,
          },
        ],
        temperature: 0.7,
        max_tokens: 1000,
      }),
    });

    const openaiData = await openaiResp.json();
    const replyText = openaiData.choices?.[0]?.message?.content;

    if (!replyText) {
      return new Response(JSON.stringify({ error: 'Reply generation failed' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let draftId = null;

    // Gmail下書き保存
    if (saveDraft) {
      const { data: tokenData } = await supabase
        .from('tokens')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (tokenData) {
        // トークンリフレッシュ
        let accessToken = tokenData.access_token;
        try {
          const refreshResp = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
              client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
              refresh_token: tokenData.refresh_token,
              grant_type: 'refresh_token',
            }),
          });
          const refreshData = await refreshResp.json();
          if (refreshData.access_token) {
            accessToken = refreshData.access_token;
          }
        } catch {
          // リフレッシュ失敗時は既存トークンで試行
        }

        const subject = lastMessage.subject?.startsWith('Re:')
          ? lastMessage.subject
          : `Re: ${lastMessage.subject || ''}`;

        const rawEmail = [
          `To: ${lastMessage.from_email}`,
          `Subject: ${subject}`,
          'Content-Type: text/plain; charset=UTF-8',
          '',
          replyText,
        ].join('\r\n');

        const encodedEmail = encodeBase64Url(rawEmail);

        const draftResp = await fetch(
          'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                raw: encodedEmail,
                threadId: messages[0].gmail_message_id,
              },
            }),
          }
        );

        const draftData = await draftResp.json();
        draftId = draftData.id;
      }
    }

    return new Response(
      JSON.stringify({ success: true, reply: replyText, draftId }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
