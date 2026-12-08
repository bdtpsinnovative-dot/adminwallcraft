"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  APP_MENU_ITEMS,
  AppMenuItemMeta,
  AppMenuKey,
  AppMenuVisibility,
  DEFAULT_APP_MENU_VISIBILITY,
} from "@/lib/app-menu-config";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Loader2,
  Package,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tag,
  Truck,
} from "lucide-react";

function formatDateTimeTh(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("th-TH", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getMenuIcon(key: AppMenuKey) {
  switch (key) {
    case "lead_checkin":
      return PlusCircle;
    case "price_check":
      return Tag;
    case "stock_management":
      return Package;
    case "pi_records":
      return FileText;
    case "pool_project":
      return Layers;
    case "tracking":
      return Truck;
    case "ai_expert":
      return Sparkles;
    case "ai_search":
    case "price_check_ai_search":
      return Search;
  }
}

function getAccentClasses(accent: AppMenuItemMeta["accent"]) {
  switch (accent) {
    case "blue":
      return "bg-blue-100 text-blue-600";
    case "orange":
      return "bg-amber-100 text-amber-600";
    case "cyan":
      return "bg-cyan-100 text-cyan-600";
    case "violet":
      return "bg-violet-100 text-violet-600";
    case "indigo":
      return "bg-indigo-100 text-indigo-600";
    case "pink":
      return "bg-rose-100 text-rose-600";
    case "purple":
      return "bg-purple-100 text-purple-600";
    case "teal":
      return "bg-teal-100 text-teal-600";
  }
}

export default function AppMenuControlPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [menuVisibility, setMenuVisibility] = useState<AppMenuVisibility>({
    ...DEFAULT_APP_MENU_VISIBILITY,
  });
  const [savedVisibility, setSavedVisibility] = useState<AppMenuVisibility>({
    ...DEFAULT_APP_MENU_VISIBILITY,
  });
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const getAuthHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    return headers;
  }, []);

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/app-menu-config", {
        headers,
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "โหลดการตั้งค่าไม่สำเร็จ");
      }
      const nextConfig: AppMenuVisibility = {
        ...DEFAULT_APP_MENU_VISIBILITY,
        ...(json.menu_visibility || {}),
      };
      setMenuVisibility(nextConfig);
      setSavedVisibility(nextConfig);
      setUpdatedAt(json.updated_at || null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "ไม่สามารถโหลดข้อมูลได้";
      setBanner({ type: "error", text: msg });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  const hasUnsavedChanges = useMemo(() => {
    return (Object.keys(DEFAULT_APP_MENU_VISIBILITY) as AppMenuKey[]).some(
      (key) => menuVisibility[key] !== savedVisibility[key]
    );
  }, [menuVisibility, savedVisibility]);

  const activeCount = useMemo(() => {
    return (Object.keys(DEFAULT_APP_MENU_VISIBILITY) as AppMenuKey[]).filter(
      (key) => menuVisibility[key]
    ).length;
  }, [menuVisibility]);

  const homeItems = useMemo(
    () => APP_MENU_ITEMS.filter((item) => item.section === "home"),
    []
  );

  const priceCheckItems = useMemo(
    () => APP_MENU_ITEMS.filter((item) => item.section === "price_check"),
    []
  );

  const visibleHomeItems = useMemo(
    () => homeItems.filter((item) => menuVisibility[item.key]),
    [homeItems, menuVisibility]
  );

  const toggleItem = (key: AppMenuKey) => {
    setMenuVisibility((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
    setBanner(null);
  };

  const handleResetDefault = () => {
    setMenuVisibility({ ...DEFAULT_APP_MENU_VISIBILITY });
    setBanner(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/app-menu-config", {
        method: "PUT",
        headers,
        body: JSON.stringify({ menu_visibility: menuVisibility }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "บันทึกไม่สำเร็จ");
      }
      const nextSaved: AppMenuVisibility = {
        ...DEFAULT_APP_MENU_VISIBILITY,
        ...(json.menu_visibility || menuVisibility),
      };
      setMenuVisibility(nextSaved);
      setSavedVisibility(nextSaved);
      setUpdatedAt(json.updated_at || new Date().toISOString());
      setBanner({
        type: "success",
        text: json.cacheRevalidated
          ? "บันทึกและล้าง Cache เรียบร้อยแล้ว — แอปมือถือจะอัปเดตเมนูทันทีเมื่อเปิดแอปหรือดึงรีเฟรชหน้าแรก"
          : "บันทึกการตั้งค่าปุ่มเมนูเรียบร้อยแล้ว (โปรดตรวจสอบ REVALIDATE_SECRET หากต้องการล้าง Cache อัตโนมัติ)",
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก";
      setBanner({ type: "error", text: msg });
    } finally {
      setSaving(false);
    }
  };

  const renderMenuCard = (item: AppMenuItemMeta) => {
    const enabled = menuVisibility[item.key];
    const IconComponent = getMenuIcon(item.key);
    const accentClasses = getAccentClasses(item.accent);

    return (
      <div
        key={item.key}
        onClick={() => toggleItem(item.key)}
        className={`cursor-pointer rounded-2xl border p-4 transition-all select-none flex items-center justify-between gap-4 ${
          enabled
            ? "bg-white border-slate-200 hover:border-blue-300 shadow-sm"
            : "bg-slate-50/70 border-slate-200/80 opacity-85 hover:border-slate-300"
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className={`p-2.5 rounded-xl shrink-0 ${accentClasses}`}>
            <IconComponent size={20} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-sm text-slate-900 truncate">
                {item.title}
              </span>
              {item.badgeHint && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                  {item.badgeHint}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {item.subtitle}
            </p>
            <div className="mt-1.5">
              {enabled ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Eye size={12} />
                  กำลังแสดงในแอป
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                  <EyeOff size={12} />
                  ซ่อนอยู่
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`สลับการแสดงผล ${item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleItem(item.key);
          }}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
            enabled ? "bg-emerald-500" : "bg-slate-300"
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-2xl bg-purple-600 text-white shadow-md shadow-purple-100 shrink-0">
            <SlidersHorizontal size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl md:text-2xl font-extrabold text-slate-900">
                ควบคุมปุ่มเมนูในแอปมือถือ
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
                เปิดแสดง {activeCount} / {APP_MENU_ITEMS.length} ปุ่ม
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              เปิด-ปิดปุ่มในแอป Wallcraft (เช่น เช็คการขนส่ง, AI Search หรือเมนูหน้าหลัก) ได้แบบเรียลไทม์โดยไม่ต้องอัปเดตเวอร์ชันแอป
            </p>
            {updatedAt && (
              <p className="text-xs text-slate-400 mt-1">
                บันทึกล่าสุด: {formatDateTimeTh(updatedAt)}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void fetchConfig()}
            disabled={loading || saving}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            รีเฟรช
          </button>

          <button
            type="button"
            onClick={handleResetDefault}
            disabled={loading || saving}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold transition-colors disabled:opacity-50"
          >
            <RotateCcw size={15} />
            ค่าเริ่มต้น
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={loading || saving}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white shadow-md transition-all disabled:opacity-50 ${
              hasUnsavedChanges
                ? "bg-blue-600 hover:bg-blue-700 shadow-blue-200 ring-2 ring-blue-300"
                : "bg-slate-900 hover:bg-slate-800 shadow-slate-200"
            }`}
          >
            {saving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Save size={16} />
            )}
            {hasUnsavedChanges ? "บันทึกและอัปเดตแอปทันที *" : "บันทึกและอัปเดตแอปทันที"}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-2xl px-4 py-3.5 border text-sm font-semibold flex items-center gap-2.5 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle size={18} className="text-rose-600 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 size={28} className="animate-spin text-purple-600" />
          <span className="text-sm font-semibold">กำลังโหลดการตั้งค่าปุ่มเมนู...</span>
        </div>
      ) : (
        <>
          {/* Section 1: Home Menu Buttons */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  ปุ่มเมนูหน้าหลัก (Home Screen)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  เลือกปุ่มที่จะแสดงในการ์ดเมนู 2 คอลัมน์บนหน้าแรกของแอปมือถือ
                </p>
              </div>
              <span className="text-xs font-bold text-slate-500">
                แสดง {visibleHomeItems.length} / {homeItems.length} ปุ่ม
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {homeItems.map(renderMenuCard)}
            </div>
          </div>

          {/* Section 2: Price Check Buttons */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-sm space-y-4">
            <div className="border-b border-slate-100 pb-3.5">
              <h2 className="text-base font-extrabold text-slate-900">
                ปุ่มภายในหน้าเช็คราคา (Price Check)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ควบคุมปุ่มค้นหาด้วยภาพ AI ข้างช่องค้นหาในหน้าเช็คราคาสินค้า
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {priceCheckItems.map(renderMenuCard)}
            </div>
          </div>

          {/* Live Mobile Preview Strip */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 md:p-6 text-white space-y-3.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Smartphone size={17} className="text-lime-400" />
                <span className="text-sm font-extrabold">
                  ตัวอย่างลำดับเมนูหน้าหลักที่เซลจะเห็นในแอปมือถือ
                </span>
              </div>
              <span className="text-xs text-slate-400">
                {visibleHomeItems.length > 0
                  ? `${visibleHomeItems.length} การ์ดเมนู`
                  : "ไม่มีเมนูที่แสดงบนหน้าหลัก"}
              </span>
            </div>

            {visibleHomeItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 py-6 text-center text-xs text-slate-400">
                ปิดทุกปุ่มบนหน้าหลักอยู่ — ลองเปิดอย่างน้อย 1 ปุ่มด้านบน
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {visibleHomeItems.map((item) => {
                  const IconComponent = getMenuIcon(item.key);
                  return (
                    <div
                      key={item.key}
                      className="rounded-xl bg-[#1C1C1E] border border-white/10 px-3 py-3 flex items-center gap-2.5"
                    >
                      <div className="p-2 rounded-full bg-white/10 text-white shrink-0">
                        <IconComponent size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
