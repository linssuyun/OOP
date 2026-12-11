# Karati Brunch — JS frontend / TypeScript backend

## 啟動（Mac / Windows）
1. 確認 `node -v` 為 v22.16.0 或相容的 Node 22 新版本。本專案使用 Node 內建 SQLite 與 TypeScript transform（在 Node 22 為實驗功能），不需要 XAMPP、MySQL、PHP。
2. 將原專案的 `images` 資料夾完整複製到 `public/images/`。圖片未隨上傳檔提供。
3. 終端機切換至本資料夾，執行 `npm start`，瀏覽器開啟 http://127.0.0.1:8000 。不要直接雙擊 HTML。
4. `Ctrl+C` 停止伺服器。執行不需 npm install；如需要 TypeScript 靜態型別檢查，執行 `npm install` 再執行 `npm run typecheck`。
5. `npm test` 執行後端測試。

## 分工
- public/index.html：保留彈窗、購物車及結帳結構；餐點由 API 動態生成。
- public/css/style.css：保留原配色與固定購物車尺寸。
- public/js/main.js：DOM、事件、fetch、渲染、結帳畫面階段，無權威價格計算。
- server/models.ts：UML 的 Menu、MenuItem、Categories、CustomizationOption（abstract）、Paid/FreeCustomizationOption、CustomizationSelection、Order、OrderItem、OrderStatus、Checkout、DiscountPolicy、StudentDiscount、FacultyDiscount；新增 NoDiscount。
- server/database.ts：唯讀 SQLite，載入分類與供應中的餐點。
- server/server.ts：HTTP API、cookie 工作階段、靜態檔案服務及例外處理。
- data/karati_brunch.db：原始資料庫副本（未改 schema 或資料）。

## API
| Method | Path | Body |
|---|---|---|
| GET | /api/menu | — |
| POST | /api/quote | {itemId,quantity,optionIds} |
| GET | /api/cart | — |
| POST | /api/cart/items | {itemId,quantity,optionIds} |
| DELETE | /api/cart/items/:lineId | — |
| POST | /api/cart/discount | {rate:0/5/10} |
| POST | /api/cart/submit | — |
| POST | /api/cart/reset | — |

## UML 實作調整
- findItem 使用 number，對應 SQLite INTEGER 主鍵。Categories 修正拼字。
- displayItems/displayCategories 放在 JS，因後端不直接操作 DOM。
- addItem 接受 menu、itemId、quantity、optionIds，後端核對有效選項並自行建立 OrderItem。
- removeItem 使用獨立 lineId，避免刪掉同餐點不同客製化的明細。
- selectDiscount 接收已驗證的折扣代碼，建立對應 DiscountPolicy 實例；未折扣使用 NoDiscount。
- unitPrice 由餐點與所選加料計算，不允許前端傳入價格。折扣沿用四捨五入至整數元的規則。
- 客製化定義暫在 models.ts，飲料預設全糖。

## 限制
原 DB 只有 categories/menu_items，未新增訂單資料表；訂單存在 Node 伺服器記憶體，各瀏覽器 cookie 隔離，重啟即遺失。提交只是狀態變更，不代表付款或永久存檔。教學本機使用，非正式上線的安全/持久化設計。圖片未提供，未做完整瀏覽器視覺測試。

## 套餐優惠與首頁輪播
- 每滿一份主餐、副餐及飲料自動減 NT$20，按各類別份數最小值計算；可累計多套，客製化不影響配對。
- 先扣套餐優惠，再計算學生九折或教職員九五折（整數元四捨五入）。身份優惠二選一，可與套餐並用。
- `ComboDiscount` 實作 `DiscountPolicy`，Checkout 回傳 comboCount、comboDiscount、comboTotal、identityDiscount；discount 為全部優惠合計。JS 僅顯示後端結果。
- 首頁輪播每 7 秒切換，可手動切換或暫停；請將 `combo.png` 放在 `public/images/`，並保留 `hero-banner.jpg`。

## Staff dashboard
Run `npm start`, open http://127.0.0.1:8000/admin.html directly. Submitted orders receive persistent sequential pickup numbers and appear within three seconds. Numbers do not reset daily. Staff can update fulfillment status. This local classroom demo has no staff authentication; do not expose it publicly without adding access controls.

## Staff login (local demo)
Open /admin.html. Default username: admin; password: Karati-Staff-2026!
Override before starting in Windows CMD: `set "STAFF_USER=yourname"` and `set "STAFF_PASSWORD=your-unique-password"`, then `npm start`.
Sessions expire after eight hours or server restart. Local HTTP demo only; use HTTPS and secure cookies, unique credentials and production authentication before deployment.
