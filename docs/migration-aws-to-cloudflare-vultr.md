# แผนย้ายจาก AWS ไป Cloudflare + Vultr

เขียนเมื่อ 2026-12-04 สถานะ: กำลังทำช่วงที่ 0 (อัปเดต 2026-12-05)

repo นี้เป็น public จึงไม่จดอีเมลของบัญชี รหัสผ่าน หรือรายละเอียดด้านความปลอดภัยไว้ในไฟล์นี้

เป้าหมายคือปิดบัญชี AWS ทั้งหมด และเหลือที่ต้องดูแลแค่ Cloudflare กับ Vultr

## ของเดิมบน AWS

| ส่วน | ของที่ใช้ | อ้างอิง |
|---|---|---|
| Backend | Docker container บน EC2 port 8080 มี nginx + Let's Encrypt อยู่ข้างหน้า | `.github/workflows/cd.yml` |
| โดเมนของ API | `goodmarketrayong.com` ผ่าน Cloudflare proxy ไม่อยู่ในโค้ด อยู่ใน env ของ Vercel เท่านั้น | `NEXT_PUBLIC_API_BASE_URL`, `VITE_API_URL` |
| Deploy | CI build image ขึ้น Docker Hub แล้ว GitHub Actions self-hosted runner บน EC2 ดึงมารัน | `.github/workflows/ci.yml`, `cd.yml` |
| Database | PostgreSQL บน RDS ต่อแบบ SSL (`SSL=true`) | `src/config/ssl.ts`, `src/certs/rds-ca-bundle.pem` |
| รูปภาพ | S3 region `ap-southeast-7` bucket `car-market-storage-bucket` (มี bucket เดียวในบัญชี) | `src/common/aws-s3.service.ts` |
| เว็บลูกค้าและเว็บ admin | Vercel Hobby plan ซึ่งอนุญาตเฉพาะงานที่ไม่ใช่เชิงพาณิชย์ | รายการ CORS ใน `src/main.ts` |

Config ของ nginx, certbot และ Security Group ไม่อยู่ใน repo มันอยู่บนเครื่อง EC2 และใน AWS console เท่านั้น

## ของใหม่

| ส่วน | ของที่ใช้ |
|---|---|
| เครื่องแอป | Vultr Cloud Compute High Performance, 1 vCPU / 1 GB / 25 GB NVMe, Singapore ไม่เปิด Auto Backups เพราะไม่มีข้อมูลสำคัญบนเครื่อง |
| HTTPS | Cloudflare Tunnel (`cloudflared`) ผูก `api.goodcarmarket.com` เข้า port 8080 ไม่มี nginx ไม่มีไฟล์ cert ไม่เปิด port 80/443 |
| Database | Vultr Managed Database for PostgreSQL, Regular Performance 1 vCPU / 1 GB / 25 GB, Singapore ต่อแบบ SSL อนุญาตเฉพาะ IP ของเครื่องแอป ต่อจากบ้านผ่าน SSH tunnel |
| รูปภาพ | Cloudflare R2 ผูกโดเมน `img.goodcarmarket.com` |
| เว็บลูกค้า (Next.js 15) | Cloudflare Workers ผ่าน OpenNext (`@opennextjs/cloudflare`) |
| เว็บ admin (React Router SPA) | Cloudflare Workers static assets ที่ `admin.goodcarmarket.com` |
| DNS | Cloudflare ระหว่างที่เว็บยังอยู่ Vercel ให้ตั้ง record ที่ชี้ไป Vercel เป็น DNS only |
| Deploy | self-hosted runner ตัวใหม่บนเครื่อง Vultr workflow เดิมแต่เปลี่ยนจาก `docker run` เป็น `docker compose` |

## เช็กก่อนเริ่ม

