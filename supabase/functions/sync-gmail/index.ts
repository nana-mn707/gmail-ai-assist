import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface GmailMessage {
  id: string;
  threadId: string;
}

interface GmailMessageDetail {
  id: string;
  threadId: string;
  payload: {
    headers: Array<{ name: string; value: string }>;
    body?: { data?: string };
    parts?: Array<{
      mimeType: string;
      body?: { data?: string };
      parts?: Array<{ mimeType: string; body?: { data?: string } }>;
    }>;
  };
  internalDate: string;
}

function decodeBase64Url(data: string): string {
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binaryStr = atob(base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function extractBody(payload: GmailMessageDetail['payload']): string {
  // シンプルなメッセージ
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  // マルチパート
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
      // ネストされたパート
      if (part.parts) {
        for (const subPart of part.parts) {
          if (subPart.mimeType === 'text/plain' && subPart.body?.data) {
            return decodeBase64Url(subPart.body.data);
          }
        }
      }
    }
    // text/plain がなければ text/html を取得
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
  }

  return '';
}

function getHeader(headers: Array<{ name: string; value: string }>, name: string): string {
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
}

// 件名を正規化して比較用のキーを生成
function normalizeSubject(subject: string): string {
  return subject
    .replace(/^(Re:|Fwd:|Fw:|RE:|FW:)\s*/gi, '')  // プレフィックス除去（繰り返し）
    .replace(/^(Re:|Fwd:|Fw:|RE:|FW:)\s*/gi, '')
    .replace(/\s+/g, ' ')                           // 連続空白を1つに
    .trim()
    .toLowerCase();
}

// 2つの正規化された件名が同じトピックか判定
function isSameTopic(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;

  // 一方がもう一方を含む場合（転送で件名が少し変わるケース）
  if (a.includes(b) || b.includes(a)) return true;

  // 先頭の主要部分が一致（末尾に日付や番号が追加されるケース）
  const minLen = Math.min(a.length, b.length);
  if (minLen >= 10) {
    const commonPrefix = a.substring(0, minLen);
    if (b.startsWith(commonPrefix)) return true;
  }

  return false;
}

