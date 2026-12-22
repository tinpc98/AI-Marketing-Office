import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { ContentCategoryItem } from '../types';

export const ContentCategoryManager: React.FC = () => {
  const [items, setItems] = useState<ContentCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<ContentCategoryItem | null>(null);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getContentCategories();
      setItems(result.categories);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không tải được danh mục nội dung');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const startCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ status: 'active' });
    setOpen(true);
  };

  const startEdit = (item: ContentCategoryItem) => {
    setEditing(item);
    form.setFieldsValue(item);
    setOpen(true);
  };

  const save = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      if (editing) {
        await api.updateContentCategory(editing.code, values);
        message.success('Đã cập nhật danh mục nội dung');
      } else {
        await api.createContentCategory(values);
        message.success('Đã thêm danh mục nội dung');
      }
      setOpen(false);
      await load();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (code: string) => {
    try {
      await api.deleteContentCategory(code);
      message.success('Đã xóa danh mục nội dung');
      await load();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không thể xóa danh mục');
    }
  };

  return (
    <Card
      title="Danh mục nội dung tùy chỉnh"
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>Tải lại</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={startCreate}>Thêm danh mục</Button>
        </Space>
      }
    >
      <Table<ContentCategoryItem>
        rowKey="code"
        size="small"
        loading={loading}
        pagination={{ pageSize: 8 }}
        dataSource={items}
        columns={[
          { title: 'Mã', dataIndex: 'code', render: (code) => <code>{code}</code> },
          { title: 'Tên', dataIndex: 'label' },
          { title: 'Mô tả', dataIndex: 'description' },
          { title: 'Trạng thái', dataIndex: 'status', render: (status) => <Tag color={status === 'active' ? 'green' : 'default'}>{status === 'active' ? 'Đang dùng' : 'Đã tắt'}</Tag> },
          {
            title: 'Thao tác',
            key: 'actions',
            render: (_, item) => (
              <Space>
                <Button size="small" icon={<EditOutlined />} onClick={() => startEdit(item)}>Sửa</Button>
                <Popconfirm title="Xóa danh mục này?" description="Danh mục đã được dùng sẽ bị khóa xóa." onConfirm={() => void remove(item.code)}>
                  <Button size="small" danger icon={<DeleteOutlined />}>Xóa</Button>
                </Popconfirm>
              </Space>
            )
          }
        ]}
      />

      <Modal open={open} title={editing ? 'Sửa danh mục nội dung' : 'Thêm danh mục nội dung'} onCancel={() => setOpen(false)} onOk={() => void save()} confirmLoading={saving}>
        <Form form={form} layout="vertical">
          <Form.Item name="code" label="Mã danh mục" rules={[
            { required: true, message: 'Nhập mã danh mục' },
            { pattern: /^[a-z][a-z0-9-]{1,39}$/, message: 'Dùng chữ thường, số và dấu gạch ngang (2–40 ký tự)' }
          ]}>
            <Input disabled={Boolean(editing)} placeholder="vd: match-result" />
          </Form.Item>
          <Form.Item name="label" label="Tên hiển thị" rules={[{ required: true, min: 2, max: 80 }]}>
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item name="description" label="Mô tả" rules={[{ max: 240 }]}>
            <Input.TextArea rows={3} maxLength={240} />
          </Form.Item>
          <Form.Item name="status" label="Trạng thái" rules={[{ required: true }]}>
            <Select options={[{ value: 'active', label: 'Đang dùng' }, { value: 'inactive', label: 'Đã tắt' }]} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
};
