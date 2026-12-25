import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { control } from '../desktop/protocol.mjs';

const HOST_ORIGIN = 'http://127.0.0.1:39831';
const MAX_MESSAGE_BYTES = 1024 * 1024;
const MAX_POSTER_BYTES = 512 * 1024;
const IMAGE_TYPES = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp']
]);

export function localScheduleToIso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error('Chọn ngày và giờ hợp lệ theo múi giờ Việt Nam.');
  }
  const iso = value + ':00+07:00';
  if (Number.isNaN(Date.parse(iso))) throw new Error('Ngày hoặc giờ không hợp lệ.');
  return iso;
}

export function checkPostForHandoff(post, pageId, scheduleValue) {
  if (!post || post.v2_status !== 'approved') throw new Error('Chỉ chuyển bài có trạng thái approved.');
  if (!pageId || String(pageId) !== String(post.page_id)) {
    throw new Error('Hồ sơ Fanpage đã chọn không khớp Fanpage của bài.');
  }
  const caption = String(post.effective_caption ?? post.edited_caption ?? post.original_caption ?? '').trim();
  if (!caption) throw new Error('Bài chưa có caption để chuyển.');
  const mediaItems = Array.isArray(post.effective_media_items) ? post.effective_media_items : [];
  const media = mediaItems.find((item) => IMAGE_TYPES.has(String(item?.format_type ?? '').toLowerCase()));
  if (!media) throw new Error('Bài chưa có poster PNG, JPEG hoặc WebP được gắn trong Kho Media.');
  if (media.rights_status !== 'verified') throw new Error('Quyền sử dụng poster chưa được xác minh trong Kho Media.');
  if (Number(media.size_bytes) > MAX_POSTER_BYTES) throw new Error('Poster vượt giới hạn POC 512 KiB.');
  const scheduledAt = localScheduleToIso(scheduleValue);
  return { caption, media, scheduledAt };
}

async function openAppSession() {
  const ticket = await control('open');
  if (!ticket?.ticket) throw new Error('Backend AI Marketing Office chưa sẵn sàng trên máy này.');
  const response = await fetch(HOST_ORIGIN + '/_open/' + encodeURIComponent(ticket.ticket), {
    redirect: 'manual',
    signal: AbortSignal.timeout(3000)
  });
  const setCookie = response.headers.get('set-cookie') ?? '';
  const cookie = /(?:^|,\s*)?(aimo=\d+\.[0-9a-f]{64})/.exec(setCookie)?.[1];
  if (response.status !== 303 || !cookie) throw new Error('Không tạo được phiên cục bộ với Backend. Hãy mở lại ứng dụng.');
  return cookie;
}

