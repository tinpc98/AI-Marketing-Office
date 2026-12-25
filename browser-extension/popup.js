const HOST = 'com.aimo.facebook_planner';
const BUSINESS_SUITE_URL = 'https://business.facebook.com/';
const pageSelect = document.querySelector('#pageSelect');
const postSelect = document.querySelector('#postSelect');
const connection = document.querySelector('#connection');
const profileLabel = document.querySelector('#profileLabel');
const caption = document.querySelector('#caption');
const schedule = document.querySelector('#schedule');
const copyCaption = document.querySelector('#copyCaption');
const prepare = document.querySelector('#prepare');
const postStatus = document.querySelector('#postStatus');
const result = document.querySelector('#result');
let catalog = { pages: [], posts: [] };

function native(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(HOST, message, response => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message || 'Không gọi được Native Messaging host.'));
      else if (!response) reject(new Error('Native host không trả kết quả.'));
      else if (!response.ok) reject(new Error(response.error || 'Backend từ chối yêu cầu.'));
      else resolve(response);
    });
  });
}

function setResult(message, isError = false) {
  result.textContent = message;
  result.classList.toggle('error', isError);
}

function selectedPage() { return catalog.pages.find(page => page.id === pageSelect.value); }
function selectedPost() { return catalog.posts.find(post => post.uid === postSelect.value); }

function updatePosts() {
  const page = selectedPage();
  const posts = page ? catalog.posts.filter(post => post.page_id === page.id) : [];
  postSelect.replaceChildren(new Option(posts.length ? 'Chọn bài đã duyệt' : 'Không có bài approved cho hồ sơ này', ''));
  for (const post of posts) {
    const option = new Option(post.post_id + ' · ' + (post.media ? post.media.title : 'chưa có poster'), post.uid);
    if (!post.media || post.media.rights_status !== 'verified') option.disabled = true;
    postSelect.add(option);
  }
  const post = selectedPost();
  caption.value = post?.caption ?? '';
  copyCaption.disabled = !post?.caption;
  schedule.disabled = !post;
  prepare.disabled = !post;
  postStatus.textContent = posts.length
    ? 'Bài chỉ xuất hiện ở đây khi trạng thái trong Kho Content là approved. Poster phải có rights_status = verified.'
    : 'Không có bài approved. Các bài ready_for_review chưa đủ điều kiện chuyển.';
  if (post?.internal_scheduled_at) {
    const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(post.internal_scheduled_at);
    schedule.value = match?.[1] ?? '';
  } else schedule.value = '';
  setResult('');
}

async function load() {
  connection.textContent = 'Đang xác thực phiên Backend cục bộ…';
  connection.className = 'status';
  try {
    const data = await native({ type: 'catalog' });
    catalog = data;
    connection.textContent = 'Backend cục bộ đã kết nối. Extension chỉ nhận bài approved và poster đã xác minh.';
    connection.className = 'status ok';
    pageSelect.replaceChildren(new Option('Chọn hồ sơ Fanpage local', ''));
    for (const page of catalog.pages) pageSelect.add(new Option(page.name + ' · ' + page.id + ' · chưa xác minh Facebook', page.id));
    updatePosts();
  } catch (error) {
    connection.textContent = error.message;
    connection.className = 'status error';
    pageSelect.replaceChildren(new Option('Không kết nối được ứng dụng', ''));
  }
}

pageSelect.addEventListener('change', () => {
  chrome.storage.local.set({ selectedPageId: pageSelect.value });
  updatePosts();
});
postSelect.addEventListener('change', updatePosts);
profileLabel.addEventListener('input', () => chrome.storage.local.set({ browserProfileLabel: profileLabel.value.trim()}));

copyCaption.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(caption.value);
    setResult('Đã sao chép caption. Chưa gửi nội dung lên Facebook.');
  } catch {
    setResult('Trình duyệt không cho phép sao chép. Hãy chọn caption rồi sao chép thủ công.', true);
  }
});

prepare.addEventListener('click', async () => {
  const page = selectedPage();
  const post = selectedPost();
  if (!page || !post || !schedule.value) return setResult('Chọn hồ sơ, bài và giờ đề xuất trước.', true);
  const local = schedule.value;
  if (!window.confirm('Chuẩn bị bài ' + post.post_id + ' cho hồ sơ local ' + page.name + ' vào ' + local.replace('T', ' ') + ' +07:00?\n\nExtension chỉ tải poster và mở Meta Business Suite. Bạn vẫn phải tự chọn Page, tạo bài, kiểm tra và hẹn giờ. Chưa có bài nào được gửi.')) return;
  prepare.disabled = true;
  setResult('Đang kiểm tra lại phê duyệt, caption, poster và quyền sử dụng…');
  try {
    const handoff = await native({ type: 'prepare', uid: post.uid, page_id: page.id, schedule_local: local });
    const downloadId = await chrome.downloads.download({
      url: handoff.poster.data_url,
      filename: 'AI-Marketing-Office/' + handoff.poster.filename,
      saveAs: true
    });
    await chrome.tabs.create({ url: BUSINESS_SUITE_URL });
    setResult('Đã tải poster (download ' + downloadId + ') và mở Meta Business Suite. Hãy tự dán caption, chọn đúng Page và đặt ' + handoff.post.proposed_facebook_time + '. Trạng thái Facebook vẫn là chưa gửi.');
  } catch (error) {
    setResult(error.message, true);
  } finally {
    prepare.disabled = false;
  }
});

chrome.storage.local.get(['browserProfileLabel', 'selectedPageId']).then(saved => {
  profileLabel.value = saved.browserProfileLabel ?? '';
  load().then(() => {
    if (saved.selectedPageId && catalog.pages.some(page => page.id === saved.selectedPageId)) {
      pageSelect.value = saved.selectedPageId;
      updatePosts();
    }
  });
});