import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ALLOWED_MEDIA_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.html',
  '.md',
  '.mp4',
  '.webm'
]);

/**
 * Resolve a relative storage path strictly inside allowedBaseDir.
 * Rejects traversal, absolute paths, null bytes, backslashes, or symlinks escaping root.
 */
export function resolveSafeFile(allowedBaseDir, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim() || relativePath.includes('\0')) {
    return { ok: false, reason: 'Invalid file path' };
  }
  const normalizedInput = relativePath.replace(/\\/g, '/').trim();
  if (
    path.isAbsolute(relativePath) ||
    normalizedInput.startsWith('/') ||
    /^[a-zA-Z]:/.test(normalizedInput) ||
    normalizedInput.split('/').includes('..')
  ) {
    return { ok: false, reason: 'Path traversal or absolute path is forbidden' };
  }

  const baseResolved = path.resolve(allowedBaseDir);
  if (!fs.existsSync(baseResolved)) {
    return { ok: false, reason: 'Base directory does not exist' };
  }

  const segments = normalizedInput.split('/').filter(Boolean);
  const candidate = path.resolve(baseResolved, ...segments);
  const rel = path.relative(baseResolved, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !rel) {
    return { ok: false, reason: 'Path escapes allowed directory' };
  }

  if (!fs.existsSync(candidate)) {
    return { ok: false, reason: 'File does not exist', notFound: true };
  }

  let currentPath = baseResolved;
  for (const segment of segments) {
    currentPath = path.join(currentPath, segment);
    try {
      if (fs.lstatSync(currentPath).isSymbolicLink()) {
        return { ok: false, reason: 'Symbolic links are not allowed in media paths' };
      }
    } catch {
      return { ok: false, reason: 'File path could not be inspected safely' };
    }
  }

  const realBase = fs.realpathSync(baseResolved);
  const realCandidate = fs.realpathSync(candidate);
  const realRel = path.relative(realBase, realCandidate);
  if (realRel.startsWith('..') || path.isAbsolute(realRel) || !realRel) {
    return { ok: false, reason: 'Symlink escapes allowed directory' };
  }

  const stat = fs.statSync(realCandidate);
  if (!stat.isFile()) {
    return { ok: false, reason: 'Target is not a file' };
  }

  const ext = path.extname(realCandidate).toLowerCase();
  if (!ALLOWED_MEDIA_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `File extension "${ext}" is not allowed in media endpoints` };
  }

  return { ok: true, fullPath: realCandidate, ext, size: stat.size, relPath: realRel.replace(/\\/g, '/') };
}

export function sanitizeUploadFilename(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  const base = path
    .basename(originalName, ext)
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'asset';
  return `${Date.now()}-${crypto.randomUUID()}-${base}${ext}`;
}
