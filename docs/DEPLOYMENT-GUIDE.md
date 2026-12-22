# Cài đặt và vận hành Windows (local only)

## Yêu cầu

- Node.js 22+ và npm.
- Dependency đã cài trong `BackEnd/node_modules` và `FrontEnd/node_modules`.
- Không cần `.env` hiện tại; không thêm credentials vào file môi trường.

## Cài dependency lần đầu

```powershell
npm ci --prefix BackEnd
npm ci --prefix FrontEnd
```

## Chạy

```powershell
node scripts/start-v2.mjs
```

Frontend: `http://127.0.0.1:5173`. Backend: `http://127.0.0.1:3001`. Dừng bằng `Ctrl+C`.

## Bảo trì

```powershell
npm test
npm run lint
npm run build
```

Backup `data/`, hồ sơ page, catalog và `output/` trước khi cập nhật. Chỉ bind localhost; chưa hỗ trợ triển khai LAN/Internet hay chạy nền.
