import { useState } from 'react';
import { Alert, Button, Form, Input, Modal, Typography, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { normalizeFacebookUrl, suggestFanpageId } from '../../../shared/facebook.js';
import { api } from '../api/client';

type Props = { onAdded: () => void };

export function AddFanpage({ reservedIds, onAdded }: Props & { reservedIds: string[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm<{ name: string; id?: string; facebook_url?: string }>();
  const [custom, setCustom] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (busy) return;
    setError('');
    try {
      const values = await form.validateFields();
      setBusy(true);
      const { fanpage } = await api.createFanpage({
        name: values.name.trim(), id: values.id?.trim() || undefined, facebook_url: values.facebook_url?.trim() || null
      });
      setOpen(false);
      message.success('Đã thêm ' + fanpage.name + '. Chọn Sửa để bổ sung bộ nhớ thương hiệu.');
      onAdded();
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally { setBusy(false); }
  };
  return <>
    <Button type="primary" icon={<PlusOutlined />} onClick={() => {
      setError(''); setCustom(false); form.resetFields(); setOpen(true);
    }}>Thêm Fanpage</Button>
    <Modal forceRender open={open} title="Thêm Fanpage" okText="Tạo Fanpage" confirmLoading={busy}
      onCancel={() => !busy && setOpen(false)} onOk={save}>
      <Form form={form} name="quick" layout="vertical" onFinish={save}
        onValuesChange={(changed, all) => {
          setError('');
          if ('id' in changed) setCustom(Boolean(changed.id?.trim()));
          if ('name' in changed && !custom) {
            form.setFieldValue('id', all.name?.trim() ? suggestFanpageId(all.name, new Set(reservedIds)) : '');
          }
        }}>
        <Form.Item name="name" label="Tên Fanpage" rules={[{ required: true, whitespace: true, message: 'Nhập tên Fanpage.' }]}>
          <Input placeholder="Tên chính thức hoặc tên nháp" />
        </Form.Item>
        <Form.Item name="id" label="ID nội bộ" extra="Tự đề xuất theo tên. Có thể sửa trước khi tạo."
          rules={[{ pattern: /^[a-z0-9][a-z0-9-]{1,48}$/, message: 'Dùng 2–49 chữ thường, số hoặc gạch nối, bắt đầu bằng chữ hoặc số.' }]}>
          <Input placeholder="Tự động" />
        </Form.Item>
        <Form.Item name="facebook_url" label="URL Facebook (tùy chọn)" rules={[{
          validator: async (_, value) => {
            if (value?.trim() && !normalizeFacebookUrl(value)) throw new Error('Dùng facebook.com/ten.trang hoặc facebook.com/profile.php?id=123.');
          }
        }]}>
          <Input placeholder="facebook.com/profile.php?id=…" onBlur={e => {
            const normalized = normalizeFacebookUrl(e.target.value);
            if (normalized) form.setFieldValue('facebook_url', normalized);
          }} />
        </Form.Item>
        <Typography.Paragraph type="secondary">
          Bạn có thể soạn nội dung khi chưa kết nối Facebook. Chọn Sửa sau khi tạo để thêm chủ đề, hotline và quy tắc nội dung.
        </Typography.Paragraph>
        {error && <Alert type="error" showIcon message={error} />}
      </Form>
    </Modal>
  </>;
}
