import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const workspaceRoot = path.resolve(process.cwd(), '../..');
    const enPath = path.join(workspaceRoot, 'dataforthai_bkk_interior_design_english.csv');
    const thPath = path.join(workspaceRoot, 'dataforthai_interior_design_bkk_page1_8.csv');

    const files: Array<{ name: string; csv: string }> = [];
    if (fs.existsSync(enPath)) {
      files.push({
        name: 'dataforthai_bkk_interior_design_english.csv',
        csv: fs.readFileSync(enPath, 'utf8'),
      });
    } else if (fs.existsSync(thPath)) {
      files.push({
        name: 'dataforthai_interior_design_bkk_page1_8.csv',
        csv: fs.readFileSync(thPath, 'utf8'),
      });
    }

    return NextResponse.json({ files });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'ไม่สามารถอ่านไฟล์ชีทได้', files: [] },
      { status: 500 }
    );
  }
}
