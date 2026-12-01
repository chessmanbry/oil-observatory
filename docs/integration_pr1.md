# PR #1 整合驗證紀錄

日期：2026-12-01（台北時間）。儲存庫 chessmanbry/oil-observatory。

## 測試版本

- main：356c27e05558822ca86b407b050abf62597f464c（原 v2 匯入）。
- PR #1「Youtube data」：passin0/oil-observatory 的 youtube-data，6ebddceef19e2ce53871077b42db67bd4e983776。
- PR 在檢查時仍開啟、未合併。以獨立 integration/pr-1-validation 分支進行無衝突試合併，再補相容性修正；本紀錄不表示 main 已更新。
- 新增 Cofacts dump/API、YouTube 搜尋與候選排名、留言、人工標註、一致性、答案草稿與報告模組，共 20 個檔案有變動。

## 結果與修正

原 PR 的 51 項測試全部通過；另加的整合回歸測試發現下列缺口並修正。

| 項目 | 問題 | 修正 |
|---|---|---|
| 樣本來源 | CSV 可把候選集以外的編號標成 validated | 匯入核對候選來源，拒絕 mock、來源欄位竄改、重複／衝突列與未知標籤；以候選資料填入來源日期與渠道 |
| 一致性 | kappa 的 truthiness 篩選漏掉 False；單類資料被回報 1 | 包含負向相關性；分母為零時回報未定義，一致率另列 |
| 抽樣 | 各渠道至少抽 1 列會超過 --sample | 最大餘數法配置精確總數；拒絕非正整數 |
| YouTube 錯誤 | 所有 400/403/404 都當成可略過影片，可能把配額錯誤當成部分成功 | 解析結構化 reason，僅略過明確的個別影片／留言錯誤；配額、驗證及未知錯誤中止並保留舊輸出，不顯示金鑰 |
| Cofacts 長文 | 預檢 CSV 表時還沒提高欄位上限，長轉傳會失敗；電子郵件遮蔽長字串會大量回溯 | 預檢前調高上限；郵件比對只從 token 起點嘗試 |
| 操作文件 | AGENTS/README 指向 PR 已移除的 docs-kevin；資料路徑說明仍是 data-kevin | 新增 docs/research_operator.md；對齊 data/ 預設與舊目錄忽略規則 |
| CLI | --keywords 僅能放在子命令前，預設標註輸出不跟隨 output_dir | 子命令前後均可傳入；預設表格跟隨 output_dir |

## 驗證範圍

- 62 項 unittest：既有 51 項加 11 項整合回歸，全部通過。
- build_public.py 成功，仍為 20 候選議題、0 真實樣本、0 已審閱、0 正式排名。
- 公開及研究版 app.js 皆通過 Node 語法檢查。
- research.py --help 與無資料 report 可執行，報告清楚保留空樣本狀態。
- 離線整合：Cofacts 假資料 dump → 標註 → 安裝正式格式 → 報告 → HTTP 公開 API，核對統計一致、研究資料路徑拒絕公開、未審閱答案隱藏；只在暫存題庫建立測試審閱，確認答覆開啟及內容變更後立即失效。
- YouTube 假 API：留言關閉略過、processingFailure 略過；配額／權限／未知錯誤拒絕部分覆寫；維持舊版留言與回覆分頁測試。
- CLI 回歸：--keywords 在子命令前後均可使用，改過 output_dir 後標註表仍匯出到設定目錄。
- PR #1 的提交在檢查時沒有任何 GitHub status check 或 PR workflow run；上述結果是本機實際執行結果，並非 GitHub CI 綠燈。

## 限制與接續

同事已收集的資料不在 PR 最終檔案清單，本次未取得真實候選資料、Cofacts dump、API 憑證或雙人標註表，故不宣稱真實資料數量、API 即時連線或分類準確率已驗證。候選廣告與品牌頻道仍需人工覆核；搜尋取樣不是平台完整母體。Windows/macOS 實機與瀏覽器視覺操作不在本次新增驗證範圍。網站部署與正式內容仍須依既有審閱流程。
