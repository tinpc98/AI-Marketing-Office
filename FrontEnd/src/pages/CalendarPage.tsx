import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  Card,
  Checkbox,
  DatePicker,
  Drawer,
  Empty,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Space,
  Tag,
  Typography,
  message
} from 'antd';
import { CalendarOutlined, WarningOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { api } from '../api/client';
import type { CalendarData, FanpageConfig, PostRecord } from '../types';
import { PostStatusTag } from '../components/StatusTag';

interface CalendarPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

export const CalendarPage: React.FC<CalendarPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [calData, setCalData] = useState<CalendarData | null>(null);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month');
  const [cursorDate, setCursorDate] = useState<Dayjs>(dayjs(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())));
  const [pageFilter, setPageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [publicationStatusFilter, setPublicationStatusFilter] = useState('');
  const [dragPostUid, setDragPostUid] = useState<string | null>(null);

  const [previewPost, setPreviewPost] = useState<PostRecord | null>(null);
  const [reschedulePost, setReschedulePost] = useState<PostRecord | null>(null);
  const [newTime, setNewTime] = useState<Dayjs | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchUids, setBatchUids] = useState<string[]>([]);
  const [batchStart, setBatchStart] = useState<Dayjs | null>(null);
  const [batchInterval, setBatchInterval] = useState(60);
  const [batchLoading, setBatchLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, fpRes] = await Promise.all([
        api.getCalendar({
          page_id: pageFilter || undefined,
          v2_status: statusFilter || undefined,
          publication_status: publicationStatusFilter || undefined
        }),
        api.getFanpages()
      ]);
      setCalData(cRes);
      setFanpages(fpRes.fanpages);
      if (cRes.scheduled.length > 0 && !pageFilter && !statusFilter) {
        const firstDate = cRes.scheduled[0].scheduled_at?.slice(0, 10);
        if (firstDate) setCursorDate(dayjs(firstDate));
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải Lịch nội dung');
    } finally {
      setLoading(false);
    }
  }, [pageFilter, statusFilter, publicationStatusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const movePostToDate = async (uid: string, targetDateStr: string, preserveTimeFrom?: string | null) => {
    const timePart = preserveTimeFrom && preserveTimeFrom.includes('T') ? preserveTimeFrom.slice(11, 19) : '09:00:00';
    const nextIso = `${targetDateStr}T${timePart}+07:00`;
    try {
      await api.reschedulePost(uid, nextIso);
      message.success(`Đã cập nhật lịch nội dung dự kiến sang ${targetDateStr} ${timePart} (+07:00)`);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể đổi lịch');
    }
  };

  const handleSaveReschedule = async () => {
    if (!reschedulePost) return;
    const iso = newTime ? `${newTime.format('YYYY-MM-DDTHH:mm:ss')}+07:00` : null;
    try {
      await api.reschedulePost(reschedulePost.uid, iso);
      message.success(iso ? `Đã đổi lịch dự kiến sang ${iso}` : 'Đã chuyển bài vào danh sách chưa có lịch');
      setReschedulePost(null);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi đổi lịch');
    }
  };

  const handleBatchSchedule = async () => {
    if (!batchStart || batchUids.length === 0) return;
    setBatchLoading(true);
    try {
      const startsAt = `${batchStart.format('YYYY-MM-DDTHH:mm:ss')}+07:00`;
      const result = await api.schedulePostsBatch(batchUids, startsAt, batchInterval);
      message.success(`Đã xếp lịch ${result.scheduled_count} bài; mỗi bài cách nhau ${batchInterval} phút.`);
      setBatchOpen(false);
      setBatchUids([]);
      await loadData();
      onDataChanged();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không xếp lịch hàng loạt được');
    } finally {
      setBatchLoading(false);
    }
  };

  const scheduled = calData?.scheduled ?? [];
  const unscheduled = calData?.unscheduled ?? [];
  const conflicts = calData?.conflicts ?? [];

  const postsByDate = (dateStr: string) =>
    scheduled.filter((p) => (p.scheduled_at ?? '').startsWith(dateStr));

  const todayVn = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const tomorrowVnDate = new Date(`${todayVn}T00:00:00Z`);
  tomorrowVnDate.setUTCDate(tomorrowVnDate.getUTCDate() + 1);
  const tomorrowVn = tomorrowVnDate.toISOString().slice(0, 10);

  const weekDays = Array.from({ length: 7 }, (_, i) => cursorDate.startOf('week').add(i, 'day'));

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message={`Lịch đăng theo Asia/Ho_Chi_Minh (+07:00) · Hôm nay ${postsByDate(todayVn).length} · Ngày mai ${postsByDate(tomorrowVn).length} · ${calData?.auto_publish_enabled ? 'Scheduler live đang bật' : 'Live publish / scheduler đang tắt'}`}
        description="Lịch đến hạn chỉ xuất bản khi bài được duyệt, snapshot còn khớp và Meta Page có quyền. Bài quá hạn sau restart cần được xử lý thủ công; không tự đăng bù hàng loạt."
      />

      {(calData?.overdue?.length ?? 0) > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`Có ${calData?.overdue?.length} bài quá hạn cần xử lý`}
          description={(calData?.overdue ?? []).map((post) => <div key={post.uid}>{post.post_id} · {post.page_id} · {post.scheduled_at}</div>)}
        />
      )}

      {conflicts.length > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined />}
          message={`Phát hiện ${conflicts.length} xung đột lịch dự kiến trên cùng Fanpage`}
          description={conflicts.map((c, idx) => (
            <div key={idx} className="text-xs">
              • <strong>{c.page_id}</strong>: {c.reason} ({c.post_a.split('::')[1]} vs {c.post_b.split('::')[1]})
            </div>
          ))}
        />
      )}

      <Card loading={loading}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Space wrap>
            <Select
              allowClear
              placeholder="Lọc Fanpage"
              style={{ width: 180 }}
              value={pageFilter || undefined}
              onChange={(v) => setPageFilter(v ?? '')}
              options={fanpages.map((fp) => ({ value: fp.id, label: fp.id }))}
            />
            <Select
              allowClear
              placeholder="Trạng thái V2"
              style={{ width: 170 }}
              value={statusFilter || undefined}
              onChange={(v) => setStatusFilter(v ?? '')}
              options={[
                { value: 'draft', label: 'Bản nháp' },
                { value: 'ready_for_review', label: 'Chờ duyệt' },
                { value: 'approved', label: 'Đã duyệt (V2)' },
                { value: 'revision_requested', label: 'Cần sửa lại' },
                { value: 'blocked', label: 'Bị chặn' }
              ]}
            />
            <Select
              allowClear
              placeholder="Trạng thái xuất bản"
              style={{ width: 190 }}
              value={publicationStatusFilter || undefined}
              onChange={(v) => setPublicationStatusFilter(v ?? '')}
              options={[
                { value: 'not_scheduled', label: 'Chưa lên lịch' },
                { value: 'scheduled', label: 'Đã lên lịch' },
                { value: 'publishing', label: 'Đang đăng' },
                { value: 'published', label: 'Đã đăng' },
                { value: 'failed', label: 'Đăng thất bại' },
                { value: 'cancelled', label: 'Đã hủy lịch' },
                { value: 'unknown_outcome', label: 'Chưa rõ kết quả' },
                { value: 'overdue', label: 'Quá hạn' }
              ]}
            />
            <DatePicker value={cursorDate} onChange={(d) => d && setCursorDate(d)} allowClear={false} />
          </Space>

          <Segmented
            value={viewMode}
            onChange={(v) => setViewMode(v as 'month' | 'week' | 'day')}
            options={[
              { label: 'Tháng', value: 'month' },
              { label: 'Tuần', value: 'week' },
              { label: 'Ngày', value: 'day' }
            ]}
          />
        </div>

        {viewMode === 'month' ? (
          <Calendar
            value={cursorDate}
            onSelect={(d) => setCursorDate(d)}
            cellRender={(current) => {
              const dateStr = current.format('YYYY-MM-DD');
              const items = postsByDate(dateStr);
              return (
                <div
                  className="min-h-[60px] space-y-1"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragPostUid) {
                      const dragged = [...scheduled, ...unscheduled].find((p) => p.uid === dragPostUid);
                      void movePostToDate(dragPostUid, dateStr, dragged?.scheduled_at);
                      setDragPostUid(null);
                    }
                  }}
                >
                  {items.map((p) => (
                    <div
                      key={p.uid}
                      draggable
                      onDragStart={() => setDragPostUid(p.uid)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewPost(p);
                      }}
                      className="text-[11px] px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-slate-800 truncate cursor-pointer hover:bg-orange-100"
                    >
                      <Badge status={p.v2_status === 'approved' ? 'success' : p.v2_status === 'blocked' ? 'error' : 'processing'} />{' '}
                      {p.scheduled_at?.slice(11, 16)} · {p.post_id}
                      <div className="text-[10px] text-slate-500">{p.publication?.status ?? 'scheduled'}</div>
                    </div>
                  ))}
                </div>
              );
            }}
          />
        ) : viewMode === 'week' ? (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {weekDays.map((day) => {
              const dateStr = day.format('YYYY-MM-DD');
              const items = postsByDate(dateStr);
              return (
                <div
                  key={dateStr}
                  className="border border-slate-200 rounded-lg p-2.5 min-h-[220px] bg-slate-50"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragPostUid) {
                      const dragged = [...scheduled, ...unscheduled].find((p) => p.uid === dragPostUid);
                      void movePostToDate(dragPostUid, dateStr, dragged?.scheduled_at);
                      setDragPostUid(null);
                    }
                  }}
                >
                  <div className="font-semibold text-xs text-slate-700 pb-2 mb-2 border-b border-slate-200">
                    {day.format('dd · DD/MM')}
                  </div>
                  <div className="space-y-2">
                    {items.length === 0 ? (
                      <div className="text-[11px] text-slate-400">Trống (kéo bài vào đây)</div>
                    ) : (
                      items.map((p) => (
                        <Card
                          key={p.uid}
                          size="small"
                          draggable
                          onDragStart={() => setDragPostUid(p.uid)}
                          className="cursor-pointer"
                          onClick={() => setPreviewPost(p)}
                        >
                          <div className="font-mono text-[11px] font-semibold text-[#F37021]">
                            {p.scheduled_at?.slice(11, 16)}
                          </div>
                          <div className="text-xs font-medium truncate">{p.post_id}</div>
                          <div className="mt-1">
                            <PostStatusTag status={p.v2_status} />
                            {p.publication?.status && <Tag className="ml-1">{p.publication.status}</Tag>}
                          </div>
                        </Card>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            <Typography.Title level={5}>Lịch ngày {cursorDate.format('DD/MM/YYYY')} (+07:00)</Typography.Title>
            {postsByDate(cursorDate.format('YYYY-MM-DD')).length === 0 ? (
              <Empty description="Không có bài nào trong ngày này" />
            ) : (
              postsByDate(cursorDate.format('YYYY-MM-DD')).map((p) => (
                <Card key={p.uid} size="small">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Space>
                      <Tag color="orange">{p.scheduled_at?.slice(11, 16)}</Tag>
                      <strong>{p.post_id}</strong>
                      <Tag>{p.page_id}</Tag>
                      <PostStatusTag status={p.v2_status} />
                      {p.publication?.status && <Tag>{p.publication.status}</Tag>}
                    </Space>
                    <Space>
                      <Button size="small" onClick={() => setPreviewPost(p)}>
                        Xem trước
                      </Button>
                      <Button
                        size="small"
                        type="primary"
                        ghost
                        onClick={() => {
                          setReschedulePost(p);
                          setNewTime(p.scheduled_at ? dayjs(p.scheduled_at.slice(0, 19)) : cursorDate.hour(9).minute(0));
                        }}
                      >
                        Đổi giờ
                      </Button>
                    </Space>
                  </div>
                  <Typography.Paragraph ellipsis={{ rows: 2 }} className="text-xs text-slate-600 mt-2 mb-0">
                    {p.effective_caption}
                  </Typography.Paragraph>
                </Card>
              ))
            )}
          </div>
        )}
      </Card>

      <Card
        title={`Bài chưa có lịch (${unscheduled.length})`}
        extra={<Button disabled={batchUids.length === 0} onClick={() => { setBatchStart(cursorDate.hour(9).minute(0).second(0)); setBatchOpen(true); }}>Lên lịch hàng loạt ({batchUids.length})</Button>}
      >
        {unscheduled.length === 0 ? (
          <Empty description="Tất cả bài viết đều đã được gán thời gian dự kiến." />
        ) : (
          <div className="flex flex-wrap gap-3">
            {unscheduled.map((p) => (
              <Card
                key={p.uid}
                size="small"
                draggable
                onDragStart={() => setDragPostUid(p.uid)}
                className="w-72 cursor-grab"
              >
                <Checkbox
                  className="mb-2"
                  checked={batchUids.includes(p.uid)}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => setBatchUids((current) => event.target.checked ? [...current, p.uid] : current.filter((uid) => uid !== p.uid))}
                >Chọn lên lịch lô</Checkbox>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold">{p.post_id}</span>
                  <PostStatusTag status={p.v2_status} />
                </div>
                <div className="text-xs text-slate-500 mt-1">{p.page_id}</div>
                <Button
                  size="small"
                  type="link"
                  icon={<CalendarOutlined />}
                  style={{ padding: 0, marginTop: 6 }}
                  onClick={() => {
                    setReschedulePost(p);
                    setNewTime(cursorDate.hour(9).minute(0).second(0));
                  }}
                >
                  Xếp lịch dự kiến
                </Button>
              </Card>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={batchOpen}
        title="Lên lịch hàng loạt (+07:00)"
        onCancel={() => setBatchOpen(false)}
        onOk={() => void handleBatchSchedule()}
        okText="Xếp lịch"
        confirmLoading={batchLoading}
      >
        <div className="space-y-3">
          <Typography.Paragraph>Đã chọn {batchUids.length} bài. Tất cả phải được duyệt, hash còn khớp và vượt kiểm tra nội dung. Lịch xung đột sẽ bị từ chối; không có bài nào được tự phê duyệt.</Typography.Paragraph>
          <DatePicker showTime format="YYYY-MM-DD HH:mm:ss" style={{ width: '100%' }} value={batchStart} onChange={setBatchStart} />
          <div className="flex items-center gap-2"><span>Khoảng cách (phút):</span><InputNumber min={60} max={1440} step={30} value={batchInterval} onChange={(value) => setBatchInterval(Number(value ?? 60))} /></div>
        </div>
      </Modal>

      <Drawer
        width={620}
        open={Boolean(previewPost)}
        onClose={() => setPreviewPost(null)}
        title={`Xem trước lịch bài: ${previewPost?.post_id}`}
        extra={
          previewPost && (
            <Button
              type="primary"
              size="small"
              onClick={() => {
                setReschedulePost(previewPost);
                setNewTime(previewPost.scheduled_at ? dayjs(previewPost.scheduled_at.slice(0, 19)) : cursorDate);
              }}
            >
              Đổi thời gian
            </Button>
          )
        }
      >
        {previewPost && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Tag color="blue">{previewPost.page_id}</Tag>
              <PostStatusTag status={previewPost.v2_status} />
              <span className="font-mono text-xs text-slate-500">{previewPost.scheduled_at || 'Chưa có lịch'}</span>
            </div>
            <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-3 rounded border border-slate-200">
              {previewPost.effective_caption}
            </pre>
            {previewPost.effective_media && (
              <img
                src={api.getMediaFileUrl(previewPost.effective_media.id)}
                alt={previewPost.post_id}
                className="w-full max-h-[380px] object-contain rounded border border-slate-200"
              />
            )}
          </div>
        )}
      </Drawer>

      <Modal
        open={Boolean(reschedulePost)}
        title={`Đổi thời gian dự kiến (+07:00) — ${reschedulePost?.post_id}`}
        onCancel={() => setReschedulePost(null)}
        onOk={handleSaveReschedule}
        okText="Lưu lịch dự kiến"
      >
        <div className="space-y-3">
          <DatePicker showTime format="YYYY-MM-DD HH:mm:ss" style={{ width: '100%' }} value={newTime} onChange={setNewTime} />
          <Button size="small" onClick={() => setNewTime(null)}>
            Bỏ lịch (đưa về danh sách chưa xếp lịch)
          </Button>
        </div>
      </Modal>
    </div>
  );
};
