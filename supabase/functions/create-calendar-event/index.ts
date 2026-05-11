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
    const { threadId, summary, description, startDateTime, endDateTime } = await req.json();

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

    // トークン取得
    const { data: tokenData } = await supabase
      .from('tokens')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (!tokenData) {
      return new Response(JSON.stringify({ error: 'No tokens found' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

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

    // 日時が指定されていない場合、AIで抽出を試行
    let eventSummary = summary;
    let eventStart = startDateTime;
    let eventEnd = endDateTime;
    let eventDescription = description;

    if (!eventStart) {
      // スレッドのメッセージから日時を抽出
      const { data: messages } = await supabase
        .from('messages')
        .select('body, subject')
        .eq('thread_id', threadId)
        .order('received_at', { ascending: true });

      const threadContent = (messages || [])
        .map((m: { subject: string; body: string }) => `${m.subject}\n${m.body}`)
        .join('\n---\n');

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
                'メールからイベント情報を抽出してJSON形式で返してください。日時が見つからない場合は null を返してください。',
            },
            {
              role: 'user',
              content: `以下のメールからイベント情報を抽出してください。

JSON形式のみで返してください:
{
  "summary": "イベント名",
  "description": "説明",
  "startDateTime": "2024-01-01T10:00:00+09:00",
  "endDateTime": "2024-01-01T11:00:00+09:00"
}

メール:
${threadContent.substring(0, 5000)}`,
            },
          ],
          temperature: 0.2,
          max_tokens: 300,
        }),
      });

      const openaiData = await openaiResp.json();
      const content = openaiData.choices?.[0]?.message?.content;

      if (content) {
        try {
          const jsonStr = content.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
          const extracted = JSON.parse(jsonStr);
          eventSummary = eventSummary || extracted.summary;
          eventStart = extracted.startDateTime;
          eventEnd = extracted.endDateTime;
          eventDescription = eventDescription || extracted.description;
        } catch {
          // パース失敗
        }
      }
    }

    if (!eventStart) {
      return new Response(
        JSON.stringify({ error: 'Could not determine event date/time from the thread' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // endDateTime がない場合、1時間後をデフォルトに
    if (!eventEnd) {
      const start = new Date(eventStart);
      start.setHours(start.getHours() + 1);
      eventEnd = start.toISOString();
    }

    // Google Calendar イベント作成
    const calResp = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: eventSummary || 'メールからのイベント',
          description: eventDescription || '',
          start: {
            dateTime: eventStart,
            timeZone: 'Asia/Tokyo',
          },
          end: {
            dateTime: eventEnd,
            timeZone: 'Asia/Tokyo',
          },
        }),
      }
    );

    const calData = await calResp.json();

    if (calData.error) {
      return new Response(
        JSON.stringify({ error: calData.error.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        eventId: calData.id,
        htmlLink: calData.htmlLink,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
