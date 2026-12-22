import { isValidVietnamDateTime } from '../../../scripts/check.mjs';

export const MAX_POSTS_PER_TASK = 30;
export const MAX_CAMPAIGN_POSTS = 1000;
export const MAX_POSTS_PER_BATCH = 10;
const ALLOWED_FORMATS = new Set(['caption', 'poster', 'video_script', 'video', 'link', 'multi_image']);

function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateTimeWithinDay(value) {
  if (value === undefined || value === null || value === '') return true;
  if (validCalendarDate(value)) return true;
  return isValidVietnamDateTime(value);
}

export function validateMarketingTask(input, { fanpages, topics, contentCategories, providers, includeContentMix = false } = {}) {
  const errors = [];
  const pageIds = input.page_ids;
  if (!Array.isArray(pageIds) || pageIds.length === 0) errors.push('Phải chọn ít nhất 1 Fanpage.');
  else {
    if (pageIds.some((id) => typeof id !== 'string' || !id.trim())) errors.push('Fanpage ID phải là chuỗi không rỗng.');
    if (new Set(pageIds).size !== pageIds.length) errors.push('Danh sách Fanpage bị trùng ID.');
  }

  const pagesById = new Map((fanpages ?? []).map((page) => [page.id, page]));
  for (const id of Array.isArray(pageIds) ? pageIds : []) {
    const page = pagesById.get(id);
    if (!page) errors.push(`Fanpage "${id}" không tồn tại.`);
    else if (page.status === 'inactive') errors.push(`Fanpage "${id}" đã ngừng hoạt động.`);
  }

  const postCount = Number(input.post_count);
  if (!Number.isInteger(postCount) || postCount < 1 || postCount > MAX_POSTS_PER_TASK) {
    errors.push(`Số lượng bài phải là số nguyên từ 1 đến ${MAX_POSTS_PER_TASK}.`);
  }

  const topicsByPage = input.topics_by_page;
  const sharedTopics = input.topics;
  const validCodes = new Set((topics ?? []).map((topic) => topic.code));
  const validatePageTopics = (id, codes) => {
    if (!Array.isArray(codes) || codes.length === 0) {
      errors.push(`Phải chọn ít nhất 1 chủ đề cho Fanpage "${id}".`);
      return;
    }
    if (new Set(codes).size !== codes.length) errors.push(`Danh sách chủ đề của Fanpage "${id}" bị trùng mã.`);
    const page = pagesById.get(id);
    const allowed = (page?.topics ?? []).map((topic) => (typeof topic === 'string' ? topic : topic.code));
    for (const code of codes) {
      if (typeof code !== 'string' || !validCodes.has(code)) errors.push(`Mã chủ đề "${code}" không hợp lệ.`);
      if (page && !allowed.includes(code)) errors.push(`Chủ đề "${code}" không thuộc Fanpage "${id}".`);
    }
  };
  if (topicsByPage && typeof topicsByPage === 'object' && !Array.isArray(topicsByPage)) {
    const requestedIds = Object.keys(topicsByPage).sort();
    const expectedIds = [...(Array.isArray(pageIds) ? pageIds : [])].sort();
    if (requestedIds.length !== expectedIds.length || requestedIds.some((id, index) => id !== expectedIds[index])) {
      errors.push('topics_by_page phải có đúng một mục cho từng Fanpage đã chọn.');
    }
    for (const id of expectedIds) validatePageTopics(id, topicsByPage[id]);
  } else if (!Array.isArray(sharedTopics) || sharedTopics.length === 0) {
    errors.push('Phải chọn ít nhất 1 chủ đề.');
  } else {
    if (new Set(sharedTopics).size !== sharedTopics.length) errors.push('Danh sách chủ đề bị trùng mã.');
    for (const id of Array.isArray(pageIds) ? pageIds : []) validatePageTopics(id, sharedTopics);
  }

  if (typeof input.title !== 'string' || !input.title.trim()) errors.push('Tên nhiệm vụ là bắt buộc.');
  if (typeof input.goal !== 'string' || !input.goal.trim()) errors.push('Mục tiêu Marketing là bắt buộc.');

  const from = input.date_from;
  const to = input.date_to;
  if (!validCalendarDate(from)) errors.push('Ngày bắt đầu không hợp lệ (YYYY-MM-DD).');
  if (!validCalendarDate(to)) errors.push('Ngày kết thúc không hợp lệ (YYYY-MM-DD).');
  if (validCalendarDate(from) && validCalendarDate(to) && to < from) errors.push('Ngày kết thúc không được trước ngày bắt đầu.');

  const providerId = input.provider_id || 'manual_antigravity';
  if (providers && !providers.has(providerId)) errors.push(`Provider "${providerId}" không được hỗ trợ.`);

  const categoryCodes = input.content_category_codes;
  if (categoryCodes !== undefined) {
    const validCategories = new Set((contentCategories ?? []).filter((item) => item.status !== 'inactive').map((item) => item.code));
    if (!Array.isArray(categoryCodes)) errors.push('Danh mục nội dung phải là danh sách mã.');
    else {
      if (new Set(categoryCodes).size !== categoryCodes.length) errors.push('Danh sách danh mục nội dung bị trùng.');
      for (const code of categoryCodes) if (!validCategories.has(code)) errors.push(`Danh mục nội dung "${code}" không hợp lệ hoặc đã ngừng sử dụng.`);
    }
  }

  const formats = input.formats;
  if (formats !== undefined) {
    if (!Array.isArray(formats) || formats.length === 0) errors.push('Định dạng đầu ra phải là danh sách không rỗng.');
    else {
      if (new Set(formats).size !== formats.length) errors.push('Danh sách định dạng bị trùng.');
      for (const format of formats) if (!ALLOWED_FORMATS.has(format)) errors.push(`Định dạng "${format}" không được hỗ trợ.`);
    }
  }

  if (includeContentMix) {
    const mix = input.content_mix ?? { news: 0, evergreen: 100, promo: 0 };
    const values = ['news', 'evergreen', 'promo'].map((key) => Number(mix[key] ?? 0));
    if (values.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
      errors.push('Tỷ lệ nội dung phải nằm trong khoảng 0–100%.');
    } else if (values.reduce((sum, value) => sum + value, 0) !== 100) {
      errors.push('Tổng tỷ lệ news, evergreen và promo phải bằng 100%.');
    }
  }

  return errors;
}

