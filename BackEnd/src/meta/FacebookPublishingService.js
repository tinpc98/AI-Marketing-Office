import fs from 'node:fs';
import path from 'node:path';

function assertImagePath(filePath) {
  const absolute = path.resolve(filePath);
  const extension = path.extname(absolute).toLowerCase();
  const mimeTypes = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff' };
  const mimeType = mimeTypes[extension];
  if (!mimeType) throw new Error('Meta Page publishing supports a supported image file only.');
  const stat = fs.statSync(absolute);
  if (!stat.isFile() || stat.size < 1 || stat.size > 10 * 1024 * 1024) throw new Error('Meta Page images must be regular files no larger than 10 MB.');
  return { absolute, mimeType, name: path.basename(absolute) };
}

export class FacebookPublishingService {
  constructor({ graphClient } = {}) {
    this.graphClient = graphClient;
  }

  async publishText({ pageId, pageToken, message, link } = {}) {
    const text = String(message ?? '').trim();
    if (!text && !link) throw new Error('A Facebook Page post needs message or link content.');
    const body = new URLSearchParams();
    if (text) body.set('message', text);
    if (link) {
      const url = new URL(link);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Post link must use HTTP or HTTPS.');
      body.set('link', url.toString());
    }
    const response = await this.graphClient.request(`${encodeURIComponent(pageId)}/feed`, {
      method: 'POST', token: pageToken, body
    });
    return this.withPostDetails(response.id, pageToken);
  }

  async publishPhoto({ pageId, pageToken, message, mediaPath } = {}) {
    const file = assertImagePath(mediaPath);
    const formData = new FormData();
    formData.set('message', String(message ?? ''));
    formData.set('published', 'true');
    formData.set('source', new Blob([fs.readFileSync(file.absolute)], { type: file.mimeType }), file.name);
    const response = await this.graphClient.request(`${encodeURIComponent(pageId)}/photos`, {
      method: 'POST', token: pageToken, formData
    });
    return this.withPostDetails(response.post_id ?? response.id, pageToken);
  }

  async publishMultiPhoto({ pageId, pageToken, message, mediaPaths } = {}) {
    if (!Array.isArray(mediaPaths) || mediaPaths.length < 2 || mediaPaths.length > 10) {
      throw new Error('A multi-photo Page post requires between 2 and 10 local images.');
    }
    const photoIds = [];
    for (const mediaPath of mediaPaths) {
      const file = assertImagePath(mediaPath);
      const formData = new FormData();
      formData.set('published', 'false');
      formData.set('source', new Blob([fs.readFileSync(file.absolute)], { type: file.mimeType }), file.name);
      const response = await this.graphClient.request(`${encodeURIComponent(pageId)}/photos`, {
        method: 'POST', token: pageToken, formData
      });
      if (!response.id) throw new Error('Meta did not return an ID for an uploaded unpublished photo.');
      photoIds.push(String(response.id));
    }
    const body = new URLSearchParams();
    body.set('message', String(message ?? ''));
    photoIds.forEach((id, index) => body.set(`attached_media[${index}]`, JSON.stringify({ media_fbid: id })));
    const response = await this.graphClient.request(`${encodeURIComponent(pageId)}/feed`, {
      method: 'POST', token: pageToken, body
    });
    return { ...(await this.withPostDetails(response.id, pageToken)), attached_photo_ids: photoIds };
  }

  async withPostDetails(postId, pageToken) {
    if (!postId) throw new Error('Meta did not return a Facebook post ID.');
    let details = { id: String(postId) };
    try {
      details = await this.graphClient.getPost(String(postId), pageToken);
    } catch {
      // The publish request succeeded; a follow-up read failure does not make publishing uncertain.
    }
    return {
      facebook_post_id: String(postId),
      permalink_url: details.permalink_url ?? null,
      created_time: details.created_time ?? null,
      is_published: details.is_published ?? true
    };
  }
}
