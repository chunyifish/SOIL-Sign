# SOIL Sign｜一掃報到，專注教學

這支影片使用 Python 和 OpenGL 建模、運鏡、著色與後製。成片為 1920 × 1080、每秒 24 格、共 630 格。所有報到場景使用虛構資料，沒有連線到正式資料庫。片中可掃描的 QR Code 連到產品首頁。學生報到成功及出席表為配合情境重建的介面。

## 重製

在 Windows 安裝 Python 3.12、支援 OpenGL 3.3 的顯示卡驅動及可從命令列呼叫的 FFmpeg。中文字型使用 Windows 微軟正黑體。從儲存庫的 media 目錄執行下列 PowerShell 指令。重製前請另存原有成品。

```powershell
python -m pip install -r film/requirements.txt
New-Item -ItemType Directory -Force film/frames,film/tex
python film/studio.py test
python film/studio.py
python film/score.py
python film/export.py
ffmpeg -y -i film/silent.mp4 -i film/score.wav -c:v copy -c:a aac -b:a 256k -movflags +faststart outputs/SOIL-Sign-Film.mp4
```

## 台灣華語旁白與字幕

旁白由 Microsoft 線上語音服務合成。執行 record.py 會傳送七句旁白文案。不同時間合成的語速可能不同，請核對字幕時間。

```powershell
python -m pip install edge-tts==7.3.1
python film/voice/record.py
python film/voice/mix.py
Set-Location film/voice
ffmpeg -i ../silent.mp4 -i mix.wav -vf ass=voice.ass -c:v libx264 -crf 15 -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart ../../outputs/SOIL-Sign-TW.mp4
Set-Location ../..
```

## 修改

- model.py 定義公尺制模型，Y 軸朝上。教室、筆電、手機和各面螢幕可分開調整。
- studio.py 的 shoot 函式控制七段連續運鏡，graphic 函式產生螢幕材質。每個鏡頭 3.75 秒。test 模式產生九張試拍圖。
- light.glsl、lens.glsl 負責窗光、材質、陰影與景深。
- score.py 合成原創立體聲配樂與音效，128 BPM。
- export.py 輸出可匯入 Blender 的靜態 GLB，保留模型、紋理和相機。動態介面、運鏡和著色以 Python 版本為準。
- assets 與 outputs/brand-check 內為 B 版標誌和示範介面材質。
