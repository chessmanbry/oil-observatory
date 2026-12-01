# v3 研究管線操作手冊

目前儲存庫包含程式、空白資料模板與示範議題，不含同事已取得的研究資料或 API 憑證。先前 `docs-kevin/` 文件已從 PR 移除，本文件以目前 `config/research.yaml` 的 `output_dir: data` 為準。

## 設定與取得資料

1. 安裝 Python 3.10+ 與 `python -m pip install -r requirements.txt`。
2. 在 `config/company.yaml` 確認研究日期、渠道、關鍵詞。現有截點仍為 2024-11-23 至 2026-11-23，重跑不會自動移動日期。
3. Cofacts 使用合法取得的 dump，放入 `config/research.yaml` 的 `cofacts.dump_dir`（預設 `data/raw/cofacts/`）。API 模式需自行取得 `COFACTS_APP_ID`。程式不會替使用者同意資料使用契約或取得授權。
4. YouTube 設定環境變數 `YOUTUBE_API_KEY`；也可於根目錄 `.env` 使用 `YOUTUBE_API_KEY=...` 或 `YT_API_KEY=...`。Cofacts 的 app-id 目前僅讀環境變數。所有憑證及研究產出不得提交到 GitHub。

```bash
python research.py cofacts --mode dump
python research.py youtube-discover
python research.py youtube-rerank
python research.py youtube-comments
```

`youtube-rerank` 只讀已保存的搜尋結果，不連網。觀看數榜是關鍵詞、期間及有限搜尋頁數內的候選榜，不能宣稱平台完整前 100。標示「需人工覆核」的業配候選不會自動刪除；收集正式研究樣本前，須人工確認廣告與品牌官方頻道並維護排除清單。此整合未新增廣告判讀決策介面。

留言關閉、影片／留言不存在及 processingFailure 等明確的個別項目錯誤會記錄後略過；配額不足、金鑰失效及未知錯誤會中止，保留舊的候選檔案，不以部分結果覆蓋。這不代表伺服器端故障可自動恢復或續傳。

## 人工標註與匯入

```bash
python research.py annotate-export --sample 300
python research.py annotate-import data/annotation/sheet.csv
python research.py annotate-import data/annotation/sheet.csv --install
```

`--sample` 須為正整數；數量不足時匯出全部，分層抽樣總數以指定上限為準，小樣本不保證各渠道都有資料。省略 `--out` 時，標註表存入 `output_dir/annotation/sheet.csv`；改過 output_dir 後，匯入指令也須使用實際的路徑。

人工填入 A/B 兩組標註與 final 裁決欄。相關性只接受「是／否」或 yes/no、true/false、1/0；空白表示尚未裁決。表態為「散播／疑問／澄清」或 spread/question/clarify；議題 ID 須存在於 topics.json。不要修改 record_id、channel、day。匯入時必須保留目前的候選資料檔案，否則來源無法核對；同樣本與同議題的重複列必須先合併或裁決。不同議題可各有一列。

程式用候選資料核對來源、期間與渠道，拒絕未收集的編號及明確標示為 mock 的候選。此為本機資料一致性檢查，不能證明本機檔案未被人為竄改，也不能驗證標註者的實際身分。`--install` 會替換整份 `data/editorial/observations.json`，並非追加；請先保留舊檔與研究版本。

一致性報告同時計入正向與負向相關性。若標註僅有單一類別導致 kappa 分母為零，顯示無法計算，一致率仍獨立提供。正式樣本只依人工定稿列建立，規則建議不直接成為研究結論。

## 答案與報告

```bash
python research.py drafts-check
python research.py drafts-apply olive-heat --editor "實際編輯姓名" --confirm
python build_public.py
python research.py report
python serve.py
```

草稿放在 `output_dir/drafts/topic_drafts.json`，格式由 src/drafts.py 定義。套用草稿會改寫 editorial 題庫並清空審閱。實際老師與公司完成內容及法規核對後，分別使用 README 所列的 `editorial.py review` 指令記錄審閱。請勿用示範姓名或測試簽章當作正式審閱。

報告位於 `output_dir/reports/`，包含期末草稿、Top 20 CSV 與影片附件。來源原文、影片明細及未審閱答案不進入公開 API。網站仍為本機預覽，程式公開不代表網站對外上線或研究已完成。

所有研究指令可在子命令前或後加 `--keywords path/to/keywords.yaml`。替代檔直接包含 `oil_types` 與 `terms` 兩個清單，不要保留 company.yaml 外層的 `keywords` 鍵。

## 驗證

```bash
python -m unittest discover -s tests -q
python build_public.py
node --check web/app.js
node --check web/research/app.js
```

整合測試使用暫存資料及假的網路回應；未使用正式 API 配額，也不會把測試樣本或審閱寫入正式資料。實際資料覆蓋、API 權限、公司端 Windows/macOS 操作仍須以真實環境確認。
