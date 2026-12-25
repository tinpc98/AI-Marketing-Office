const ROLE_STEPS = [
  {
    agent_id: 'minh',
    staff: 'Minh — Marketing Manager',
    role: 'marketing-manager',
    output_files: ['agents/minh.md'],
    instruction: 'Phân tích brief thành mục tiêu, phạm vi, giả định cần tránh, dữ liệu còn thiếu và việc giao cho Nam, Linh, Mai, Huy, Vy, An. Không viết bài hoàn chỉnh.'
  },
  {
    agent_id: 'nam',
    staff: 'Nam — Research',
    role: 'research',
    output_files: ['agents/nam.md', 'research.md', 'sources.json'],
    instruction: 'Nghiên cứu các dữ kiện cần thiết dựa trên hồ sơ knowledge đã có. Chỉ ghi nguồn thật sự đã truy cập; không có khả năng kiểm chứng thì nêu rõ dữ liệu thiếu, không tự tạo URL hay số liệu. Xuất research.md và sources.json.'
  },
  {
    agent_id: 'linh',
    staff: 'Linh — Strategy',
    role: 'strategy',
    output_files: ['agents/linh.md', 'calendar.md'],
    instruction: 'Dựa trên brief, Minh và Nam để lập calendar.md với từng bài, mã topic hợp lệ, ngày/giờ đề xuất +07:00, mục tiêu, loại evergreen/news/promo và nguồn cần có. Không xếp lịch Facebook.'
  },
  {
    agent_id: 'mai',
    staff: 'Mai — Content Writer',
    role: 'content-writer',
    output_files: ['agents/mai.md', 'posts.draft.json'],
    instruction: 'Đọc kế hoạch và research để viết đủ số bài có nội dung riêng. Dựa vào examples/posts.demo.json để giữ schema. Viết posts.draft.json với trạng thái draft, không tự duyệt; không bịa giá, ưu đãi, tốc độ, địa bàn, nguồn hoặc cam kết.'
  },
  {
    agent_id: 'huy',
    staff: 'Huy — Graphic Designer',
    role: 'graphic-designer',
    output_files: ['agents/huy.md', 'poster-specs.json'],
    instruction: 'Đọc posts.draft.json và tạo poster-specs.json dạng mảng {post_id, template_code, title, body, cta, footer, hotline}. Mã template hợp lệ: football-result, match-schedule, standings, football-news, internet-promo, product-intro, engagement, announcement, brand-general, holiday. Chọn template phù hợp nội dung. Không dùng logo/ảnh chưa cấp quyền. Backend sẽ render PNG bằng template cục bộ, không phải ảnh AI tạo sinh.'
  },
  {
    agent_id: 'vy',
    staff: 'Vy — Video Creator',
    role: 'video-creator',
    output_files: ['agents/vy.md', 'video-scripts/'],
    instruction: 'Nếu brief yêu cầu video, viết kịch bản theo thời lượng và đặt trong video-scripts/, không tuyên bố có video đã render. Nếu brief không yêu cầu video, bước này được ghi skipped với lý do rõ ràng.'
  },
  {
    agent_id: 'an',
    staff: 'An — Content Reviewer',
    role: 'content-reviewer',
    output_files: ['agents/an.md', 'review.md', 'posts.json'],
    instruction: 'Kiểm duyệt độc lập brief, research, calendar, posts.draft.json và tài sản. Nếu cần sửa, ghi verdict: needs_revision cùng revision_request vào review.md và chưa tạo posts.json. Nếu đạt, ghi verdict: pass hoặc verdict: blocked, lý do theo bài, rồi xuất posts.json với trạng thái ready_for_review hoặc blocked. Không tự duyệt/đăng Facebook.'
  }
];

function requestsPoster(job) {
  return (job.formats ?? []).includes('poster') || Boolean(String(job.visual_requirement ?? '').trim());
}

function requestsVideo(job) {
  return (job.formats ?? []).some((format) => ['video', 'video_script'].includes(format)) || Boolean(String(job.video_requirement ?? '').trim());
}

export function createAgentExecutionPlan(job) {
  return ROLE_STEPS.map((step) => {
    if (step.agent_id === 'huy' && !requestsPoster(job)) return { ...step, skipped: true, skip_reason: 'Brief không yêu cầu poster hoặc visual.' };
    if (step.agent_id === 'vy' && !requestsVideo(job)) return { ...step, skipped: true, skip_reason: 'Brief không yêu cầu video hoặc kịch bản video.' };
    return { ...step, skipped: false };
  });
}

export function buildAgentStepPrompt({ job, originalPrompt, step, isRevision = false, revisionRequest = '' }) {
  const runDir = `output/${job.run_id}`;
  const inputs = {
    minh: ['brief.md', 'knowledge/topics.json', 'knowledge/fanpages/<page_id>.json'],
    nam: ['agents/minh.md', 'brief.md', 'knowledge/'],
    linh: ['agents/minh.md', 'research.md', 'sources.json', 'brief.md'],
    mai: ['agents/minh.md', 'research.md', 'calendar.md', 'knowledge/fanpages/<page_id>.json', ...(isRevision ? ['review.md'] : [])],
    huy: ['posts.draft.json', 'calendar.md'],
    vy: ['posts.draft.json', 'agents/huy.md'],
    an: ['agents/', 'brief.md', 'research.md', 'sources.json', 'calendar.md', 'posts.draft.json', 'assets/', 'video-scripts/']
  }[step.agent_id] ?? [];

  const output = step.output_files.join(', ');
  const rolePrompt = isRevision
    ? `Đây là vòng chỉnh sửa Mai theo yêu cầu thật của An:\n${revisionRequest}\nĐọc review.md, chỉnh posts.draft.json và ghi lại agents/mai.md. Không xóa lịch sử review.`
    : step.instruction;

  return [
    `Bạn đang thực thi đúng một bước của nhân viên ${step.staff} trong nhiệm vụ ${job.task_id}.`,
    `Brief gốc của Trưởng phòng: ${job.goal}`,
    `Prompt đầy đủ để giữ đúng phạm vi:\n${originalPrompt}`,
    `Thư mục run: ${runDir}/`,
    `Đọc các đầu vào nếu tồn tại: ${inputs.map((file) => `${runDir}/${file}`).join(', ')}.`,
    `Nhiệm vụ của vai trò: ${rolePrompt}`,
    `Chỉ tạo hoặc cập nhật đầu ra của vai trò: ${output}. Chuyển kết quả bằng các tệp này cho vai trò tiếp theo.`,
    'Không ghi activity.jsonl; Backend chỉ ghi nhật ký sau khi lệnh AI thật sự hoàn tất.',
    'Không sửa dữ liệu ngoài thư mục run, không đăng bài, không gọi Facebook, không đọc credential/token/cookie.',
    'Mọi dữ kiện kinh doanh chưa có trong knowledge phải được đánh dấu thiếu và không được bịa.'
  ].join('\n\n');
}

export function reviewNeedsRevision(reviewText) {
  return /^\s*verdict\s*:\s*needs_revision\b/im.test(String(reviewText ?? ''));
}

export function extractRevisionRequest(reviewText) {
  const match = String(reviewText ?? '').match(/^\s*revision_request\s*:\s*([\s\S]+)$/im);
  return match?.[1]?.trim() ?? String(reviewText ?? '').slice(0, 4000);
}
