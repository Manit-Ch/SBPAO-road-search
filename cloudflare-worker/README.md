# วิธีติดตั้ง Cloudflare Worker คลายลิงก์ย่อ QR Code (ฟรี 100%)

ใช้เวลาแค่ **~2 นาที** ทำผ่านหน้าเว็บได้เลย ไม่ต้องติดตั้งโปรแกรมเพิ่ม

## ขั้นตอน
1. สมัคร/เข้าสู่ระบบที่ https://dash.cloudflare.com/ (เลือกแพลน **Free**)
2. เมนูซ้ายเลือก **Workers & Pages** → กด **Create** → **Create Worker**
3. ตั้งชื่อ เช่น `sbpao-qr-resolver` → กด **Deploy**
4. กดปุ่ม **Edit code** → ลบโค้ดตัวอย่างออกทั้งหมด → คัดลอกโค้ดทั้งหมดจากไฟล์ [worker.js](file:///g:/My%20Drive/Developer/SBPAO_Road_Search/cloudflare-worker/worker.js) ไปวางทับ → กด **Deploy**
5. คัดลอก URL ที่ได้ (เช่น `https://sbpao-qr-resolver.xxxx.workers.dev`) ส่งกลับมาให้ผม (หรือนำไปใส่ในตัวแปร `SHORT_URL_RESOLVER_ENDPOINT` ใน `app.js`)

## ทดสอบการทำงาน
เปิดในเบราว์เซอร์:
```
https://<ชื่อ-worker>.workers.dev/?url=https%3A%2F%2Fq.me-qr.com%2Fd6q7gjlh
```
จะได้ JSON กลับมาพร้อมพิกัดจริง `lat: 14.620878, lon: 100.757498` ทันทีครับ