async function refreshAccessToken(refreshToken: string): Promise<string> {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await resp.json();
  if (!data.access_token) {
    throw new Error(`Failed to refresh token: ${JSON.stringify(data)}`);
  }
  return data.access_token;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization')!;
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // ユーザー認証
    const { data: { user }, error: authError } = await createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    ).auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // トークン取得
    const { data: tokenData, error: tokenError } = await supabase
      .from('tokens')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (tokenError || !tokenData) {
      return new Response(JSON.stringify({ error: 'No tokens found. Please re-authenticate.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // アクセストークンをリフレッシュ
    let accessToken = tokenData.access_token;
    try {
      accessToken = await refreshAccessToken(tokenData.refresh_token);
      await supabase
        .from('tokens')
        .update({ access_token: accessToken, updated_at: new Date().toISOString() })
        .eq('user_id', user.id);
    } catch {
      // リフレッシュ失敗時は既存トークンで試行
    }

    // Gmail スレッド一覧取得（シンプルなクエリ + 後段キーワードフィルタで精査）
    const gmailQuery = [
      'in:inbox',
      '-category:promotions',
      '-category:social',
      '-category:updates',
      '-category:forums',
      '-from:calendar-notification@google.com',
      '-from:noreply@google.com',
      '-from:mailer-daemon',
    ].join(' ');
    // 処理済みスレッドIDを先に取得
    const { data: existingThreadIds } = await supabase
      .from('threads')
      .select('thread_id')
      .eq('user_id', user.id);
    const processedSet = new Set((existingThreadIds || []).map((t: { thread_id: string }) => t.thread_id));

    // ページネーションでメッセージを取得し、未処理スレッドを集める
    const BATCH_SIZE = 25;
    const unprocessedThreadIds: string[] = [];
    const seenThreadIds = new Set<string>();
    let pageToken: string | undefined;
    let totalThreads = 0;

    // 未処理スレッドがバッチサイズ分集まるか、全ページ読み終わるまで
    pageLoop:
    do {
      const pageUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=500&q=${encodeURIComponent(gmailQuery)}${pageToken ? `&pageToken=${pageToken}` : ''}`;
      const listResp = await fetch(pageUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const listData = await listResp.json();

      if (listData.messages) {
        for (const msg of listData.messages as GmailMessage[]) {
          if (!seenThreadIds.has(msg.threadId)) {
            seenThreadIds.add(msg.threadId);
            totalThreads++;
            if (!processedSet.has(msg.threadId)) {
              unprocessedThreadIds.push(msg.threadId);
              if (unprocessedThreadIds.length >= BATCH_SIZE * 2) {
                break pageLoop; // 十分な未処理スレッドが集まった
              }
            }
          }
        }
      }
      pageToken = listData.nextPageToken;
    } while (pageToken);

    if (unprocessedThreadIds.length === 0) {
      return new Response(JSON.stringify({ success: true, synced: 0, hasMore: false, total: totalThreads, remaining: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const batchThreadIds = unprocessedThreadIds.slice(0, BATCH_SIZE);
    const hasMore = unprocessedThreadIds.length > BATCH_SIZE || !!pageToken;

    let syncedCount = 0;

    for (const gmailThreadId of batchThreadIds) {
      // Gmail Threads API でスレッド内の全メッセージID（送信含む）を取得
      const threadResp = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads/${gmailThreadId}?format=metadata&metadataHeaders=Subject`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const threadData = await threadResp.json();
      const messageIds: string[] = (threadData.messages || []).map((m: { id: string }) => m.id);
      // まず既存スレッドを確認
      const { data: existingThread } = await supabase
        .from('threads')
        .select('id')
        .eq('user_id', user.id)
        .eq('thread_id', gmailThreadId)
        .single();

      let threadDbId: string;
      let threadTitle: string | null = existingThread ? null : null;

      // 各メッセージを取得
      let latestReceivedAt: string | null = null;
      const messagesToInsert: Array<{
        gmail_message_id: string;
        from_email: string;
        subject: string;
        body: string;
        received_at: string;
      }> = [];

      for (const msgId of messageIds) {
        // 既に存在するメッセージはスキップ
        const { data: existingMsg } = await supabase
          .from('messages')
          .select('id')
          .eq('gmail_message_id', msgId)
          .single();

        if (existingMsg) continue;

        const msgResp = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgId}?format=full`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const msgData: GmailMessageDetail = await msgResp.json();

        const fromEmail = getHeader(msgData.payload.headers, 'From');
        const subject = getHeader(msgData.payload.headers, 'Subject');
        const body = extractBody(msgData.payload);
        const receivedAt = new Date(parseInt(msgData.internalDate)).toISOString();

        // 最初のメッセージの件名をスレッドタイトルに使用
        if (!threadTitle && subject) {
          threadTitle = subject.replace(/^(Re:|Fwd:|Fw:)\s*/gi, '').trim();
        }

        messagesToInsert.push({
          gmail_message_id: msgId,
          from_email: fromEmail,
          subject,
          body: body.substring(0, 10000),
          received_at: receivedAt,
        });

        if (!latestReceivedAt || receivedAt > latestReceivedAt) {
          latestReceivedAt = receivedAt;
        }
      }

      // 新規メッセージがない場合はスキップ
      if (messagesToInsert.length === 0 && existingThread) {
        syncedCount++;
        continue;
      }

      // フィルタ済みスレッドをDBに記録（再処理防止）
      const markFiltered = async () => {
        await supabase.from('threads').insert({
          user_id: user.id,
          thread_id: gmailThreadId,
          title: threadTitle || null,
          status: '完了',
          is_filtered: true,
        });
      };

      // キーワードベースでフィルタリング（API不使用）
      if (messagesToInsert.length > 0 && !existingThread) {
        const title = (threadTitle || '').toLowerCase();
        const fromAddr = (messagesToInsert[0].from_email || '').toLowerCase();
        const body = messagesToInsert[0].body.substring(0, 2000).toLowerCase();
        const text = `${title} ${fromAddr} ${body}`;

        // ① 最優先: Googleカレンダー通知は社内外問わず必ず除外＆ゴミ箱移動
        const calendarPatterns = [
          // 英語
          'invitation:', 'updated invitation:', 'canceled event:',
          'accepted:', 'declined:', 'tentative:',
          'calendar-notification', 'calendar.google.com',
          'more details: https://www.google.com/calendar',
          '.ics',
          // 日本語
          '招待:', '承諾:', '辞退:', '仮承諾:',
          '予定の招待', '予定が更新', '予定のキャンセル', '予定が変更',
          '予定がキャンセルされました',
          '承諾済み', '辞退済み', '仮承諾',
          'このイベントに招待されています',
        ];
        const isCalendarNotification = calendarPatterns.some((p) => text.includes(p));
        if (isCalendarNotification) {
          // Gmailからゴミ箱に移動
          for (const m of messageIds) {
            try {
              await fetch(
                `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m}/trash`,
                {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${accessToken}` },
                }
              );
            } catch (_) { /* ゴミ箱移動に失敗しても同期は続行 */ }
          }
          await markFiltered();
          continue;
        }

        // ② 社内メール（同じドメイン）はカレンダー以外フィルタリングせず通す
        const userDomain = (user.email || '').split('@')[1]?.toLowerCase();
        const senderDomain = fromAddr.replace(/.*@/, '').replace(/>.*/, '').toLowerCase();
        const isInternalEmail = userDomain && senderDomain && userDomain === senderDomain;
        if (!isInternalEmail) {

        // ③ 除外: その他の自動通知系
        const excludePatterns = [
          'noreply', 'no-reply', 'donotreply', 'mailer-daemon',
          'notification@', 'notify@',
          'unsubscribe', '配信停止', '配信解除', 'メルマガ',
          'newsletter', 'ニュースレター',
          'this is an automated', '自動送信', '自動配信',
          'verify your email', 'パスワードリセット', 'password reset',
          'billing@', 'receipt@', 'invoice@',
          'slack notification', 'github notification',
        ];
        const isExcluded = excludePatterns.some((p) => text.includes(p));

        // ④ 含める: 人間同士のビジネスやり取り
        const includePatterns = [
          '出展', '展示', 'ブース', '取材', 'インタビュー', '記事',
          'スポンサー', '協賛', 'パートナー', '協業', '提携',
          '打ち合わせ', 'ミーティング', '会議', 'お打ち合わせ',
          'ご相談', 'ご提案', 'ご依頼', 'ご連絡', 'ご確認',
          'お見積', '見積もり', '契約', '発注',
          'いただけますでしょうか', 'よろしくお願い', 'ご検討',
          '日程調整', 'スケジュール調整',
          'exhibition', 'booth', 'interview', 'sponsor',
          'partnership', 'proposal', 'quotation',
        ];
        const hasBusinessKeyword = includePatterns.some((p) => text.includes(p));

        // 除外パターンに該当し、ビジネスキーワードがない → スキップ
        if (isExcluded && !hasBusinessKeyword) {
          await markFiltered();
          continue;
        }

        // どちらにも該当しない単独メールで自動送信っぽい → スキップ
        if (!hasBusinessKeyword && messagesToInsert.length < 2) {
          const looksAutomated = fromAddr.includes('noreply') ||
            fromAddr.includes('no-reply') ||
            fromAddr.includes('notification') ||
            fromAddr.includes('info@') ||
            fromAddr.includes('news@') ||
            fromAddr.includes('hello@');
          if (looksAutomated) {
            await markFiltered();
            continue;
          }
        }
        } // end if (!isInternalEmail)
      }

      // メッセージが0件ならスレッド作成せずスキップ
      if (messagesToInsert.length === 0 && !existingThread) {
        await markFiltered();
        continue;
      }

      // 同じトピックの既存スレッドを検索してマージ
      const normalizedTitle = threadTitle ? normalizeSubject(threadTitle) : '';
      let mergeTargetId: string | null = null;

      if (normalizedTitle && !existingThread) {
        // このユーザーの全スレッドから同じトピックを検索
        const { data: existingThreads } = await supabase
          .from('threads')
          .select('id, title')
          .eq('user_id', user.id)
          .not('title', 'is', null);

        if (existingThreads) {
          for (const et of existingThreads) {
            const existingNormalized = normalizeSubject(et.title || '');
            if (isSameTopic(normalizedTitle, existingNormalized)) {
              mergeTargetId = et.id;
              break;
            }
          }
        }
      }

      if (mergeTargetId) {
        // 既存スレッドにメッセージをマージ
        threadDbId = mergeTargetId;

        // last_message_at を更新
        if (latestReceivedAt) {
          await supabase
            .from('threads')
            .update({ last_message_at: latestReceivedAt })
            .eq('id', mergeTargetId)
            .lt('last_message_at', latestReceivedAt);
        }
      } else {
        // 新規スレッドを作成
        const upsertData: Record<string, unknown> = {
          user_id: user.id,
          thread_id: gmailThreadId,
          last_message_at: latestReceivedAt || new Date().toISOString(),
        };
        if (threadTitle) {
          upsertData.title = threadTitle;
        }

        const { data: threadRow } = await supabase
          .from('threads')
          .upsert(upsertData, { onConflict: 'user_id,thread_id' })
          .select('id')
          .single();

        if (!threadRow) continue;
        threadDbId = threadRow.id;
      }

      // メッセージを保存
      for (const msg of messagesToInsert) {
        await supabase.from('messages').upsert(
          {
            thread_id: threadDbId,
            ...msg,
          },
          { onConflict: 'gmail_message_id' }
        );
      }

      // ユーザーが返信済みか判定
      const userEmail = (user.email || '').toLowerCase();
      const hasReplied = messagesToInsert.some((msg) => {
        const from = (msg.from_email || '').toLowerCase();
        return from.includes(userEmail) || userEmail.includes(from.replace(/.*</, '').replace(/>.*/, ''));
      });
      if (hasReplied) {
        await supabase
          .from('threads')
          .update({ has_replied: true })
          .eq('id', threadDbId);
      }

      syncedCount++;
    }

    return new Response(
      JSON.stringify({ success: true, synced: syncedCount, hasMore, total: totalThreads, remaining: Math.max(0, unprocessedThreadIds.length - BATCH_SIZE) }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
