# แผนย้ายจาก AWS ไป Cloudflare + Vultr

เขียนเมื่อ 2026-12-04 สถานะ: ยังไม่เริ่ม

เป้าหมายคือปิดบัญชี AWS ทั้งหมด และเหลือที่ต้องดูแลแค่ Cloudflare กับ Vultr

## ของเดิมบน AWS

| ส่วน | ของที่ใช้ | อ้างอิง |
|---|---|---|
| Backend | Docker container บน EC2 port 8080 มี nginx + Let's Encrypt อยู่ข้างหน้า | `.github/workflows/cd.yml` |
| Deploy | CI build image ขึ้น Docker Hub แล้ว GitHub Actions self-hosted runner บน EC2 ดึงมารัน | `.github/workflows/ci.yml`, `cd.yml` |
| Database | PostgreSQL บน RDS ต่อแบบ SSL (`SSL=true`) | `src/config/ssl.ts`, `src/certs/rds-ca-bundle.pem` |
| รูปภาพ | S3 region `ap-southeast-7` bucket `good-car-market-ap-southeast-7` และ `car-market-storage-bucket` | `src/common/aws-s3.service.ts` |
| เว็บลูกค้าและเว็บ admin | น่าจะอยู่บน Vercel (เดาจากรายการ CORS ใน `src/main.ts`) | ไม่ต้องย้าย |

Config ของ nginx, certbot และ Security Group ไม่อยู่ใน repo มันอยู่บนเครื่อง EC2 และใน AWS console เท่านั้น

## ของใหม่

| ส่วน | ของที่ใช้ |
|---|---|
| เครื่อง | Vultr Cloud Compute High Performance, 1 vCPU / 2 GB / 50 GB NVMe, Singapore, เปิด Auto Backups |
| HTTPS | Cloudflare Tunnel (`cloudflared`) ผูก `api.goodcarmarket.com` เข้า port 8080 ไม่มี nginx ไม่มีไฟล์ cert ไม่เปิด port 80/443 |
| Database | Postgres 17 เป็น container บนเครื่องเดียวกัน ไม่ตั้ง `SSL` ต่อจากบ้านผ่าน SSH tunnel |
| รูปภาพ | Cloudflare R2 ผูกโดเมน `img.goodcarmarket.com` |
| DNS | Cloudflare record ที่ชี้ไป Vercel ตั้งเป็น DNS only |
| Deploy | self-hosted runner ตัวใหม่บนเครื่อง Vultr ใช้ workflow เดิม |

## เช็กก่อนเริ่ม

- [ ] หน้า AWS Billing: มี Reserved Instance หรือ Savings Plan ค้างอยู่ไหม ถ้ามีจะต้องจ่ายจนครบสัญญา
- [ ] ขนาด DB (`SELECT pg_size_pretty(pg_database_size(current_database()));`) และขนาดรวมของ S3 ทั้งสอง bucket
- [ ] production ใช้ bucket ไหน ดูจาก secret `AWS_S3_BUCKET` และจาก URL ในตาราง
- [ ] แจ้งลูกค้าว่าเซิร์ฟเวอร์จะย้ายจากไทยไป Singapore และนัดช่วง downtime
- [ ] จด config เดิมจาก EC2 เก็บไว้ก่อนปิดเครื่อง: `/etc/nginx/sites-available/*` และ `docker ps`

## ช่วงที่ 1: เตรียม (เว็บจริงยังอยู่บน AWS)

1. สมัคร Cloudflare แล้วเพิ่มโดเมน `goodcarmarket.com` คัดลอก DNS record เดิมให้ครบ จากนั้นเปลี่ยน nameserver ที่ผู้จดโดเมน record ของ API ให้ชี้ EC2 ตามเดิมไปก่อน
2. เปิดเครื่อง Vultr ลง Docker ตั้ง firewall ให้เปิดแค่ SSH
3. เพิ่ม `docker-compose.prod.yml` ใน repo มี 3 service: `app`, `db` (postgres:17-alpine พร้อม volume) และ `cloudflared`
4. แก้ `cd.yml` ให้ container แอปอยู่ network เดียวกับ `db`
5. สร้าง Tunnel ในหน้า Cloudflare Zero Trust ผูกกับ hostname ทดสอบ เช่น `api-new.goodcarmarket.com`
6. ซ้อมย้าย DB: `pg_dump` จาก RDS แล้ว restore ลงเครื่องใหม่ จับเวลาไว้
7. ทดสอบ API ผ่าน hostname ทดสอบ รวมถึง login และ rate limit (`TRUST_PROXY=1`)
8. ตั้ง cron `pg_dump` รายวัน ส่งไฟล์ไปเก็บใน R2

## ช่วงที่ 2: สลับ server + DB

ทำช่วงดึกวันธรรมดา ใช้เวลาตามที่จับได้จากการซ้อม

1. แจ้งลูกค้าให้หยุดใช้หน้า admin
2. หยุด container บน EC2
3. `pg_dump` จาก RDS แล้ว restore ลงเครื่อง Vultr
4. ตั้ง secret `DATABASE_URL` ใหม่ใน GitHub และลบ variable `SSL`
5. ลงทะเบียน self-hosted runner บนเครื่อง Vultr และถอด runner ของ EC2 ออก
6. รัน CD ให้ deploy ลงเครื่องใหม่
7. ย้าย hostname `api.goodcarmarket.com` เข้า Tunnel
8. ทดสอบจากเว็บจริง: ดูรายการรถ, ส่งฟอร์มประเมินราคา, login admin, อัปโหลดรูป (ตอนนี้ยังขึ้น S3)