async function appJson(cookie, route) {
  const response = await fetch(HOST_ORIGIN + route, {
    headers: { cookie, accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('Phiên ứng dụng cục bộ hết hạn. Hãy mở lại AI Marketing Office.');
    throw new Error('Backend từ chối thao tác đọc (HTTP ' + response.status + ').');
  }
  return response.json();
}

function compactPost(post) {
  const mediaItems = Array.isArray(post.effective_media_items) ? post.effective_media_items : [];
  const media = mediaItems.find((item) => IMAGE_TYPES.has(String(item?.format_type ?? '').toLowerCase())) ?? null;
  return {
    uid: String(post.uid),
    post_id: String(post.post_id ?? post.uid),
    page_id: String(post.page_id ?? ''),
    page_name: String(post.page_name ?? ''),
    v2_status: String(post.v2_status ?? ''),
    caption: String(post.effective_caption ?? post.edited_caption ?? post.original_caption ?? ''),
    internal_scheduled_at: post.scheduled_at ?? null,
    media: media ? {
      id: String(media.id),
      title: String(media.title ?? media.id),
      format_type: String(media.format_type ?? '').toLowerCase(),
      rights_status: String(media.rights_status ?? 'needs_check'),
      size_bytes: Number(media.size_bytes ?? 0)
    } : null
  };
}

async function catalog() {
  const cookie = await openAppSession();
  const results = await Promise.all([
    appJson(cookie, '/api/fanpages'),
    appJson(cookie, '/api/posts?v2_status=approved')
  ]);
  return {
    ok: true,
    pages: (results[0].fanpages ?? []).map((page) => ({
      id: String(page.id),
      name: String(page.name ?? page.id),
      facebook_url: String(page.facebook_url ?? ''),
      name_verified: page.name_verified === true,
      facebook_connection: 'not_verified'
    })),
    posts: (results[1].posts ?? []).map(compactPost),
    note: 'Danh sách Fanpage là hồ sơ cấu hình local, không xác nhận quyền quản trị hoặc kết nối Facebook.'
  };
}

async function prepare(message) {
  const pageId = String(message.page_id ?? '');
  const uid = String(message.uid ?? '');
  if (!uid || uid.length > 180 || !pageId || pageId.length > 160) throw new Error('Thiếu mã bài hoặc hồ sơ Fanpage.');
  const scheduleValue = String(message.schedule_local ?? '');
  const cookie = await openAppSession();
  const result = await appJson(cookie, '/api/posts?v2_status=approved');
  const post = (result.posts ?? []).find((item) => String(item.uid) === uid);
  if (!post) throw new Error('Bài không còn ở trạng thái approved. Hãy tải lại danh sách trong Kho Content.');
  const selected = checkPostForHandoff(post, pageId, scheduleValue);
  const mediaResponse = await fetch(HOST_ORIGIN + '/api/media/' + encodeURIComponent(selected.media.id) + '/file', {
    headers: { cookie },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000)
  });
  if (!mediaResponse.ok) throw new Error('Không đọc được poster đã gắn với bài trong Kho Media.');
  const mediaBytes = Buffer.from(await mediaResponse.arrayBuffer());
  if (!mediaBytes.length || mediaBytes.length > MAX_POSTER_BYTES) throw new Error('Poster rỗng hoặc vượt giới hạn POC 512 KiB.');
  const mediaType = IMAGE_TYPES.get(selected.media.format_type);
  const postId = String(post.post_id ?? 'post').replace(/[^a-z0-9_-]/gi, '_');
  return {
    ok: true,
    post: {
      uid: String(post.uid),
      post_id: String(post.post_id ?? post.uid),
      page_id: String(post.page_id),
      page_name: String(post.page_name ?? ''),
      caption: selected.caption,
      internal_scheduled_at: post.scheduled_at ?? null,
      proposed_facebook_time: selected.scheduledAt
    },
    poster: {
      filename: postId + '.' + selected.media.format_type,
      media_type: mediaType,
      data_url: 'data:' + mediaType + ';base64,' + mediaBytes.toString('base64'),
      size_bytes: mediaBytes.length,
      rights_status: selected.media.rights_status
    },
    facebook_status: 'not_submitted',
    note: 'Chỉ chuẩn bị tệp và caption cho người dùng. Chưa gửi hoặc hẹn lịch trên Facebook.'
  };
}

export async function handleNativeCommand(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return { ok: false, error: 'Yêu cầu không hợp lệ.' };
  try {
    if (message.type === 'ping') {
      await openAppSession();
      return { ok: true, status: 'backend_connected' };
    }
    if (message.type === 'catalog') return await catalog();
    if (message.type === 'prepare') return await prepare(message);
    return { ok: false, error: 'Lệnh này không được hỗ trợ.' };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Không thể kết nối ứng dụng cục bộ.' };
  }
}

function writeResponse(value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  if (body.length > MAX_MESSAGE_BYTES) {
    return writeResponse({ ok: false, error: 'Kết quả vượt giới hạn Native Messaging.' });
  }
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([header, body]), () => process.exit(0));
}

const thisFile = path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (process.argv[1] && thisFile === path.resolve(process.argv[1]).toLowerCase()) {
  let input = Buffer.alloc(0);
  let handled = false;
  process.stdin.on('data', async (chunk) => {
    if (handled) return;
    input = Buffer.concat([input, chunk]);
    if (input.length < 4) return;
    const size = input.readUInt32LE(0);
    if (size > MAX_MESSAGE_BYTES) {
      handled = true;
      return writeResponse({ ok: false, error: 'Yêu cầu vượt giới hạn Native Messaging.' });
    }
    if (input.length < 4 + size) return;
    handled = true;
    process.stdin.pause();
    try {
      writeResponse(await handleNativeCommand(JSON.parse(input.subarray(4, 4 + size).toString('utf8'))));
    } catch {
      writeResponse({ ok: false, error: 'Yêu cầu Native Messaging không hợp lệ.' });
    }
  });
  process.stdin.on('end', () => {
    if (!handled) writeResponse({ ok: false, error: 'Native Messaging nhận được gói tin chưa hoàn chỉnh.' });
  });
}