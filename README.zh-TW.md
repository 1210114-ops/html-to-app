# HTML to App（繁體中文）

[English](README.md)

上傳一個 HTML 檔案，產生連結，加到 iPhone 主畫面後全螢幕開啟，就像原生 App。
不用打包、不用上架、不用維護伺服器，全部跑在 Cloudflare 免費方案。

## 做法統整

- **雙 Worker + KV**：上傳端（唯一介面、密碼驗證）與內容端（唯讀、服務 HTML）
  分開兩個 `workers.dev` 子網域。兩者是不同 origin 也是不同 site，上傳的 HTML
  裡的 JavaScript 讀不到上傳憑證、也呼叫不了上傳/刪除 API，避免儲存型 XSS 架構。
- **僅本人可上傳**：密碼登入後發 HttpOnly cookie，密碼是 Worker secret，不進程式碼。
- **連結不可猜**：128-bit 隨機 ID，無列表、無索引。
- **連結不可變**：每次上傳新連結，更新需重新加入主畫面，避開快取舊版問題。
- **送出時注入 meta**：原始 HTML 不修改；送出時補 standalone 設定、名稱、圖示、
  manifest，缺 viewport 時才補 `width=device-width, initial-scale=1`（缺 viewport
  是主畫面排版跑掉的主因），狀態列用不透明 default 避免內容被遮。
- **上傳後讀回驗證**：寫入 KV 後讀回比對 SHA-256 才回傳連結。
- **限制明說**：檔案上限 2MB、相對路徑資源上傳時警告、第一版不保證離線、
  所有 App 共用內容端 localStorage（完全隔離需自訂網域，列為 v2）。

## 快速開始

需要免費 Cloudflare 帳號：`wrangler login` 後執行 `./deploy.sh`，
或依英文 README 手動部署。完成後開上傳頁上傳 HTML，用 Safari 開連結，
分享 → 加入主畫面。先用 `/probe` 探針頁驗證 standalone 行為。

## 測試

```bash
node test/local-test.mjs   # 35 項，不需 Cloudflare 帳號
```

## 安全提醒

知道連結的人能開啟內容並看到原始碼，不要把密碼或私人資料寫進上傳的 HTML。

## 授權

MIT
