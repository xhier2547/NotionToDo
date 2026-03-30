# NotionToDo 📝

**NotionToDo** คือแอพพลิเคชันจัดการรายการสิ่งที่ต้องทำ (To-Do List) ที่ได้รับแรงบันดาลใจจากดีไซน์อันเรียบง่ายและทรงพลังของ Notion โดยถูกพัฒนาขึ้นเพื่อช่วยให้คุณจัดการงานในแต่ละวันได้อย่างมีประสิทธิภาพ พร้อมด้วยระบบ Sync ข้อมูลผ่าน Cloud

## 🚀 ฟีเจอร์หลัก
- **Interface แบบ Notion**: เรียบง่าย สวยงาม และใช้งานง่าย
- **Cloud Sync**: บันทึกข้อมูลแบบ Real-time ด้วย Supabase
- **Modern UI**: รองรับ Dark Mode และการแสดงผลที่เป็นมิตรต่อผู้ใช้
- **Progress Tracking**: ติดตามสถานะงานที่เสร็จสิ้นได้อย่างชัดเจน
- **PWA Support**: สามารถติดตั้งเป็นแอพพลิเคชันบนมือถือหรือคอมพิวเตอร์ได้

## 🛠️ Tech Stack
โปรเจกต์นี้ขับเคลื่อนด้วยเทคโนโลยีที่ทันสมัย:

- **Frontend**: [React 19](https://react.dev/)
- **Build Tool**: [Vite](https://vitejs.dev/)
- **Database & Auth**: [Supabase](https://supabase.com/)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Styling**: Vanilla CSS
- **Deployment**: [Vercel](https://vercel.com/)

## 👨‍💻 ผู้พัฒนา
- **QIER** (xhier2547)

## 📦 การติดตั้งและรันโปรเจกต์ (Local Development)

1. **Clone Repository**
   ```bash
   git clone https://github.com/xhier2547/NotionToDo.git
   cd NotionToDo
   ```

2. **ติดตั้ง Dependencies**
   ```bash
   npm install
   ```

3. **ตั้งค่า Environment Variables**
   สร้างไฟล์ `.env` และเพิ่ม Supabase URL คับ Key:
   ```env
   VITE_SUPABASE_URL=your_supabase_url
   VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
   ```

4. **รันบนเครื่อง**
   ```bash
   npm run dev
   ```

## 🔗 ลิงก์โปรเจกต์
- **Github**: [https://github.com/xhier2547/NotionToDo.git](https://github.com/xhier2547/NotionToDo.git)

---
จัดทำโดย **QIER** ด้วยเทคโนโลยี React และ Supabase
