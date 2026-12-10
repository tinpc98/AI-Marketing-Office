import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2];
const errors = [];
function fail(msg) { errors.push(msg); }
function read(p) { return JSON.parse(fs.readFileSync(p,'utf8')); }
function safeAsset(p, base) {
  if (typeof p !== 'string' || !p.trim() || path.isAbsolute(p) || p.includes('\\')) return false;
  const full = path.resolve(base,p), rel = path.relative(base,full);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(full)) return false;
  const realRel = path.relative(fs.realpathSync(base), fs.realpathSync(full));
  return !realRel.startsWith('..') && !path.isAbsolute(realRel) && fs.statSync(full).isFile();
}
try {
 if (!file) throw new Error('Usage: node scripts/check.mjs <posts.json>');
 const base = path.dirname(path.resolve(file));
 const posts = read(file);
 const profiles = new Map(fs.readdirSync(path.join(root,'knowledge/fanpages')).filter(x=>x.endsWith('.json')).map(x=>{ const p=read(path.join(root,'knowledge/fanpages',x)); return [p.id,p]; }));
 if (!Array.isArray(posts) || posts.length===0) throw new Error('Expected nonempty array');
 const ids = new Set(); const captions = new Set();
 for (const [i,p] of posts.entries()) {
   const tag = `post ${i+1}`;
   if (!p || typeof p !== 'object' || Array.isArray(p)) {fail(`${tag}: invalid record`); continue;}
   if (typeof p.id !== 'string' || !p.id.trim() || ids.has(p.id)) fail(`${tag}: missing/duplicate id`); ids.add(p.id);
   const profile=profiles.get(p.page_id); if(!profile) fail(`${tag}: unknown page_id`);
   if (typeof p.topic !== 'string' || !p.topic.trim()) fail(`${tag}: missing topic`);
   if (typeof p.proposed_at !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/.test(p.proposed_at) || !Number.isFinite(Date.parse(p.proposed_at))) fail(`${tag}: proposed_at must be ISO +07:00`);
   if (!['draft','blocked','ready_for_review'].includes(p.status)) fail(`${tag}: invalid status`);
   if (p.status==='blocked' && (typeof p.blocked_reason!=='string' || !p.blocked_reason.trim())) fail(`${tag}: blocked_reason required`);
   if (typeof p.caption!=='string' || (p.status!=='blocked' && !p.caption.trim())) fail(`${tag}: caption missing`);
   else if(p.caption.trim() && p.status!=='blocked') {
      const normalized=p.caption.trim().replace(/\s+/g,' ').toLowerCase(); if(captions.has(normalized)) fail(`${tag}: duplicate caption`); captions.add(normalized);
      if(profile?.footer && (profile.footer_scope==='all' || profile.footer_scope===p.topic) && !p.caption.trimEnd().endsWith(profile.footer)) fail(`${tag}: missing exact footer`);
      if(profile?.id==='fpt-football' && p.caption.includes('**')) fail(`${tag}: Markdown bold forbidden`);
   }
   if (!Array.isArray(p.source_ids) || p.source_ids.some(s=>typeof s!=='string'||!s.trim())) fail(`${tag}: invalid source_ids`);
   if (!p.visual || !['none','brief','asset'].includes(p.visual.kind)) fail(`${tag}: invalid visual kind`);
   else { if(p.visual.kind==='asset'&&!safeAsset(p.visual.asset_path,base)) fail(`${tag}: asset missing or unsafe path`); if(p.visual.kind!=='asset'&&p.visual.asset_path!==null) fail(`${tag}: asset_path must be null`); if(p.visual.kind==='brief'&&(typeof p.visual.description!=='string'||!p.visual.description.trim())) fail(`${tag}: missing visual brief`); }
   if(p.video_script_path!==null && !safeAsset(p.video_script_path,base)) fail(`${tag}: invalid video script path`);
 }
 if(errors.length) { console.error(errors.join('\n')); process.exitCode=1; } else console.log(`PASS: ${posts.length} record(s). Structural checks only; human review still required.`);
} catch(e) { console.error(e.message); process.exitCode=1; }