- [x] หน้า AWS Billing: ไม่มี Reserved Instance หรือ Savings Plan ค้าง (เช็กเมื่อ 2026-12-05)
- [x] ขนาด DB: RDS จัดสรร 20 GiB เหลือว่าง 18.39 GB จึงใช้ไม่เกินราว 3 GB รวมพื้นที่ระบบ ลงดิสก์ 25 GB ได้ Postgres 17.9 (เช็กเมื่อ 2026-12-05)
- [x] ขนาด S3: `car-market-storage-bucket` 9.03 GB, 38,360 ไฟล์ โตราว 0.25 GB ใน 2 สัปดาห์ (เช็กเมื่อ 2026-12-05)
- [x] production ใช้ bucket ไหน: `car-market-storage-bucket` ดูจาก URL รูปในหน้าแรกของเว็บจริงและจาก API ของยี่ห้อรถ (เช็กเมื่อ 2026-12-05)
- [ ] แจ้งลูกค้าว่าเซิร์ฟเวอร์จะย้ายจากไทยไป Singapore และนัดช่วง downtime
- [ ] ตอนกดสร้าง Managed Database: แผน $15 มีที่ Singapore ไหม รองรับ Postgres 17 ไหม และ backup กู้ย้อนได้ละเอียดแค่ไหน
- [ ] (ไม่บังคับ) จด config เดิมจาก EC2 เก็บไว้ก่อนปิดเครื่อง: `/etc/nginx/sites-available/*` และ `docker ps` ต้องใช้ SSH key ของเครื่อง ข้ามได้เพราะ container กำหนดไว้ใน `cd.yml` แล้ว และ Tunnel มาแทน nginx

## ช่วงที่ 0: บัญชีเจ้าของ infrastructure

ทุกบริการใหม่ต้องอยู่ในบัญชีของลูกค้า ไม่ใช่บัญชีส่วนตัวของผู้ดูแล Tunnel, R2 และ Workers ผูกกับบัญชี Cloudflare และย้ายข้ามบัญชีไม่ได้ จึงต้องทำช่วงนี้ให้เสร็จก่อนสร้างอะไรใหม่

สถานะตอนเริ่ม: โดเมนจดที่ Squarespace, nameserver ชี้ Cloudflare อยู่แล้ว แต่ zone อยู่ในบัญชี Cloudflare ส่วนตัวของผู้ดูแล และ record ของเว็บชี้ไป Vercel แบบ DNS only

- [x] สร้างอีเมลกลางของกิจการ (Outlook) สำหรับเป็นเจ้าของบัญชีทั้งหมด
- [x] สมัครบัญชี Cloudflare ใหม่ด้วยอีเมลกลาง
- [x] เชิญผู้ดูแลเป็นสมาชิกของบัญชี Cloudflare ใหม่ และรับคำเชิญแล้ว
- [x] Export DNS record จากบัญชี Cloudflare เดิม (DNS Records → Import and Export) ได้ 6 record: A ของ apex, CNAME ของ `www`, TXT 4 รายการ (Google 2, `_vercel` 2)
- [x] ตรวจว่า DNSSEC ปิดอยู่ ทั้งใน Cloudflare บัญชีเดิมและที่ Squarespace (ปิดทั้งสองฝั่ง และไม่มี DS record ที่ registry เช็กเมื่อ 2026-12-05)
- [x] เพิ่มโดเมนในบัญชี Cloudflare ใหม่ แล้ว import record ตรวจว่า record ของ Vercel ยังเป็น DNS only (nameserver คู่ใหม่ `martha` และ `rohin.ns.cloudflare.com` ตอบครบ 6 record แล้ว)
- [x] เปลี่ยน nameserver ที่ Squarespace เป็นคู่ที่บัญชีใหม่ให้มา (เปลี่ยนเมื่อ 2026-12-05 resolver สาธารณะบางตัวยังจำคู่เดิมได้ถึงราว 48 ชม.)
- [ ] รอบัญชีใหม่ขึ้นสถานะ Active และรอให้ครบ 48 ชม. หลังเปลี่ยน nameserver (ไม่ก่อน 2026-12-07) แล้วลบโดเมนออกจากบัญชีเดิม
- [x] บัตรที่ผูกกับ Cloudflare (R2, Workers Paid) และ Vultr: ใช้บัตรของผู้ดูแล (ตัดสินใจ 2026-12-05)
- [ ] สมัคร Vultr ด้วยอีเมลกลางเดียวกัน
- [x] ตัดสินใจเรื่อง `goodmarketrayong.com` (โดเมนของ API เดิม): ไม่ย้ายเข้าบัญชีใหม่ ปล่อยไว้ในบัญชี Cloudflare เดิมชี้ EC2 จนจบช่วงที่ 2 แล้วเลิกใช้ API ตัวใหม่ใช้ `api.goodcarmarket.com` แทน (ตัดสินใจ 2026-12-05)

