# Freelancer Radar (ফ্রিল্যান্সার রাডার)

Freelancer.com থেকে আপনার নির্বাচিত স্কিল (**Web Scraping, Data Scraping, Data Extraction, Scraping, Python Web Scraping, Python Automation**) এর সাথে ম্যাচ করা লাইভ জব খুঁজে সরাসরি Telegram-এ অ্যালার্ট পাঠানোর টুল।

---

## সবচেয়ে দ্রুত উপায়: ব্রাউজার ছাড়াই শুধু স্ক্রাপার (Recommended)

কোনো ব্রাউজার বা লোকাল ওয়েব পেজ খুলতে হবে না—প্রতি ২ মিনিট পর পর শুধু **নতুন** জব Telegram-এ পাঠাবে।

### ১. একবার সেটআপ
1. **Node.js (v20+)** ইনস্টল করুন: https://nodejs.org
2. `.env.example` কপি করে `.env` নাম দিন এবং ভেতরে বসান:
   ```env
   TELEGRAM_BOT_TOKEN=আপনার_বট_টোকেন
   TELEGRAM_CHAT_ID=আপনার_চ্যাট_আইডি
   POLL_INTERVAL_MINUTES=2
   ```

### ২. প্রতিদিন চালু করা
- **Windows:** **`start-scraper-windows.bat`** ফাইলে ডাবল-ক্লিক করুন।
- **Mac / Linux:**
  ```bash
  chmod +x start-scraper-mac-linux.sh
  ./start-scraper-mac-linux.sh
  ```
- **টার্মিনাল:**
  ```bash
  npm install
  npm run scraper
  ```

---

## ওয়েব ড্যাশবোর্ডসহ চালাতে চাইলে (ঐচ্ছিক)
- **Windows:** `start-windows.bat` ডাবল-ক্লিক করুন → http://localhost:3000
- **Mac / Linux:** `./start-mac-linux.sh` → http://localhost:3000

*(ড্যাশবোর্ড ও স্ক্রাপার একই `data/radar-state.json` শেয়ার করে, তাই আগে পাঠানো কোনো জব কখনো ডুপ্লিকেট হয় না।)*

---

## আপনার Freelancer.com একাউন্ট কি নিরাপদ?
- **হ্যাঁ।** এই স্ক্রাপার আপনার ব্রাউজার কুকি, পাসওয়ার্ড বা লগইন সেশন **ব্যবহার করে না** এবং কোনো পেজ অটো-ব্রাউজও করে না।
- এটি Freelancer.com-এর **অফিসিয়াল পাবলিক রিড-অনলি API** ব্যবহার করে।
- প্রতি ২ মিনিটে হালকা র‍্যান্ডম জিটার (±১০ সেকেন্ড) ও HTTP 429 পেলে স্বয়ংক্রিয় বিরতি (backoff) থাকে, তাই অতিরিক্ত রিকোয়েস্টের ঝুঁকি নেই।

---

## ফোল্ডার কাঠামো
```text
freelancer-radar/
├── scraper.ts                    # ব্রাউজার ছাড়াই ২ মিনিট পর পর চলা মূল স্ক্রাপার
├── start-scraper-windows.bat     # Windows-এ শুধু স্ক্রাপার চালানোর ফাইল
├── start-scraper-mac-linux.sh    # Mac/Linux-এ শুধু স্ক্রাপার চালানোর ফাইল
├── start-windows.bat             # Windows-এ ওয়েব ড্যাশবোর্ডসহ চালানোর ফাইল
├── start-mac-linux.sh            # Mac/Linux-এ ওয়েব ড্যাশবোর্ডসহ চালানোর ফাইল
├── server.ts                     # ওয়েব ড্যাশবোর্ডের Express সার্ভার
├── server/
│   ├── config.ts                 # ডিফল্ট ১০টি স্কিল, ৬টি কিওয়ার্ড ও সেভ/লোড
│   ├── freelancer.ts             # Freelancer.com পাবলিক API ও স্ট্রিক্ট ম্যাচিং
│   └── telegram.ts               # Telegram Bot API ও নিরাপদ HTML ফরম্যাটিং
├── src/                          # ওয়েব ড্যাশবোর্ডের React UI কোড
└── data/
    ├── sent_job_ids.txt          # পাঠানো জব আইডির তালিকা (প্রতি লাইনে ১টি — ডুপ্লিকেট আটকাতে)
    └── radar-state.json          # সেভ করা ফিল্টার ও স্ক্যান লগ
```