ถ้าพังให้ถอยกลับโดยชี้ DNS ของ API กลับไป EC2 แล้วเปิด container เดิม ทำได้เฉพาะก่อนมีข้อมูลใหม่เข้า DB ตัวใหม่

หลังผ่าน 1–3 วัน:

- [ ] เก็บไฟล์ dump ครั้งสุดท้ายของ RDS ไว้ แล้วลบ RDS instance และ snapshot
- [ ] Terminate EC2 ลบ EBS volume และคืน Elastic IP
- [ ] ลบ Security Group และ key pair ที่ไม่ใช้

## ช่วงที่ 3: ย้ายรูปไป R2

1. สร้าง R2 bucket และผูก custom domain `img.goodcarmarket.com`
2. copy ไฟล์ด้วย `rclone sync` จาก S3 ไป R2 โดยคง key เดิมทุกตัว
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

- [ ] ลบ S3 bucket ทั้งสอง
- [ ] ลบ IAM user และ access key
- [ ] ลบ secret `AWS_*` ใน GitHub
- [ ] ลบ `src/certs/rds-ca-bundle.pem` และบรรทัด `COPY` ใน `Dockerfile.prod` ถ้าไม่ใช้ SSL กับ DB แล้ว
- [ ] ดูบิล AWS เดือนถัดไปว่าเป็นศูนย์ แล้วปิดบัญชี

## ราคา (เช็กเมื่อ 2026-12-04)

| รายการ | ราคา | แหล่งที่เช็ก |
|---|---|---|
| Vultr High Performance 1 vCPU / 2 GB / 50 GB NVMe / 3 TB | $12.00/เดือน หรือ $0.018/ชม. | vultr.com/pricing |
| Vultr Auto Backups | +20% ของราคาเครื่อง = $2.40/เดือน | docs.vultr.com |
| R2 Standard storage | ฟรี 10 GB แรก แล้ว $0.015/GB ต่อเดือน | developers.cloudflare.com/r2/pricing |
| R2 Class A (เขียน, list) | ฟรี 1 ล้านครั้ง/เดือน แล้ว $4.50/ล้านครั้ง | เดียวกัน |
| R2 Class B (อ่าน) | ฟรี 10 ล้านครั้ง/เดือน แล้ว $0.36/ล้านครั้ง | เดียวกัน |
| R2 egress และการลบไฟล์ | ฟรี | เดียวกัน |
| Cloudflare DNS และ Tunnel | ฟรี | บล็อก Cloudflare และเว็บอื่น ยังไม่ได้เปิดหน้า pricing ทางการ |

รวมค่าใช้จ่ายประจำ: **$14.40/เดือน** ถ้ารูปไม่เกิน 10 GB และเกินจากนั้น GB ละ $0.015 R2 ปัดขึ้นเป็นหน่วยเต็มเสมอ เช่น 10.1 GB คิดเป็น 11 GB

ตัวเลือกที่ถูกกว่า: Vultr Regular Performance 1 vCPU / 2 GB / 55 GB ราคา $10.00/เดือน ใช้ CPU รุ่นเก่าและ SSD ธรรมดา ต่างกันเดือนละ $2 จึงไม่คุ้มที่จะลด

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

เทียบกับของใหม่ $14.40/เดือนก่อนภาษี ประหยัดได้ราว $21–24/เดือน ขึ้นกับว่า Vultr เก็บ VAT 7% หรือไม่

## ลดค่าใช้จ่ายซ้ำซ้อน

- Vultr คิดเงินรายชั่วโมง เครื่องพร้อม backup เปิดเตรียมหนึ่งสัปดาห์ (168 ชม.) คิดเป็นราว $3.60
- AWS ก็คิดรายชั่วโมง ไม่ต้องรอสิ้นเดือน ลบ RDS และ EC2 ได้ทันทีที่มั่นใจ
- หลังสลับแล้ว RDS ตัวเก่าไม่มีข้อมูลใหม่ จึงใช้ถอยกลับไม่ได้จริง ให้เก็บไฟล์ dump แทนการเปิด RDS ทิ้งไว้
- ถ้ารูปรวมเกิน 100 GB ให้แบ่ง copy ข้ามเดือน หรือยอมจ่ายส่วนเกิน
- เครดิตบัญชีใหม่ของ Vultr: เว็บคูปองอ้างว่ามี $250–$300 แต่เงื่อนไขและอายุเครดิตไม่ตรงกัน ยังยืนยันไม่ได้ ให้ดูหน้า vultr.com/coupons ตอนสมัคร และอย่าวางแผนโดยนับเครดิตนี้

## วิธีต่อ DB จากบ้าน

```bash
ssh -L 5433:localhost:5432 user@<ip เครื่อง vultr>
```

แล้วต่อ DB client ไปที่ `localhost:5433` ต้อง publish port ของ container `db` ไว้ที่ `127.0.0.1:5432` เท่านั้น ห้ามเปิดออกอินเทอร์เน็ต
