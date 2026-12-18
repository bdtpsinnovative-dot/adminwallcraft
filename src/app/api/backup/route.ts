// src/app/api/backup/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import zlib from 'zlib';

const RETENTION_DAYS = 30;
const BACKUP_BUCKET = process.env.R2_BACKUP_BUCKET_NAME || 'db-backups-private';
const BACKUP_PREFIX = 'wallcraft/';

const s3Client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(url, key, { auth: { persistSession: false } });
}

// Helper Function ดึงข้อมูลให้ครบทุกบรรทัดโดยไม่สนใจเรื่อง created_at
async function fetchAllRows(supabase: ReturnType<typeof getSupabaseAdmin>, tableName: string) {
  let allData: any[] = [];
  let isFetching = true;
  let startRow = 0;
  const step = 1000;

  while (isFetching) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .range(startRow, startRow + step - 1);

    if (error) {
      console.error(`[Error in ${tableName}]:`, error.message);
      throw error;
    }

    if (data && data.length > 0) {
      allData = [...allData, ...data];
      startRow += step;
    }

    if (!data || data.length < step) {
      isFetching = false;
    }
  }

  return allData;
}

async function fetchOptionalRows(supabase: ReturnType<typeof getSupabaseAdmin>, tableName: string) {
  try {
    return await fetchAllRows(supabase, tableName);
  } catch (err: any) {
    console.warn(`[Optional table skipped: ${tableName}]`, err?.message || err);
    return null;
  }
}

async function cleanupOldBackups() {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  let continuationToken: string | undefined;
  const keysToDelete: { Key: string }[] = [];

  do {
    const listRes = await s3Client.send(new ListObjectsV2Command({
      Bucket: BACKUP_BUCKET,
      Prefix: BACKUP_PREFIX,
      ContinuationToken: continuationToken,
    }));

    for (const obj of listRes.Contents || []) {
      if (
        obj.Key &&
        obj.LastModified &&
        obj.LastModified < cutoff &&
        /^wallcraft\/full-system-backup-.*\.json(\.gz)?$/.test(obj.Key)
      ) {
        keysToDelete.push({ Key: obj.Key });
      }
    }

    continuationToken = listRes.IsTruncated ? listRes.NextContinuationToken : undefined;
  } while (continuationToken);

  if (keysToDelete.length === 0) return 0;

  for (let i = 0; i < keysToDelete.length; i += 1000) {
    const batch = keysToDelete.slice(i, i + 1000);
    await s3Client.send(new DeleteObjectsCommand({
      Bucket: BACKUP_BUCKET,
      Delete: { Objects: batch, Quiet: true },
    }));
  }

  return keysToDelete.length;
}

