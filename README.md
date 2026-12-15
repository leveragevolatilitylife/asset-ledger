# asset-ledger

個人資產的每日曲線網頁(GitHub Pages)。這個 repo 只放程式;資料在私人 repo `asset-data`,**不要**把任何資料檔放進這裡。

- `calc.js`:快照與指標的唯一公式(淨資產、槓桿、質押維持率、DD/MDD、水下時間、MTD/YTD、年化標準差、Sharpe)。網頁與 asset-data 的 GitHub Actions 共用。
- 網頁讀 `asset-data` 的 `data.json`(部位)與 `daily.json`(每日快照);GitHub token 以解鎖密碼加密後只存在瀏覽器。