เรื่องอีเมลของโดเมน: เดิมโดเมนไม่มี MX record กล่องจดหมาย `@goodcarmarket.com` จึงรับอีเมลไม่ได้ เมื่อ 2026-12-05 เปิด Cloudflare Email Routing (ฟรี) ในบัญชีใหม่ให้ส่งต่ออีเมลของโดเมนไปอีเมลกลาง มี MX 3 ตัว (`route1`–`route3.mx.cloudflare.net`) และ SPF แล้ว รับได้อย่างเดียว ส่งออกในชื่อโดเมนไม่ได้

- [x] ทดสอบส่งอีเมลเข้าที่อยู่ของโดเมนแล้วดูว่าถึงอีเมลกลาง (ถึงเมื่อ 2026-12-05 แต่เข้าโฟลเดอร์ Junk ซึ่งลบเองใน 10 วัน เวลารออีเมลยืนยันให้ดู Junk ด้วย)
- [ ] เช็กว่าบัญชี AWS root, Vercel, Docker Hub, GitHub และ Squarespace ผูกกับอีเมลอะไร ตัวที่ผูกกับ `@goodcarmarket.com` ให้ย้ายไปอีเมลกลาง
- [ ] ถามลูกค้าว่ายังใช้ Google Workspace ไหม ถ้าไม่ใช้ให้ยกเลิก

## ช่วงที่ 1: เตรียม (เว็บจริงยังอยู่บน AWS)

1. ทำช่วงที่ 0 ให้ครบ โดเมน `goodcarmarket.com` ต้องอยู่ในบัญชี Cloudflare ใหม่แล้ว ส่วน API ยังใช้ `goodmarketrayong.com` ในบัญชีเดิมชี้ EC2 ตามเดิม
2. เปิดเครื่องแอปบน Vultr ลง Docker ตั้ง firewall ให้เปิดแค่ SSH
3. สร้าง Managed Database แล้วใส่ IP ของเครื่องแอปใน Trusted Sources เพียงรายการเดียว
4. ดาวน์โหลด CA certificate ของ Managed Database แล้วต่อท้ายลงใน `src/certs/rds-ca-bundle.pem` ไฟล์เดียวมีได้หลาย cert image เดียวกันจึงต่อได้ทั้ง RDS และ Vultr และ deploy ก่อนวันสลับได้โดยของเดิมไม่พัง
5. เตรียม `DATABASE_URL` ของ Vultr โดยตัด `?sslmode=...` ออก เพราะ `src/config/ssl.ts` จะ error ถ้า URL มี parameter นี้
6. เพิ่ม `docker-compose.prod.yml` ใน repo มี 2 service: `app` และ `cloudflared` (เพิ่มแล้ว ตรวจด้วย `docker compose config` เท่านั้น ยังไม่ได้รันจริง) `app` ไม่เปิด port ออกนอกเครื่อง เข้าได้ทาง Tunnel เท่านั้น ค่า env มาจาก shell ที่สั่งรัน และต้องมี `TUNNEL_TOKEN` เพิ่ม
7. สร้าง Tunnel ในหน้า Cloudflare Zero Trust ผูกกับ hostname ทดสอบ เช่น `api-new.goodcarmarket.com` ตั้ง service ของ Tunnel เป็น `http://app:8080` และเก็บ token เป็น secret `TUNNEL_TOKEN` ใน GitHub
8. ซ้อมย้าย DB: `pg_dump` จาก RDS แล้ว restore ลง Managed Database จับเวลาไว้
9. ทดสอบ API ผ่าน hostname ทดสอบ รวมถึง login และ rate limit (`TRUST_PROXY=1`)
10. ซ้อมกู้ข้อมูลจาก backup ของ Managed Database หนึ่งครั้ง ให้รู้ขั้นตอนก่อนต้องใช้จริง