export async function GET(request: Request) {
  try {
    if (process.env.CRON_SECRET) {
      const authHeader = request.headers.get('authorization');
      if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    console.log("🚀 Starting Full Database Backup...");
    const supabase = getSupabaseAdmin();

    // ดึง 22 ตารางหลัก + ตารางเสริม (visit_plans)
    const [
      products, productVariants, chatHistory, productKnowledge,
      profiles, teams, customerTypes, productCategories, projectTypes,
      projectOrders, companies, projects, orders, orderItems, orderItemProjects,
      notifications, summaryDaily, summaryWeekly, summaryMonthly,
      stockBalance, stockIn, stockOut, visitPlans
    ] = await Promise.all([
      fetchAllRows(supabase, 'products'),
      fetchAllRows(supabase, 'product_variants'),
      fetchAllRows(supabase, 'chat_history'),
      fetchAllRows(supabase, 'product_knowledge'),
      fetchAllRows(supabase, 'profiles'),
      fetchAllRows(supabase, 'teams'),
      fetchAllRows(supabase, 'customer_types'),
      fetchAllRows(supabase, 'product_categories'),
      fetchAllRows(supabase, 'project_types'),
      fetchAllRows(supabase, 'project_orders'),
      fetchAllRows(supabase, 'companies'),
      fetchAllRows(supabase, 'projects'),
      fetchAllRows(supabase, 'orders'),
      fetchAllRows(supabase, 'order_items'),
      fetchAllRows(supabase, 'order_item_projects'),
      fetchAllRows(supabase, 'notifications'),
      fetchAllRows(supabase, 'summary_daily'),
      fetchAllRows(supabase, 'summary_weekly'),
      fetchAllRows(supabase, 'summary_monthly'),
      fetchAllRows(supabase, 'stock_balance'),
      fetchAllRows(supabase, 'stock_in'),
      fetchAllRows(supabase, 'stock_out'),
      fetchOptionalRows(supabase, 'visit_plans'),
    ]);

    const backupData: Record<string, any> = {
      timestamp: new Date().toISOString(),
      profiles, teams, customer_types: customerTypes, product_categories: productCategories,
      project_types: projectTypes, companies, products, product_variants: productVariants,
      product_knowledge: productKnowledge, orders, order_items: orderItems,
      order_item_projects: orderItemProjects, projects, project_orders: projectOrders,
      stock_balance: stockBalance, stock_in: stockIn, stock_out: stockOut,
      summary_daily: summaryDaily, summary_weekly: summaryWeekly, summary_monthly: summaryMonthly,
      chat_history: chatHistory, notifications
    };
    if (visitPlans !== null) {
      backupData.visit_plans = visitPlans;
    }

    const jsonString = JSON.stringify(backupData);
    const compressedBuffer = zlib.gzipSync(Buffer.from(jsonString, 'utf8'), { level: 9 });

    // ตั้งชื่อไฟล์ตามเวลาไทย (UTC+7)
    const nowUTC = new Date();
    const thaiTime = new Date(nowUTC.getTime() + (7 * 60 * 60 * 1000));

    const year = thaiTime.getUTCFullYear();
    const month = String(thaiTime.getUTCMonth() + 1).padStart(2, '0');
    const day = String(thaiTime.getUTCDate()).padStart(2, '0');
    const hours = String(thaiTime.getUTCHours()).padStart(2, '0');
    const minutes = String(thaiTime.getUTCMinutes()).padStart(2, '0');
    const seconds = String(thaiTime.getUTCSeconds()).padStart(2, '0');

    const newFileName = `${BACKUP_PREFIX}full-system-backup-${year}-${month}-${day}-${hours}-${minutes}-${seconds}.json.gz`;

    // อัปโหลดแบบบีบอัดลง Private Bucket
    await s3Client.send(new PutObjectCommand({
      Bucket: BACKUP_BUCKET,
      Key: newFileName,
      Body: compressedBuffer,
      ContentType: "application/gzip",
    }));

    const deletedCount = await cleanupOldBackups();

    // ถ้าตั้งค่า EMPLOYEE_BACKUP_CRON_URL ไว้ ให้ช่วยปลุก Render ทำ Daily Backup พร้อมกัน
    let employeeTriggerStatus: string | null = null;
    if (process.env.EMPLOYEE_BACKUP_CRON_URL) {
      try {
        const empSecret = process.env.EMPLOYEE_BACKUP_CRON_SECRET || process.env.CRON_SECRET || '';
        const empRes = await fetch(process.env.EMPLOYEE_BACKUP_CRON_URL, {
          method: 'POST',
          headers: empSecret ? { Authorization: `Bearer ${empSecret}` } : undefined,
        });
        employeeTriggerStatus = `${empRes.status} ${empRes.statusText}`;
      } catch (empErr: any) {
        employeeTriggerStatus = `error: ${empErr?.message || empErr}`;
      }
    }

    console.log("✅ Backup Successful:", newFileName, "deleted old:", deletedCount);

    return NextResponse.json({
      success: true,
      bucket: BACKUP_BUCKET,
      key: newFileName,
      rawBytes: Buffer.byteLength(jsonString, 'utf8'),
      compressedBytes: compressedBuffer.length,
      deletedOldCount: deletedCount,
      employeeTriggerStatus,
      message: `สำรองข้อมูลสำเร็จ! ไฟล์: ${newFileName} (ลบไฟล์เกิน ${RETENTION_DAYS} วัน: ${deletedCount} ไฟล์)`
    });

  } catch (error: any) {
    console.error("❌ Full System Backup Failed:", error);
    return NextResponse.json({
      success: false,
      error: error.message || "เกิดข้อผิดพลาดในการสำรองข้อมูลบนเซิร์ฟเวอร์"
    }, { status: 500 });
  }
}