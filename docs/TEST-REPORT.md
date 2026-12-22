# Báo cáo kiểm thử cục bộ

Ngày chạy gần nhất: 2026-12-22.

- `npm test` tại `BackEnd/`: 12/12 test PASS. Bao gồm API, provider auth detection, timeout/environment whitelist, 10 page import case, job queue/recovery, validation, category catalog, publication dry-run, Mock Graph Client, partial/cancelled sync và concurrent JSON update.
- `node --test scripts/check.test.mjs`: 14/14 PASS, gồm topic, category code, dates, status, footer, nguồn, assets, dedup và activity log.
- `npm run lint` tại `FrontEnd/`: PASS.
- `npm run build` tại `FrontEnd/`: TypeScript và Vite production build PASS. Sau khi bỏ manual Ant Design vendor chunk, chunk lớn nhất là 508.46 kB minified / 164.89 kB gzip, vẫn cao hơn ngưỡng cảnh báo 500 kB.
- Codex CLI health: 0.179.0, ChatGPT login confirmed. Chỉ chạy health probe; không chạy job AI.
- Không chạy browser E2E (node_repl/Playwright/Puppeteer không khả dụng), scheduler worker hay Facebook thật. Mock Graph test chạy trong backend suite.

Kết quả này là kiểm thử tự động hiện có, không phải nghiệm thu toàn bộ V3.