## ช่วงที่ 2: สลับ server + DB

ทำช่วงดึกวันธรรมดา ใช้เวลาตามที่จับได้จากการซ้อม

1. แจ้งลูกค้าให้หยุดใช้หน้า admin
2. หยุด container บน EC2
3. `pg_dump` จาก RDS แล้ว restore ลง Managed Database
4. ตั้ง secret `DATABASE_URL` ใหม่ใน GitHub และคง variable `SSL=true` ไว้
5. ลงทะเบียน self-hosted runner บนเครื่องแอป และถอด runner ของ EC2 ออก
6. แก้ `cd.yml` จาก `docker run` เป็น `docker compose -f docker-compose.prod.yml` (เพิ่ม checkout, ส่ง `TUNNEL_TOKEN`, รัน migration ด้วย `compose run --rm app yarn migration:run:prod` แล้ว `up -d`) จากนั้นรัน CD ให้ deploy ลงเครื่องใหม่ อย่า merge การแก้นี้ก่อนวันสลับ เพราะ CD ยัง deploy ลง EC2 อยู่
7. ผูก hostname `api.goodcarmarket.com` เข้า Tunnel (hostname ใหม่ ไม่ได้ย้ายมาจาก EC2)
8. แก้ env ใน Vercel ให้ชี้ `https://api.goodcarmarket.com`: `NEXT_PUBLIC_API_BASE_URL` ของเว็บลูกค้า และ `VITE_API_URL` ของเว็บ admin แล้ว redeploy ทั้งสองเว็บ CORS ไม่ต้องแก้
9. ทดสอบจากเว็บจริง: ดูรายการรถ, ส่งฟอร์มประเมินราคา, login admin, อัปโหลดรูป (ตอนนี้ยังขึ้น S3)

ถ้าพังให้ถอยกลับโดยเปิด container เดิมบน EC2 แล้วแก้ env ทั้งสองตัวใน Vercel กลับเป็น `goodmarketrayong.com` และ redeploy ทำได้เฉพาะก่อนมีข้อมูลใหม่เข้า DB ตัวใหม่

หลังผ่าน 1–3 วัน:

- [ ] ตรวจว่าไม่มีอะไรนอกเว็บทั้งสองเรียก API ผ่าน `goodmarketrayong.com` (webhook, สคริปต์ หรือบริการภายนอก)
- [ ] ลบ zone `goodmarketrayong.com` ออกจากบัญชี Cloudflare เดิม และปิด auto-renew ของโดเมนที่ผู้รับจดทะเบียน

- [ ] เก็บไฟล์ dump ครั้งสุดท้ายของ RDS ไว้ แล้วลบ RDS instance และ snapshot
- [ ] Terminate EC2 ลบ EBS volume และคืน Elastic IP
- [ ] ลบ Security Group และ key pair ที่ไม่ใช้
- [ ] ตัด cert ของ RDS ออกจากไฟล์ CA แล้วเปลี่ยนชื่อไฟล์และ `RDS_CA_PATH` ใน `src/config/ssl.ts` ให้ไม่อ้าง RDS

## ช่วงที่ 3: ย้ายรูปไป R2

