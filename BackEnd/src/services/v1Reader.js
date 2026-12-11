import fs from 'node:fs';
import path from 'node:path';

const STAFF_ORDER = [
  {
    id: 'minh',
    skillDir: 'marketing-manager',
    name: 'Minh',
    roleTitle: 'Trưởng phòng Marketing',
    shortRole: 'Marketing Manager',
    avatarColor: '#F37021',
    initials: 'MK'
  },
  {
    id: 'nam',
    skillDir: 'research',
    name: 'Nam',
    roleTitle: 'Nghiên cứu & Kiểm chứng',
    shortRole: 'Research',
    avatarColor: '#0284C7',
    initials: 'NR'
  },
  {
    id: 'linh',
    skillDir: 'strategy',
    name: 'Linh',
    roleTitle: 'Chiến lược Nội dung',
    shortRole: 'Strategy',
    avatarColor: '#7C3AED',
    initials: 'LS'
  },
  {
    id: 'mai',
    skillDir: 'content-writer',
    name: 'Mai',
    roleTitle: 'Content Writer',
    shortRole: 'Content',
    avatarColor: '#059669',
    initials: 'MC'
  },
  {
    id: 'huy',
    skillDir: 'graphic-designer',
    name: 'Huy',
    roleTitle: 'Thiết kế Hình ảnh',
    shortRole: 'Designer',
    avatarColor: '#EA580C',
    initials: 'HD'
  },
  {
    id: 'vy',
    skillDir: 'video-creator',
    name: 'Vy',
    roleTitle: 'Kịch bản Video ngắn',
    shortRole: 'Video',
    avatarColor: '#DB2777',
    initials: 'VV'
  },
  {
    id: 'an',
    skillDir: 'content-reviewer',
    name: 'An',
    roleTitle: 'Kiểm duyệt Độc lập',
    shortRole: 'Reviewer',
    avatarColor: '#0F172A',
    initials: 'AR'
  }
];

function parseFrontmatter(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(normalized);
  if (!match) return { meta: {}, body: normalized };
  const meta = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      meta[key] = value;
    }
  }
  return { meta, body: match[2] };
}

function extractSections(body) {
  const sections = {};
  const matches = [...body.matchAll(/^##\s+(.+)$/gm)];
  for (let i = 0; i < matches.length; i++) {
    const title = matches[i][1].trim();
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : body.length;
    const content = body.slice(start, end).trim();
    sections[title] = content;
  }
  return sections;
}

export function readStaffSkills(workspaceRoot) {
  return STAFF_ORDER.map((member) => {
    const skillPath = path.join(workspaceRoot, '.agents', 'skills', member.skillDir, 'SKILL.md');
    let frontmatter = {};
    let sections = {};
    let rawMarkdown = '';

    if (fs.existsSync(skillPath)) {
      rawMarkdown = fs.readFileSync(skillPath, 'utf8');
      const parsed = parseFrontmatter(rawMarkdown);
      frontmatter = parsed.meta;
      sections = extractSections(parsed.body);
    }

    const pick = (prefix) => {
      const key = Object.keys(sections).find((k) => k.toLowerCase().includes(prefix.toLowerCase()));
      return key ? sections[key] : '';
    };

    return {
      ...member,
      skill_name: frontmatter.name || member.skillDir,
      skill_description: frontmatter.description || '',
      skill_path: `.agents/skills/${member.skillDir}/SKILL.md`,
      mission: pick('Mô tả nhiệm vụ'),
      permissions: pick('Phạm vi quyền hạn'),
      inputs: pick('Dữ liệu đầu vào'),
      outputs_spec: pick('Định dạng đầu ra'),
      tools: pick('Công cụ được phép sử dụng'),
      completion_criteria: pick('Tiêu chí hoàn thành'),
      handoff: pick('Quy trình bàn giao'),
      error_handling: pick('Phương án xử lý lỗi'),
      raw_markdown: rawMarkdown
    };
  });
}

export function readTopics(workspaceRoot) {
  const topicsFile = path.join(workspaceRoot, 'knowledge', 'topics.json');
  if (!fs.existsSync(topicsFile)) return [];
  const parsed = JSON.parse(fs.readFileSync(topicsFile, 'utf8'));
  return Array.isArray(parsed.topics) ? parsed.topics : [];
}

export function readFanpageTemplate(workspaceRoot) {
  const tplPath = path.join(workspaceRoot, 'knowledge', 'templates', 'fanpage.json');
  if (!fs.existsSync(tplPath)) return null;
  return JSON.parse(fs.readFileSync(tplPath, 'utf8'));
}

export function readAllFanpageFiles(workspaceRoot) {
  const dir = path.join(workspaceRoot, 'knowledge', 'fanpages');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => {
      const fullPath = path.join(dir, file);
      const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      return { file, fullPath, data };
    });
}
