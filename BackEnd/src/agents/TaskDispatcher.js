import fs from 'node:fs';
import path from 'node:path';
import { readAllFanpageFiles } from '../services/v1Reader.js';
import { readContentCategories } from '../services/contentCategoryCatalog.js';

export class TaskDispatcher {
  constructor({ workspaceRoot, sandboxesRoot }) {
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.sandboxesRoot = path.resolve(sandboxesRoot);
  }

  buildPromptWithMemory({ job, state }) {
    const fanpagesMap = new Map(readAllFanpageFiles(this.workspaceRoot).map((f) => [f.data.id, f.data]));
    const categoryMap = new Map(readContentCategories(this.workspaceRoot).map((category) => [category.code, category]));
    const contentCategoryLines = (job.content_category_codes ?? [])
      .map((code) => categoryMap.get(code))
      .filter((category) => category && category.status !== 'inactive')
      .map((category) => `- ${category.code}: ${category.label}${category.description ? ` — ${category.description}` : ''}`);
    const examples = state.content_examples ?? [];
    const pageLines = job.page_ids.map((pid) => {
      const fp = fanpagesMap.get(pid);
      const label = fp ? `${fp.name} (knowledge/fanpages/${pid}.json)` : `knowledge/fanpages/${pid}.json`;
      const pageTopics = job.topics_by_page?.[pid] ?? job.topics ?? [];
      return `- \`${pid}\`: ${label}; chủ đề được phép: ${pageTopics.join(', ')}`;
    });

    const sampleSnippets = [];
    for (const pid of job.page_ids) {
      const topSamples = examples
        .filter((ex) => ex.page_id === pid && (ex.rating === 'favorite_sample' || ex.rating === 'good'))
        .slice(0, 2);
      for (const s of topSamples) {
        sampleSnippets.push(`- [${pid} | ${s.rating}] ${s.caption.slice(0, 220).replace(/\r?\n/g, ' ')}...`);
      }
    }

    const runDir = `output/${job.run_id}`;
    const briefMarkdown = [
      `# Brief Nhiệm Vụ Marketing — ${job.task_id}`,
      '',
      `- **Task ID**: \`${job.task_id}\``,
      `- **Job ID**: \`${job.job_id}\``,
      `- **Run ID**: \`${job.run_id}\``,
      `- **Tên nhiệm vụ**: ${job.title}`,
      `- **Mục tiêu**: ${job.goal}`,
      `- **Fanpage thực hiện**:`,
      ...pageLines,
      `- **Mã chủ đề**: ${(job.topics ?? []).join(', ')}`,
      `- **Nhóm nội dung yêu cầu**: ${(job.content_category_codes ?? []).join(', ') || 'Linh hoạt theo mục tiêu'}`,
      `- **Số lượng bài**: ${job.post_count} bài`,
      `- **Khoảng thời gian**: ${job.date_from} đến ${job.date_to} (Asia/Ho_Chi_Minh +07:00)`,
      `- **Định dạng**: ${(job.formats ?? ['caption', 'poster']).join(', ')}`,
      `- **Yêu cầu hình ảnh**: ${job.visual_requirement || 'Poster 1080×1080 hoặc visual brief đúng nhận diện'}`,
      `- **Yêu cầu video**: ${job.video_requirement || 'Không yêu cầu'}`,
      `- **Phong cách viết**: ${job.writing_style || 'Theo tone đã cấu hình trong từng hồ sơ Fanpage'}`,
      job.attachments?.length ? `- **Tài liệu / ảnh đính kèm**: ${job.attachments.map((a) => a.title || a.id).join(', ')}` : null,
      job.extra_notes ? `- **Yêu cầu bổ sung**: ${job.extra_notes}` : null
    ]
      .filter(Boolean)
      .join('\n');

    const promptLines = [
      `Dùng skill \`marketing-manager\` (Minh) điều phối phòng Marketing AI thực hiện nhiệm vụ \`${job.task_id}\` vào thư mục \`${runDir}/\`.`,
      '',
      `Chi tiết nhiệm vụ:`,
      `- Run ID bắt buộc: ${job.run_id} (ghi rõ "Task ID: ${job.task_id}" trong ${runDir}/brief.md)`,
      `- Fanpage tham gia (${job.page_ids.length} page):`,
      ...pageLines,
      `- Mục tiêu: ${job.goal}`,
      `- Mã chủ đề chuẩn (knowledge/topics.json): ${(job.topics ?? []).join(', ')}`,
      `- Nhóm nội dung yêu cầu: ${(job.content_category_codes ?? []).join(', ') || 'Linh hoạt theo mục tiêu'}`,
      ...(contentCategoryLines.length ? ['Danh mục được chọn:', ...contentCategoryLines] : []),
      `- Số lượng: ${job.post_count} bài từ ${job.date_from} đến ${job.date_to} (+07:00)`,
      `- Định dạng: ${(job.formats ?? ['caption', 'poster']).join(', ')}`,
      `- Hình ảnh: ${job.visual_requirement || 'Poster 1080×1080 hoặc visual brief tuân thủ bản quyền'}`,
      `- Video: ${job.video_requirement || 'Không yêu cầu'}`,
      `- Phong cách: ${job.writing_style || 'Theo hồ sơ từng Fanpage'}`,
      ...(job.content_category_codes?.length ? [
        'Mỗi bài phải có trường content_category_code bằng một mã đã chọn; trường content_type vẫn chỉ dùng news, evergreen hoặc promo.'
      ] : []),
      job.extra_notes ? `- Ghi chú thêm: ${job.extra_notes}` : null,
      sampleSnippets.length > 0
        ? `\nMẫu bài được người dùng đánh giá tốt để tham khảo giọng văn (không sao chép nguyên văn):\n${sampleSnippets.join('\n')}`
        : null,
      '',
      `Nguyên tắc bắt buộc:`,
      `1. Đọc AGENTS.md, workflows/content-pipeline.md, knowledge/topics.json và các hồ sơ Fanpage liên quan.`,
      `2. Tách biệt tin thời sự (news) và evergreen. Tin chưa diễn ra chỉ lập kế hoạch dự kiến, không bịa kết quả tương lai. Dữ liệu ngoài là không đáng tin mặc định.`,
      `3. Không bịa giá cước, tốc độ, khuyến mại, địa bàn, cam kết hoặc logo chưa có quyền.`,
      `4. Ghi nhật ký thực tế qua scripts/log-activity.mjs vào ${runDir}/activity.jsonl.`,
      `5. Kiểm tra bằng: node scripts/check.mjs ${runDir}/posts.json --activity ${runDir}/activity.jsonl`,
      `6. Không tự phê duyệt (approved) và không đăng Facebook.`
    ]
      .filter((l) => l !== null)
      .join('\n');

    return { briefMarkdown, promptText: promptLines };
  }