1. สร้าง R2 bucket และผูก custom domain `img.goodcarmarket.com` (ทำแล้วเมื่อ 2026-12-05: bucket `good-car-market-images`, location Automatic, Standard, โดเมนตอบผ่าน HTTPS แล้ว bucket ยังว่าง)
2. copy ไฟล์ด้วย `rclone` จาก S3 ไป R2 โดยคง key เดิมทุกตัว (รอบแรกทำแล้วเมื่อ 2026-12-05 ด้วย `rclone copy --s3-no-check-bucket --checksum`: 38,548 ไฟล์ 9,078,076,446 bytes เท่ากันทั้งสองฝั่ง ใช้เวลา 32 นาที รูปในหน้าแรกของเว็บ 37 รูปเปิดผ่าน `img.goodcarmarket.com` ได้ตรงกับ S3) ร้านอัปโหลดรูปทุกวันทำการ จึงต้อง copy ซ้ำตามข้อ 6
3. แก้โค้ด backend:
   - `src/common/aws-s3.service.ts`: เพิ่ม `endpoint` ของ R2, ใช้ region `auto` และสร้าง URL จาก env ใหม่ (เช่น `STORAGE_PUBLIC_URL`) แทน `amazonaws.com`
   - `src/common/constants/file.constants.ts`: แก้ `DEFAULT_CAR_IMAGE`
   - `.env.example` และ `cd.yml`: เพิ่ม env ใหม่
   - `extractS3KeyFromUrl` ใช้แค่ path ของ URL จึงไม่ต้องแก้
4. เขียน TypeORM migration แทนที่ prefix ของ URL ในคอลัมน์เหล่านี้:
   - `car_brands.image`
   - `car_types.image`
   - `cars.images` (array)
   - `estimate_requests.images` (array)
   - ค้นทั้ง DB อีกรอบว่ามีคอลัมน์อื่นเก็บ URL ของ S3 ไหม
5. แก้เว็บลูกค้า: `remotePatterns` ใน `next.config.ts` และไฟล์ mock ที่อ้าง URL ของ S3 ทั้งในเว็บลูกค้าและเว็บ admin
6. รัน `rclone sync` อีกรอบก่อน deploy เพื่อเก็บรูปที่อัปโหลดระหว่างนั้น
7. Deploy backend แล้ว deploy เว็บ ทดสอบอัปโหลดและลบรูปจากหน้า admin
8. ย้ายรูปใน README ทั้งสาม repo ที่ชี้ `car-market-storage-bucket`

หลังผ่าน 1 สัปดาห์:

- [ ] ลบ S3 bucket
- [ ] ลบ IAM user และ access key
- [ ] ลบ secret `AWS_*` ใน GitHub
- [ ] ดูบิล AWS เดือนถัดไปว่าเป็นศูนย์ แล้วปิดบัญชี

## ช่วงที่ 4: ย้ายเว็บทั้งสองจาก Vercel ไป Cloudflare

ทำหลังปิด AWS แล้ว งานนี้อยู่ใน repo `car-market-admin-web` และ `car-market-client-web` ก่อนเริ่มให้อ่านเงื่อนไข Hobby plan ของ Vercel ฉบับปัจจุบัน ถ้าเสี่ยงโดนระงับให้เลื่อนช่วงนี้ขึ้นมาทำก่อน

เว็บ admin (ง่าย ทำก่อน):

1. สร้างโปรเจกต์บน Cloudflare ผูกกับ GitHub repo ตั้ง build command `yarn build` และ output `build/client`
2. ตั้งให้ทุก path ที่ไม่เจอไฟล์ตอบด้วย `index.html` เพราะเป็น SPA (`ssr: false`)
3. ตั้ง env ตอน build: `VITE_API_URL`
4. ผูกโดเมน `admin.goodcarmarket.com` แล้วเพิ่มโดเมนนี้ในรายการ CORS ของ `src/main.ts`
5. ทดสอบ login, สร้างรถ, แก้รถ และอัปโหลดรูป

เว็บลูกค้า (ต้องทดสอบมากกว่า):

