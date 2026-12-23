# 不合不散

全桌偷偷作答，答案一致才上一道菜。菜沒出完，誰都不准離席。
2–12 人的瀏覽器連線派對遊戲，手機電腦都能玩，免安裝、免註冊、免架伺服器。

完整規則與設計見 [docs/SPEC.md](docs/SPEC.md)。

## 放上 GitHub Pages

1. 把這個資料夾的內容推到一個 GitHub repo 的 `main` 分支。
2. repo → Settings → Pages → Source 選 **Deploy from a branch**，分支 `main`、資料夾 `/ (root)`。
3. 約一分鐘後，`https://<帳號>.github.io/<repo>/` 就能玩。

沒有建置步驟，路徑都是相對的，repo 叫什麼名字都可以。

## 本機執行

```
npm start     # http://localhost:5173
npm test      # 規則與題庫測試
```

`http://localhost:5173/?net=local` 是離線測試模式：同一個瀏覽器開多個分頁就能互連，不經過網路。

## 改題目

- 玩的時候：等候區 →「編輯自訂題」，一行一題；`題目 | A | B` 是選擇題，`{玩家}` 會換成在座的人。可匯出成文字檔分享。
- 改內建題庫：編輯 `js/questions.js`，格式相同。

## 連線方式與限制

GitHub Pages 只能放靜態檔，所以訊息借道公開的 MQTT broker（清單在 `js/net.js` 的 `BROKERS`）。

- 同時連多台，任一台活著就能玩。這些是免費公共服務，沒有可用性保證；要更穩，可換成自己的 broker。
- 訊息以桌號衍生的金鑰加密，broker 看不到內容；但知道桌號的人就能進來，請別在題目或答案裡放真正的秘密。
- 桌長的瀏覽器負責主持，遊戲中請保持開啟。重新整理可以接回來；關掉就收桌了。手機當桌長時，鎖螢幕會讓整桌暫停。
- 桌長的裝置會先收到所有答案（畫面上不顯示）。這是熟人派對遊戲，沒有防作弊。

## 結構

| 檔案 | 用途 |
|---|---|
| `js/game.js` | 規則與狀態（桌長端執行，純邏輯） |
| `js/judge.js` | 答案是否一致的比對 |
| `js/questions.js` | 題庫與自訂題解析 |
| `js/net.js` / `js/session.js` | 加密連線 / 桌長與玩家同步 |
| `js/screens.js` / `js/main.js` | 畫面 / 進入點 |
| `assets/`、`css/` | 原創 SVG 美術與樣式 |
| `vendor/mqtt.min.js` | [MQTT.js](https://github.com/mqttjs/MQTT.js)（MIT，授權文在 `vendor/LICENSE.md`） |