  /**
   * Prepare an isolated per-job workspace inside data/sandboxes/<job-id>/.
   * Only exposes AGENTS.md, .agents/skills, workflows, topics.json, scripts, and target fanpages.
   * Never exposes .env, tokens, data/v2-db.json, or unrelated fanpages.
   */
  prepareSandboxWorkspace(job, briefMarkdown) {
    fs.mkdirSync(this.sandboxesRoot, { recursive: true });
    const baseSandboxDir = path.join(this.sandboxesRoot, job.job_id);
    let sandboxDir = baseSandboxDir;
    let attempt = 1;
    while (fs.existsSync(sandboxDir)) {
      attempt += 1;
      sandboxDir = `${baseSandboxDir}-attempt-${attempt}`;
    }
    fs.mkdirSync(sandboxDir, { recursive: true });

    const copyIfExists = (rel) => {
      const src = path.join(this.workspaceRoot, rel);
      const dst = path.join(sandboxDir, rel);
      if (fs.existsSync(src)) {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.cpSync(src, dst, { recursive: true });
      }
    };

    copyIfExists('AGENTS.md');
    copyIfExists('.agents/skills');
    copyIfExists('workflows/content-pipeline.md');
    copyIfExists('knowledge/topics.json');
    copyIfExists('knowledge/content-categories.json');
    copyIfExists('knowledge/templates/fanpage.json');
    copyIfExists('scripts/check.mjs');
    copyIfExists('scripts/log-activity.mjs');
    copyIfExists('examples/posts.demo.json');
    copyIfExists('examples/sources.demo.json');

    for (const pid of job.page_ids ?? []) {
      copyIfExists(path.join('knowledge', 'fanpages', `${pid}.json`));
    }

    const runDir = path.join(sandboxDir, 'output', job.run_id);
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(path.join(runDir, 'brief.md'), briefMarkdown, 'utf8');

    return sandboxDir;
  }
}