1. ติดตั้ง `@opennextjs/cloudflare` และ `wrangler` ตามเอกสาร OpenNext ฉบับปัจจุบัน
2. ตั้ง incremental cache ของ OpenNext เพราะเว็บใช้ ISR: `revalidate = 3600` กับ `generateStaticParams` ใน `app/cars/[slug]/page.tsx` และ `fetch` แบบ `revalidate: 60` ในหน้าแรก, `car-selling` และ `loan-calculator`
3. ทดสอบ server actions ใน `services/actions/`, `app/sitemap.ts` และ `app/robots.ts`
4. ตั้ง env: `NEXT_PUBLIC_API_BASE_URL`
5. เปิด Workers Paid ตั้งแต่ต้น เพราะ Next.js บนแผนฟรีเคยพังกับเว็บอื่นแม้โหลดไม่มาก แล้ว deploy ไปที่ hostname ทดสอบก่อน
6. ย้ายโดเมน `goodcarmarket.com` และ `www` จาก Vercel มาที่ Worker
7. ตรวจ redirect `/tag/*` และ `/feed/*` ใน `next.config.ts` และตรวจ Google Search Console หลังย้าย 1 สัปดาห์

หลังย้ายครบ:

- [ ] ลบ `*.vercel.app` ออกจากรายการ CORS ใน `src/main.ts`
- [ ] ลบโปรเจกต์บน Vercel

ขนาดอัปโหลด: Cloudflare แผนฟรีจำกัด request ที่ 100 MB ข้อจำกัดนี้มีผลอยู่แล้วตั้งแต่ก่อนย้าย เพราะ API เดิมวิ่งผ่าน Cloudflare proxy (เช็กเมื่อ 2026-12-05) การเข้า Tunnel จึงไม่เพิ่มข้อจำกัดใหม่ หน้า admin ส่งรูปรถทั้งหมดใน `FormData` เดียว และ backend อนุญาต 30 รูป รูปละ 5 MB รวมได้ถึง 150 MB ทางทฤษฎี แต่หน้า admin บีบอัดรูปก่อนส่ง (`compressImages` ใน `car-create-edit-view.tsx`: ไม่เกิน 1920×1080 คุณภาพ 0.9) รถ 30 รูปจึงน่าจะรวมราว 10–30 MB ตัวเลขนี้เป็นค่าประมาณ ยังไม่ได้วัดจริง ให้ทดสอบหนึ่งครั้งตอนซ้อม: สร้างรถ 30 รูปจากไฟล์ต้นฉบับขนาดใหญ่ ถ้าไม่ผ่านให้ลด `MAX_CAR_IMAGES` หรือแยกอัปโหลดทีละรูป

## ราคา (เช็กเมื่อ 2026-12-04)

| รายการ | ราคา | แหล่งที่เช็ก |
|---|---|---|
| Vultr High Performance 1 vCPU / 1 GB / 25 GB NVMe / 2 TB (เครื่องแอป) | $6.00/เดือน หรือ $0.009/ชม. | vultr.com/pricing |
| Vultr Managed PostgreSQL Regular Performance 1 vCPU / 1 GB / 25 GB | $15.00/เดือน หรือ $0.022/ชม. | vultr.com/pricing |
| R2 Standard storage | ฟรี 10 GB แรก แล้ว $0.015/GB ต่อเดือน | developers.cloudflare.com/r2/pricing |
| R2 Class A (เขียน, list) | ฟรี 1 ล้านครั้ง/เดือน แล้ว $4.50/ล้านครั้ง | เดียวกัน |
| R2 Class B (อ่าน) | ฟรี 10 ล้านครั้ง/เดือน แล้ว $0.36/ล้านครั้ง | เดียวกัน |
| R2 egress และการลบไฟล์ | ฟรี | เดียวกัน |
| Cloudflare DNS และ Tunnel | ฟรี | บล็อก Cloudflare และเว็บอื่น ยังไม่ได้เปิดหน้า pricing ทางการ |
| Cloudflare Workers Paid สำหรับเว็บทั้งสอง | ขั้นต่ำ $5.00/เดือนต่อบัญชี รวม 10 ล้าน request และ CPU 30 ล้าน ms เกินจากนั้น $0.30/ล้าน request และ $0.02/ล้าน ms | developers.cloudflare.com/workers/platform/pricing |

รวมค่าใช้จ่ายประจำ: **$26.00/เดือน** ถ้ารูปไม่เกิน 10 GB และเกินจากนั้น GB ละ $0.015 R2 ปัดขึ้นเป็นหน่วยเต็มเสมอ เช่น 10.1 GB คิดเป็น 11 GB รูปตอนนี้มี 9.03 GB และโตราว 0.5 GB/เดือน จึงจะเกิน 10 GB ภายในไม่กี่เดือน ส่วนเกินคิดเป็นหลักไม่กี่เซนต์ต่อเดือน

