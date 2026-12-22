import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const CODE_RE = /^[a-z][a-z0-9-]{1,39}$/;

export function contentCategoryFile(workspaceRoot) {
  return path.join(path.resolve(workspaceRoot), 'knowledge', 'content-categories.json');
}

export function readContentCategories(workspaceRoot) {
  const filePath = contentCategoryFile(workspaceRoot);
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!Array.isArray(parsed.categories)) throw new Error('Catalog content categories không hợp lệ.');
  return parsed.categories.map((item) => ({ ...item, status: item.status ?? 'active' }));
}

export function validateContentCategory(input, { existing = [], currentCode = null } = {}) {
  const errors = [];
  const code = String(input?.code ?? '').trim();
  const label = String(input?.label ?? '').trim();
  const description = String(input?.description ?? '').trim();
  if (!CODE_RE.test(code)) errors.push('Mã danh mục phải là chữ thường/kebab-case, dài 2–40 ký tự.');
  if (label.length < 2 || label.length > 80) errors.push('Tên danh mục phải dài 2–80 ký tự.');
  if (description.length > 240) errors.push('Mô tả danh mục không được quá 240 ký tự.');
  if (existing.some((item) => item.code === code && item.code !== currentCode)) errors.push(`Mã danh mục "${code}" đã tồn tại.`);
  const status = input?.status ?? 'active';
  if (!['active', 'inactive'].includes(status)) errors.push('Trạng thái danh mục phải là active hoặc inactive.');
  return errors;
}

export function writeContentCategories(workspaceRoot, categories) {
  const filePath = contentCategoryFile(workspaceRoot);
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  try {
    fs.writeFileSync(tempPath, `${JSON.stringify({ version: '1.0', categories }, null, 2)}\n`, { flag: 'wx' });
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try { fs.rmSync(tempPath, { force: true }); } catch {}
    throw error;
  }
}
