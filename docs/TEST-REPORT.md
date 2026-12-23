# Báo cáo kiểm thử cục bộ

Ngày chạy gần nhất: 2026-12-23.

- `npm test`: V1 validator 14/14, Backend 17/17 và deployment 4/4 test PASS. Gồm Codex PATH/HOME trên Windows/Linux, allowlist Nginx host/origin, PNG endpoint với renderer giả, SVG security, read-only preflight và backup/restore với SHA-256.
- `node --test scripts/check.test.mjs`: 14/14 PASS, gồm topic, category code, dates, status, footer, nguồn, assets, dedup và activity log.
- `npm run lint`: PASS.
- `npm run build`: TypeScript và Vite production build PASS. Chunk lớn nhất 509.11 kB minified / 165.02 kB gzip, vẫn cao hơn ngưỡng cảnh báo 500 kB.
- Codex CLI health: 0.179.0, ChatGPT login confirmed. Chỉ chạy health probe; không chạy job AI.
- Không chạy Linux tests, Chromium PNG render thật, browser E2E, Facebook thật hoặc Internet deployment. `wsl --list --quiet` xác nhận WSL chưa có Linux distro; máy Windows không có Chromium/Chrome trong PATH.
- Nginx/systemd unit là file mẫu chưa nạp vào hệ thống; preflight test không gọi mạng và không sửa state.

Kết quả này là kiểm thử tự động hiện có, không phải nghiệm thu toàn bộ V3.