ตัวเลือกอื่น:

- Managed PostgreSQL High Performance 1 GB / 32 GB ราคา $18.00/เดือน ใช้ถ้า DB ช้า
- เครื่องเดียว 2 GB รัน Postgres เองพร้อม Auto Backups รวม $14.40/เดือน ถูกกว่า $6.60 แต่ต้องดูแล backup และอัปเดต Postgres เอง จึงไม่เลือก

ฝั่ง AWS ที่ต้องรู้ตอนย้ายออก:

- ขาออกสู่อินเทอร์เน็ตฟรี 100 GB ต่อเดือน รวมทุก service (บล็อก AWS) เกินจากนั้นราว $0.09/GB
- Public IPv4 คิด $0.005/ชม. ต่อ IP แม้ไม่ได้ผูกกับเครื่อง บิลเดือน พ.ย. 2026 ยืนยันอัตรานี้ (2 IP × 720 ชม. = $7.20)

บิล AWS เดือน พ.ย. 2026 รวม **$38.55** (ค่าบริการ $36.04 + VAT $2.51):

| Service | ก่อน VAT | รวม VAT |
|---|---|---|
| RDS | $19.36 | $20.71 |
| EC2 | $9.26 | $9.91 |
| VPC (Public IPv4 2 ตัว) | $7.20 | $7.70 |
| S3 | $0.22 | $0.23 |
| Glue, CloudWatch, KMS, Data Transfer | $0.00 | $0.00 |

ของเดิมคือ EC2 t3.micro (2 vCPU burst / 1 GB) และ RDS db.t4g.micro (2 vCPU burst / 1 GB) ยืนยันจาก console แล้ว

เทียบกับของใหม่ $26.00/เดือนก่อนภาษี ประหยัดได้ราว $11–12.50/เดือน ขึ้นกับ VAT 7% ของ Vultr ทางเลือกที่ไม่ย้ายเว็บคือ Vercel Pro ราว $20/เดือน ซึ่งจะทำให้รวมเป็น $41/เดือน

## ลดค่าใช้จ่ายซ้ำซ้อน

- Vultr คิดเงินรายชั่วโมง เครื่องแอปและ Managed Database เปิดเตรียมหนึ่งสัปดาห์ (168 ชม.) คิดเป็นราว $5.20
- AWS ก็คิดรายชั่วโมง ไม่ต้องรอสิ้นเดือน ลบ RDS และ EC2 ได้ทันทีที่มั่นใจ
- หลังสลับแล้ว RDS ตัวเก่าไม่มีข้อมูลใหม่ จึงใช้ถอยกลับไม่ได้จริง ให้เก็บไฟล์ dump แทนการเปิด RDS ทิ้งไว้
- ถ้ารูปรวมเกิน 100 GB ให้แบ่ง copy ข้ามเดือน หรือยอมจ่ายส่วนเกิน
- เครดิตบัญชีใหม่ของ Vultr: เว็บคูปองอ้างว่ามี $250–$300 แต่เงื่อนไขและอายุเครดิตไม่ตรงกัน ยังยืนยันไม่ได้ ให้ดูหน้า vultr.com/coupons ตอนสมัคร และอย่าวางแผนโดยนับเครดิตนี้

## วิธีต่อ DB จากบ้าน

```bash
ssh -L 5433:<host ของ managed database>:<port> user@<ip เครื่องแอป>
```

แล้วต่อ DB client ไปที่ `localhost:5433` โดยเปิด SSL วิธีนี้วิ่งผ่านเครื่องแอปซึ่งอยู่ใน Trusted Sources อยู่แล้ว จึงไม่ต้องเพิ่ม IP บ้าน DB client อย่าง DBeaver และ TablePlus ตั้ง SSH tunnel แบบนี้ได้ในตัว