export function validateCampaign(input, options = {}) {
  const errors = [];
  const pageIds = input.page_ids;
  if (!Array.isArray(pageIds) || pageIds.length === 0) errors.push('Chọn ít nhất 1 Fanpage.');
  else if (new Set(pageIds).size !== pageIds.length) errors.push('Danh sách Fanpage bị trùng ID.');
  const postsPerDay = Number(input.posts_per_day);
  const days = Number(input.days);
  const batchSize = Number(input.max_posts_per_batch ?? 3);
  if (!Number.isInteger(postsPerDay) || postsPerDay < 1) errors.push('Số bài/ngày phải là số nguyên dương.');
  if (!Number.isInteger(days) || days < 1) errors.push('Số ngày phải là số nguyên dương.');
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MAX_POSTS_PER_BATCH) {
    errors.push(`Cỡ batch phải là số nguyên từ 1 đến ${MAX_POSTS_PER_BATCH}.`);
  }
  if (!validCalendarDate(input.date_from)) errors.push('Ngày bắt đầu không hợp lệ (YYYY-MM-DD).');
  if (Number.isInteger(postsPerDay) && postsPerDay > 0 && Number.isInteger(days) && days > 0 && Array.isArray(pageIds)) {
    if (postsPerDay * days * pageIds.length > MAX_CAMPAIGN_POSTS) {
      errors.push(`Chiến dịch vượt giới hạn ${MAX_CAMPAIGN_POSTS} bài.`);
    }
  }
  if (typeof input.title !== 'string' || !input.title.trim()) errors.push('Tên chiến dịch là bắt buộc.');
  if (!validCalendarDate(input.date_from)) errors.push('Ngày bắt đầu không hợp lệ (YYYY-MM-DD).');
  const pagesById = new Map((options.fanpages ?? []).map((page) => [page.id, page]));
  for (const id of Array.isArray(pageIds) ? pageIds : []) {
    const page = pagesById.get(id);
    if (!page) errors.push(`Fanpage "${id}" không tồn tại.`);
    else if (page.status === 'inactive') errors.push(`Fanpage "${id}" đã ngừng hoạt động.`);
  }
  const providerId = input.provider_id || 'manual_antigravity';
  if (options.providers && !options.providers.has(providerId)) errors.push(`Provider "${providerId}" không được hỗ trợ.`);

  if (input.content_category_codes !== undefined) {
    const validCategories = new Set((options.contentCategories ?? []).filter((item) => item.status !== 'inactive').map((item) => item.code));
    if (!Array.isArray(input.content_category_codes)) errors.push('Danh mục nội dung phải là danh sách mã.');
    else {
      if (new Set(input.content_category_codes).size !== input.content_category_codes.length) errors.push('Danh sách danh mục nội dung bị trùng.');
      for (const code of input.content_category_codes) if (!validCategories.has(code)) errors.push(`Danh mục nội dung "${code}" không hợp lệ hoặc đã ngừng sử dụng.`);
    }
  }

  const mix = input.content_mix ?? { news: 0, evergreen: 100, promo: 0 };
  const values = ['news', 'evergreen', 'promo'].map((key) => Number(mix[key] ?? 0));
  if (values.some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    errors.push('Tỷ lệ nội dung phải nằm trong khoảng 0–100%.');
  } else if (values.reduce((sum, value) => sum + value, 0) !== 100) {
    errors.push('Tổng tỷ lệ news, evergreen và promo phải bằng 100%.');
  }
  return errors;
}

export function isValidTaskDateTime(value) {
  return dateTimeWithinDay(value);
}
