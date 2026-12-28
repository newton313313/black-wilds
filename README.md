# 黑色荒野

一片巨大的荒野，草隨風倒，七座黑色巨構立在霧裡。走到每一座前面喚醒它，天色會從清晨走到夜晚。

用瀏覽器直接玩的 WebGPU 小遊戲：整個遊戲是一個 `index.html`，沒有模型、貼圖或音檔，地形、草、花、石頭、樹、巨構、天空和聲音全部由程式碼長出來。

**▶ 線上直接玩：[newton313313.github.io/black-wilds](https://newton313313.github.io/black-wilds/)**

![清晨的疊石](.github/screenshots/morning.jpg)

需要支援 WebGPU 的瀏覽器（新版 Chrome 或 Edge）。也可以下載 [`index.html`](index.html) 直接打開，不必安裝，也不必連網。

| 醒來的斷環 | 七座都醒了 |
|---|---|
| ![醒來的斷環](.github/screenshots/awake.jpg) | ![七座都醒了的夜晚](.github/screenshots/night.jpg) |

## 玩法

- 每片荒野有 **7 座巨構**，從 10 種（獨碑、疊石、斷環、倒塔、空方、扭塔、群刺、懸石、巨門、風琴）隨機抽出，大小、比例、朝向、缺口也都隨機。
- 每座前面浮著一顆發光的心，上方有細細的光束可以遠遠認路。走近按 `E` 喚醒。
- 醒來的巨構旁會有上升氣流：走進光柱，跳起來再按住空白鍵，就會被帶到頂端，從那裡滑翔去下一座。
- 七座都醒了，會有事情發生。
- 進度自動存在瀏覽器裡。荒野沒有邊界，一直走會繞回原地（8 公里一圈）。

| 按鍵 | |
|---|---|
| `W` `A` `S` `D`、滑鼠 | 走動、轉頭 |
| `Shift` | 奔跑 |
| `空白` | 跳；在空中按住滑翔（往下看會加速） |
| `E` | 喚醒巨構 |
| `M` / `H` / `Esc` | 靜音 / 效能數字 / 選單 |

觸控：左半邊拖曳走動，右半邊轉頭，右下角按鈕跳與滑翔，走近就會自動喚醒。

網址加 `?seed=數字` 可以指定荒野；選單裡的「換一片荒野」會隨機抽新的（並清掉目前進度）。

## 程式

| 檔案 | 內容 |
|---|---|
| `source/src/megaliths.js` | 巨構產生器：每一種形狀是 `KINDS` 裡的一個函式；`NMEG` 是座數（上限 8） |
| `source/src/plants.js` | 植物、石頭、枯樹的網格；`STREW` 是每種的密度、大小與範圍 |
| `source/src/shaders.js` | 全部的 WGSL：地形、草、霧中光影、天空、後製 |
| `source/src/main.js` | 繪圖流程、走動與碰撞、遊戲；`DAY` 是一天的光線 |
| `source/src/audio.js` | 聲音 |
| `source/template.html` | 頁面與文字介面 |

重建：先在 `source` 裡執行一次 `npm install`，再執行 `node build.mjs`（可讀版：`node build.mjs --dev`）。

除錯：主控台裡的 `wilds`，例如 `wilds.day = 0.8` 固定在黃昏，`wilds.day = undefined` 還原。

## 致謝

這個遊戲的做法來自 **Maksymilian Dendura** 的 [**Abyssal Garden**](https://github.com/Noniv/abyssal-garden)（[GitHub](https://github.com/Noniv) · [Ko-fi](https://ko-fi.com/noniv)），以 MIT 授權釋出：不用函式庫的 WebGPU、一切由程式碼長出來、整個世界收在一個 HTML 檔裡。建置腳本和幾個數學、亂數小工具改自它的程式碼；荒野、草、巨構、天空、聲音和玩法是另外寫的。原作是一座很美的海底花園，請去游一趟。

程式由 newton313313 與 Claude 一起完成。

## 授權

[MIT](LICENSE)。授權檔裡保留了 Abyssal Garden 的版權聲明。
