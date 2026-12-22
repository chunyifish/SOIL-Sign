import edge_tts, asyncio, pathlib,sys
root=pathlib.Path(__file__).resolve().parent
lines=[
'上課了，還要一個一個點名嗎？',
'用 Soil Sign，選好課程，按一下。',
'同學用手機掃碼，不用登入。',
'輸入學號跟姓名，就報到囉！',
'到課人數，馬上更新。',
'整學期的出席紀錄，還能直接匯出。',
'Soil Sign，把時間留給教學。']
async def say(i):
 async with sem:
  for attempt in range(3):
   try:
    await edge_tts.Communicate(lines[i],voice='zh-TW-HsiaoChenNeural',rate=['+2%','+4%','+0%','+0%','-3%','+6%','-3%'][i],boundary='WordBoundary').save(str(root/f'{i}.mp3'),str(root/f'{i}.jsonl'))
    return
   except Exception:
    if attempt==2:raise
    await asyncio.sleep(2)
async def main():
 global sem
 sem=asyncio.Semaphore(3)
 await asyncio.gather(*(say(i) for i in (map(int,sys.argv[1:]) if sys.argv[1:] else range(7))))
asyncio.run(main())
