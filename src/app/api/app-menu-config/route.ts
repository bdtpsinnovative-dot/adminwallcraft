import { NextRequest, NextResponse } from 'next/server';
import { getAdminContext, isMissingRelationError } from '@/lib/admin-api-auth';
import {
  APP_MENU_ROW_ID,
  normalizeMenuVisibility,
} from '@/lib/app-menu-config';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const { data, error } = await ctx.supabaseAdmin
      .from('app_release_settings')
      .select('change_log, updated_at')
      .eq('id', APP_MENU_ROW_ID)
      .maybeSingle();

    if (error && !isMissingRelationError(error)) {
      throw error;
    }

    return NextResponse.json({
      ok: true,
      menu_visibility: normalizeMenuVisibility(data?.change_log),
      updated_at: data?.updated_at ?? null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'ไม่สามารถโหลดการตั้งค่าปุ่มเมนูได้';
    console.error('[api/app-menu-config GET] error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const ctx = await getAdminContext(request);
    if ('error' in ctx) {
      return NextResponse.json({ error: ctx.error }, { status: ctx.status });
    }

    const body = await request.json();
    const normalized = normalizeMenuVisibility(body?.menu_visibility);
    const nowIso = new Date().toISOString();

    const { data, error } = await ctx.supabaseAdmin
      .from('app_release_settings')
      .upsert(
        {
          id: APP_MENU_ROW_ID,
          latest_version_android: 'menu-config',
          download_url_android: 'https://wallcraftthailand.com',
          force_update_android: false,
          latest_version_ios: 'menu-config',
          download_url_ios: 'https://wallcraftthailand.com',
          force_update_ios: false,
          release_date: nowIso.slice(0, 10),
          change_log: JSON.stringify(normalized),
          updated_by: ctx.user.id,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      )
      .select('change_log, updated_at')
      .single();

    if (error) {
      throw error;
    }

    // Auto-purge /api/v1/check-update cache on Wallcraft (Vercel + Cloudflare)
    let cacheRevalidated = false;
    const revalidateSecret = process.env.REVALIDATE_SECRET?.trim();
    if (revalidateSecret) {
      const targetBase = (
        process.env.WALLCRAFT_WEB_URL?.trim() || 'https://www.wallcraftthailand.com'
      )
        .split(',')[0]
        .trim()
        .replace(/\/+$/, '');
      try {
        const revRes = await fetch(`${targetBase}/api/revalidate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-revalidate-secret': revalidateSecret,
          },
          body: JSON.stringify({ reason: 'app-menu-visibility' }),
          cache: 'no-store',
        });
        cacheRevalidated = revRes.ok;
      } catch (revErr) {
        console.warn('[api/app-menu-config PUT] revalidate failed:', revErr);
      }
    }

    return NextResponse.json({
      ok: true,
      menu_visibility: normalizeMenuVisibility(data?.change_log ?? normalized),
      updated_at: data?.updated_at ?? nowIso,
      cacheRevalidated,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'ไม่สามารถบันทึกการตั้งค่าปุ่มเมนูได้';
    console.error('[api/app-menu-config PUT] error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
