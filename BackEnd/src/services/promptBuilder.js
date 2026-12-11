export function buildAntigravityBriefAndPrompt(task, fanpagesMap) {
  const pageLines = task.page_ids.map((pid) => {
    const fp = fanpagesMap.get(pid);
    const label = fp ? `${fp.name} (file: knowledge/fanpages/${pid}.json)` : `knowledge/fanpages/${pid}.json`;
    return `- \`${pid}\`: ${label}`;
  });

  const topicList = (task.topics ?? []).join(', ');
  const formatsList = (task.formats ?? ['caption', 'poster']).join(', ');
  const runDir = `output/${task.run_id}`;

  const briefMarkdown = [
    `# Brief Nhiệm Vụ Marketing — ${task.task_id}`,
    '',
    `- **Task ID**: \`${task.task_id}\``,
    `- **Run ID đề xuất**: \`${task.run_id}\``,
    `- **Tên nhiệm vụ**: ${task.title}`,
    `- **Mục tiêu Marketing**: ${task.goal}`,
    `- **Khoảng thời gian**: ${task.date_from} đến ${task.date_to} (Asia/Ho_Chi_Minh +07:00)`,
    `- **Fanpage thực hiện**:`,
    ...pageLines,
    `- **Mã chủ đề**: ${topicList}`,
    `- **Số lượng bài viết**: ${task.post_count} bài`,
    `- **Định dạng nội dung**: ${formatsList}`,
    `- **Yêu cầu hình ảnh**: ${task.visual_requirement || 'Poster 1080×1080 hoặc visual brief theo nhận diện từng page'}`,
    `- **Yêu cầu video**: ${task.video_requirement || 'Không yêu cầu'}`,
    `- **Phong cách viết**: ${task.writing_style || 'Theo tone đã cấu hình trong từng hồ sơ Fanpage'}`,
    `- **Yêu cầu bổ sung**: ${task.extra_notes || 'Không có'}`
  ].join('\n');

  const promptText = [
    `Dùng skill \`marketing-manager\` (Minh) để điều phối phòng Marketing AI thực hiện nhiệm vụ \`${task.task_id}\` vào thư mục \`${runDir}/\`.`,
    '',
    `Thông tin nhiệm vụ:`,
    `- Tên nhiệm vụ: ${task.title}`,
    `- Run ID bắt buộc: ${task.run_id} (ghi toàn bộ kết quả vào ${runDir}/ và ghi rõ "Task ID: ${task.task_id}" trong brief.md)`,
    `- Fanpage tham gia (${task.page_ids.length} page):`,
    ...pageLines,
    `- Mục tiêu Marketing: ${task.goal}`,
    `- Mã chủ đề chuẩn (theo knowledge/topics.json): ${topicList}`,
    `- Số lượng bài: ${task.post_count} bài trong khoảng ${task.date_from} đến ${task.date_to} (múi giờ +07:00)`,
    `- Định dạng nội dung: ${formatsList}`,
    `- Yêu cầu hình ảnh: ${task.visual_requirement || 'Thiết kế poster 1080×1080 HTML/SVG/PNG hoặc visual brief tuân thủ bản quyền'}`,
    `- Yêu cầu video: ${task.video_requirement || 'Không yêu cầu kịch bản video'}`,
    `- Phong cách viết: ${task.writing_style || 'Tuân thủ tone và formatting_rules của từng hồ sơ Fanpage'}`,
    task.extra_notes ? `- Yêu cầu bổ sung: ${task.extra_notes}` : null,
    '',
    `Quy trình & kiểm tra bắt buộc:`,
    `1. Đọc AGENTS.md, workflows/content-pipeline.md, knowledge/topics.json và các file hồ sơ Fanpage tương ứng.`,
    `2. Phối hợp đầy đủ các vai trò cần thiết (Nam, Linh, Mai, Huy, Vy, An). Ưu tiên chạy An (Content Reviewer) trong Subagent độc lập nếu Antigravity hỗ trợ.`,
    `3. Bài thời sự (content_type: "news") phải có nguồn kiểm chứng thực tế trong research.md và sources.json; nếu thiếu nguồn phải chuyển sang blocked.`,
    `4. Không bịa giá cước, tốc độ, khuyến mại, địa bàn, cam kết hay logo chưa được cấp quyền.`,
    `5. Ghi nhật ký thực tế từng bước qua scripts/log-activity.mjs vào ${runDir}/activity.jsonl.`,
    `6. Chạy validator: node scripts/check.mjs ${runDir}/posts.json --activity ${runDir}/activity.jsonl`,
    `7. Không đăng Facebook, không tự phê duyệt (approved), không dùng API AI trả phí.`
  ]
    .filter((line) => line !== null)
    .join('\n');

  return { briefMarkdown, promptText };
}
