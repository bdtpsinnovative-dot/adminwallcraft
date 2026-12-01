"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Papa from 'papaparse';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  GitCompare,
  Loader2,
  Search,
  Smartphone,
  Sparkles,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface DbCompany {
  id: string;
  name: string;
  customer_type_id: string | null;
  customer_types?: { name?: string | null } | null;
}

interface SheetRow {
  rowNo: string;
  nameEn: string;
  nameTh: string;
  entityType: string;
  district: string;
  sourceFile: string;
}

type ActiveTab = 'similar' | 'duplicates' | 'exact' | 'missing';

function normalizeCompanyName(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/บริษัท|ห้างหุ้นส่วนจำกัด|หจก\.|บจก\.|\(มหาชน\)|จำกัด/g, '')
    .replace(/\b(company limited|co\.,?\s*ltd\.?|limited partnership|ltd\.?|inc\.?|pcl)\b/g, '')
    .replace(/[\s\-_.,()&/]+/g, '');
}

function extractSheetRows(rawRows: Record<string, string>[], fileName: string): SheetRow[] {
  const results: SheetRow[] = [];
  for (const row of rawRows) {
    const nameEn = (row['Company Name (EN)'] || '').trim();
    const nameTh = (row['Company Name (TH)'] || row['ชื่อบริษัท'] || '').trim();
    if (!nameEn && !nameTh) continue;

    results.push({
      rowNo: String(row['No.'] || row['ลำดับ'] || '').trim(),
      nameEn,
      nameTh,
      entityType: String(row['Entity Type'] || '').trim(),
      district: String(row['District (EN)'] || row['เขต'] || '').trim(),
      sourceFile: fileName,
    });
  }
  return results;
}

export default function CompanySheetComparePage() {
  const [loadingDb, setLoadingDb] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbCompanies, setDbCompanies] = useState<DbCompany[]>([]);
  const [sheetRows, setSheetRows] = useState<SheetRow[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('similar');
  const [preferredLang, setPreferredLang] = useState<'en' | 'th'>('en');
  const [previewLang, setPreviewLang] = useState<'en' | 'th' | 'both'>('en');
  const [showPhonePreview, setShowPhonePreview] = useState(false);
  const [previewQuery, setPreviewQuery] = useState('');
  const [selectedPreviewCompany, setSelectedPreviewCompany] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const fetchAllCompaniesAndDefaultSheet = async () => {
      setLoadingDb(true);
      setDbError(null);
      try {
        const all: DbCompany[] = [];
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
          const { data, error } = await supabase
            .from('companies')
            .select('id, name, customer_type_id, customer_types(name)')
            .order('name', { ascending: true })
            .range(from, from + pageSize - 1);
          if (error) throw error;
          if (!data || data.length === 0) break;
          all.push(...(data as DbCompany[]));
          if (data.length < pageSize) break;
        }
        setDbCompanies(all);

        // Auto-load local workspace CSV sheet if available
        const sheetRes = await fetch('/api/company-sheet-compare', { cache: 'no-store' });
        if (sheetRes.ok) {
          const sheetJson = await sheetRes.json();
          const firstFile = Array.isArray(sheetJson?.files) ? sheetJson.files[0] : null;
          if (firstFile?.csv) {
            const parsedCsv = Papa.parse<Record<string, string>>(firstFile.csv, {
              header: true,
              skipEmptyLines: true,
            });
            const rows = extractSheetRows(parsedCsv.data || [], firstFile.name);
            setSheetRows(rows);
            setUploadedFileName(firstFile.name);
          }
        }
      } catch (err: any) {
        setDbError(err?.message || 'โหลดรายชื่อบริษัทจากฐานข้อมูลไม่สำเร็จ');
      } finally {
        setLoadingDb(false);
      }
    };
    fetchAllCompaniesAndDefaultSheet();
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsed = extractSheetRows(results.data || [], file.name);
        setSheetRows(parsed);
        setUploadedFileName(file.name);
        setActiveTab(parsed.length > 0 ? 'similar' : 'duplicates');
      },
      error: (err) => {
        alert(`อ่านไฟล์ CSV ไม่สำเร็จ: ${err.message}`);
      },
    });
  };

  const comparison = useMemo(() => {
    const dbExactMap = new Map<string, DbCompany[]>();
    const dbNormMap = new Map<string, DbCompany[]>();

    for (const c of dbCompanies) {
      const exactKey = (c.name || '').trim().toLowerCase();
      if (exactKey) {
        const list = dbExactMap.get(exactKey) || [];
        list.push(c);
        dbExactMap.set(exactKey, list);
      }
      const normKey = normalizeCompanyName(c.name);
      if (normKey) {
        const list = dbNormMap.get(normKey) || [];
        list.push(c);
        dbNormMap.set(normKey, list);
      }
    }

    const dbDuplicates: Array<{ normKey: string; items: DbCompany[] }> = [];
    for (const [normKey, items] of dbNormMap.entries()) {
      if (items.length > 1) {
        dbDuplicates.push({ normKey, items });
      }
    }
    dbDuplicates.sort((a, b) => b.items.length - a.items.length);

    const exactMatches: Array<{ sheet: SheetRow; matchedDb: DbCompany[] }> = [];
    const similarMatches: Array<{ sheet: SheetRow; matchedDb: DbCompany[] }> = [];
    const missingInDb: SheetRow[] = [];

    for (const sheet of sheetRows) {
      const enLower = sheet.nameEn.toLowerCase();
      const thLower = sheet.nameTh.toLowerCase();
      const exactHit = [
        ...(enLower ? dbExactMap.get(enLower) || [] : []),
        ...(thLower ? dbExactMap.get(thLower) || [] : []),
      ];

      if (exactHit.length > 0) {
        const unique = Array.from(new Map(exactHit.map((x) => [x.id, x])).values());
        exactMatches.push({ sheet, matchedDb: unique });
        continue;
      }

      const normEn = normalizeCompanyName(sheet.nameEn);
      const normTh = normalizeCompanyName(sheet.nameTh);
      const normHit = [
        ...(normEn ? dbNormMap.get(normEn) || [] : []),
        ...(normTh ? dbNormMap.get(normTh) || [] : []),
      ];

      if (normHit.length > 0) {
        const unique = Array.from(new Map(normHit.map((x) => [x.id, x])).values());
        similarMatches.push({ sheet, matchedDb: unique });
      } else {
        missingInDb.push(sheet);
      }
    }

    return { dbDuplicates, exactMatches, similarMatches, missingInDb };
  }, [dbCompanies, sheetRows]);

  const previewCompanies = useMemo(() => {
    const mappedByDbId = new Map<string, SheetRow>();
    for (const m of [...comparison.exactMatches, ...comparison.similarMatches]) {
      for (const d of m.matchedDb) {
        if (!mappedByDbId.has(d.id)) mappedByDbId.set(d.id, m.sheet);
      }
    }

    const list: Array<{
      key: string;
      displayName: string;
      oldName?: string;
      searchBlob: string;
      source: 'mapped' | 'db' | 'sheet';
    }> = [];

    for (const c of dbCompanies) {
      const sheet = mappedByDbId.get(c.id);
      if (sheet) {
        const displayName =
          previewLang === 'en'
            ? sheet.nameEn || sheet.nameTh || c.name
            : previewLang === 'th'
              ? sheet.nameTh || sheet.nameEn || c.name
              : sheet.nameEn && sheet.nameTh
                ? `${sheet.nameEn} (${sheet.nameTh})`
                : sheet.nameEn || sheet.nameTh || c.name;
        list.push({
          key: `db-${c.id}`,
          displayName,
          oldName: c.name !== displayName ? c.name : undefined,
          searchBlob: `${c.name} ${sheet.nameEn} ${sheet.nameTh}`.toLowerCase(),
          source: 'mapped',
        });
      } else {
        list.push({
          key: `db-${c.id}`,
          displayName: c.name,
          searchBlob: c.name.toLowerCase(),
          source: 'db',
        });
      }
    }

    for (const s of comparison.missingInDb) {
      const displayName =
        previewLang === 'en'
          ? s.nameEn || s.nameTh
          : previewLang === 'th'
            ? s.nameTh || s.nameEn
            : s.nameEn && s.nameTh
              ? `${s.nameEn} (${s.nameTh})`
              : s.nameEn || s.nameTh;
      list.push({
        key: `sheet-${s.rowNo}-${s.nameEn}-${s.nameTh}`,
        displayName,
        searchBlob: `${s.nameEn} ${s.nameTh}`.toLowerCase(),
        source: 'sheet',
      });
    }

    const q = previewQuery.trim().toLowerCase();
    const filtered = q ? list.filter((item) => item.searchBlob.includes(q)) : list;
    return filtered.slice(0, 60);
  }, [dbCompanies, comparison, previewLang, previewQuery]);

  const kw = searchTerm.trim().toLowerCase();

  const filteredSimilar = useMemo(() => {
    if (!kw) return comparison.similarMatches;
    return comparison.similarMatches.filter(
      ({ sheet, matchedDb }) =>
        sheet.nameEn.toLowerCase().includes(kw) ||
        sheet.nameTh.toLowerCase().includes(kw) ||
        matchedDb.some((d) => d.name.toLowerCase().includes(kw))
    );
  }, [comparison.similarMatches, kw]);

  const filteredDuplicates = useMemo(() => {
    if (!kw) return comparison.dbDuplicates;
    return comparison.dbDuplicates.filter((g) =>
      g.items.some((d) => d.name.toLowerCase().includes(kw))
    );
  }, [comparison.dbDuplicates, kw]);

  const filteredExact = useMemo(() => {
    if (!kw) return comparison.exactMatches;
    return comparison.exactMatches.filter(
      ({ sheet, matchedDb }) =>
        sheet.nameEn.toLowerCase().includes(kw) ||
        sheet.nameTh.toLowerCase().includes(kw) ||
        matchedDb.some((d) => d.name.toLowerCase().includes(kw))
    );
  }, [comparison.exactMatches, kw]);

  const filteredMissing = useMemo(() => {
    if (!kw) return comparison.missingInDb;
    return comparison.missingInDb.filter(
      (s) =>
        s.nameEn.toLowerCase().includes(kw) ||
        s.nameTh.toLowerCase().includes(kw) ||
        s.district.toLowerCase().includes(kw)
    );
  }, [comparison.missingInDb, kw]);

  const handleExportCurrentTab = () => {
    let rows: Record<string, string>[] = [];
    if (activeTab === 'similar') {
      rows = filteredSimilar.map((r) => ({
        'ชื่อในระบบปัจจุบัน': r.matchedDb.map((d) => d.name).join(' | '),
        'ประเภทในระบบ': r.matchedDb.map((d) => d.customer_types?.name || 'ไม่ระบุ').join(' | '),
        'ชื่ออังกฤษในชีท': r.sheet.nameEn,
        'ชื่อไทยในชีท': r.sheet.nameTh,
        'เขต': r.sheet.district,
      }));
    } else if (activeTab === 'duplicates') {
      rows = filteredDuplicates.map((g) => ({
        'จำนวนที่ซ้ำ': String(g.items.length),
        'รายชื่อในระบบที่ซ้ำกัน': g.items.map((d) => d.name).join(' | '),
        'ประเภท': g.items.map((d) => d.customer_types?.name || 'ไม่ระบุ').join(' | '),
      }));
    } else if (activeTab === 'exact') {
      rows = filteredExact.map((r) => ({
        'ชื่อในระบบ': r.matchedDb.map((d) => d.name).join(' | '),
        'ชื่ออังกฤษในชีท': r.sheet.nameEn,
        'ชื่อไทยในชีท': r.sheet.nameTh,
      }));
    } else {
      rows = filteredMissing.map((s) => ({
        'ลำดับในชีท': s.rowNo,
        'ชื่ออังกฤษในชีท': s.nameEn,
        'ชื่อไทยในชีท': s.nameTh,
        'ประเภทนิติบุคคล': s.entityType,
        'เขต': s.district,
      }));
    }

    const csv = '\uFEFF' + Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `company_compare_${activeTab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="p-4 md:p-8 bg-slate-50 min-h-screen text-slate-800 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/companies"
              className="p-2 bg-white rounded-xl shadow-sm hover:bg-slate-100 border border-slate-200 transition-colors"
            >
              <ArrowLeft size={20} />
            </Link>
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2 text-slate-900">
                <GitCompare className="text-indigo-600" /> เทียบรายชื่อบริษัทในระบบกับไฟล์ชีท (ดูอย่างเดียว)
              </h1>
              <p className="text-slate-500 text-sm">
                หน้านี้ใช้อ่านและเปรียบเทียบเท่านั้น ยังไม่มีการแก้ไขข้อมูลในฐานข้อมูลจริง
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-2xl font-bold flex items-center gap-2 shadow-sm transition-all text-sm"
            >
              <UploadCloud size={18} />
              {uploadedFileName ? 'เปลี่ยนไฟล์ CSV ชีท' : 'เลือกไฟล์ CSV ชีทมาเทียบ'}
            </button>

            <button
              onClick={() => setShowPhonePreview(true)}
              disabled={loadingDb}
              className="bg-slate-900 hover:bg-slate-800 text-lime-300 px-4 py-2.5 rounded-2xl font-bold flex items-center gap-2 shadow-sm text-sm disabled:opacity-50"
            >
              <Smartphone size={18} />
              ดูภาพจริงในแอป (New Record)
            </button>

            <button
              onClick={handleExportCurrentTab}
              disabled={loadingDb}
              className="bg-white hover:bg-slate-100 text-slate-700 px-4 py-2.5 rounded-2xl font-bold flex items-center gap-2 border border-slate-200 shadow-sm text-sm disabled:opacity-50"
            >
              <Download size={18} />
              ส่งออก CSV หน้านี้
            </button>
          </div>
        </div>

        {/* Status / Upload Hint */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="text-emerald-600 shrink-0" size={22} />
            <div className="text-sm">
              {uploadedFileName ? (
                <span>
                  กำลังเทียบกับไฟล์: <strong className="text-slate-900">{uploadedFileName}</strong> ({sheetRows.length.toLocaleString()} แถว)
                </span>
              ) : (
                <span className="text-slate-600">
                  กดปุ่ม <strong>“เลือกไฟล์ CSV ชีทมาเทียบ”</strong> แล้วเลือกไฟล์ <code className="bg-slate-100 px-1.5 py-0.5 rounded">dataforthai_bkk_interior_design_english.csv</code> หรือ <code className="bg-slate-100 px-1.5 py-0.5 rounded">dataforthai_interior_design_bkk_page1_8.csv</code>
                </span>
              )}
            </div>
          </div>
          <div className="text-xs font-semibold text-slate-500">
            {loadingDb ? (
              <span className="inline-flex items-center gap-1.5 text-indigo-600">
                <Loader2 className="animate-spin" size={14} /> กำลังโหลดบริษัทในระบบ...
              </span>
            ) : (
              <span>บริษัทในฐานข้อมูลทั้งหมด: {dbCompanies.length.toLocaleString()} รายการ</span>
            )}
          </div>
        </div>

        {dbError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 text-sm font-medium">
            {dbError}
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            onClick={() => setActiveTab('similar')}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === 'similar'
                ? 'bg-amber-50 border-amber-400 shadow-sm'
                : 'bg-white border-slate-200 hover:border-amber-300'
            }`}
          >
            <div className="flex items-center justify-between text-amber-700 text-xs font-bold mb-1">
              <span>ชื่อคล้าย / สะกดไม่ตรงชีท</span>
              <Sparkles size={16} />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {comparison.similarMatches.length.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1">ควรเทียบก่อนตัดสินใจปรับชื่อ</div>
          </button>

          <button
            onClick={() => setActiveTab('duplicates')}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === 'duplicates'
                ? 'bg-rose-50 border-rose-400 shadow-sm'
                : 'bg-white border-slate-200 hover:border-rose-300'
            }`}
          >
            <div className="flex items-center justify-between text-rose-700 text-xs font-bold mb-1">
              <span>ชื่อซ้ำกันเองในระบบ</span>
              <Copy size={16} />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {comparison.dbDuplicates.length.toLocaleString()} <span className="text-sm font-semibold text-slate-500">กลุ่ม</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">เช่น พิมพ์ตัวเล็ก/ใหญ่หรือเว้นวรรคต่างกัน</div>
          </button>

          <button
            onClick={() => setActiveTab('exact')}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === 'exact'
                ? 'bg-emerald-50 border-emerald-400 shadow-sm'
                : 'bg-white border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between text-emerald-700 text-xs font-bold mb-1">
              <span>ตรงคำเป๊ะแล้ว</span>
              <CheckCircle2 size={16} />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {comparison.exactMatches.length.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1">ตรงกับชื่อไทยหรืออังกฤษในชีท</div>
          </button>

          <button
            onClick={() => setActiveTab('missing')}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === 'missing'
                ? 'bg-sky-50 border-sky-400 shadow-sm'
                : 'bg-white border-slate-200 hover:border-sky-300'
            }`}
          >
            <div className="flex items-center justify-between text-sky-700 text-xs font-bold mb-1">
              <span>มีในชีท แต่ยังไม่มีในระบบ</span>
              <Building2 size={16} />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {comparison.missingInDb.length.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1">รายชื่อจากชีทที่ยังไม่ถูกนำเข้า</div>
          </button>
        </div>

        {/* Search & Preferred Name Toggle */}
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-3 shadow-sm">
            <Search className="text-slate-400 ml-1" size={18} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาชื่อบริษัท หรือเขต..."
              className="w-full text-sm focus:outline-none bg-transparent"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1"
              >
                ล้าง
              </button>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-2 flex items-center gap-2 shadow-sm shrink-0">
            <span className="text-xs font-bold text-slate-500 px-2">จำลองชื่อมาตรฐานที่จะแก้:</span>
            <button
              onClick={() => setPreferredLang('en')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                preferredLang === 'en'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              ใช้ชื่ออังกฤษ (EN)
            </button>
            <button
              onClick={() => setPreferredLang('th')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                preferredLang === 'th'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              ใช้ชื่อไทย (TH)
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {activeTab === 'similar' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">ชื่อในระบบปัจจุบัน</th>
                    <th className="px-4 py-3">ชื่ออังกฤษในชีท</th>
                    <th className="px-4 py-3">ชื่อไทยในชีท</th>
                    <th className="px-4 py-3">แนวทางแก้ที่แนะนำ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSimilar.slice(0, 300).map((item, idx) => {
                    const targetName =
                      preferredLang === 'en'
                        ? item.sheet.nameEn || item.sheet.nameTh
                        : item.sheet.nameTh || item.sheet.nameEn;
                    return (
                      <tr key={`${item.sheet.nameEn}-${item.sheet.nameTh}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-slate-400">{idx + 1}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {item.matchedDb.map((d) => (
                            <div key={d.id} className="flex items-center gap-2">
                              <span>{d.name}</span>
                              <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {d.customer_types?.name || 'ไม่ระบุ'}
                              </span>
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3 text-indigo-700 font-medium">{item.sheet.nameEn || '-'}</td>
                        <td className="px-4 py-3 text-emerald-700 font-medium">{item.sheet.nameTh || '-'}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            {item.matchedDb.length > 1
                              ? `รวม ${item.matchedDb.length} ชื่อ → "${targetName}"`
                              : `เปลี่ยนชื่อเป็น → "${targetName}"`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredSimilar.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center text-slate-400">
                        {sheetRows.length === 0
                          ? 'กรุณาอัปโหลดไฟล์ CSV ชีทด้านบนเพื่อเริ่มเทียบ'
                          : 'ไม่พบรายการที่ค้นหา'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'duplicates' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">จำนวนซ้ำ</th>
                    <th className="px-4 py-3">รายชื่อที่ซ้ำกันในระบบ</th>
                    <th className="px-4 py-3">แนวทางแก้ที่แนะนำ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDuplicates.slice(0, 300).map((group, idx) => (
                    <tr key={group.normKey} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-400">{idx + 1}</td>
                      <td className="px-4 py-3 font-bold text-rose-600">{group.items.length}</td>
                      <td className="px-4 py-3 space-y-1">
                        {group.items.map((d) => (
                          <div key={d.id} className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">{d.name}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {d.customer_types?.name || 'ไม่ระบุ'}
                            </span>
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                          รวม {group.items.length} รายการเป็นชื่อหลักเดียว (ย้ายออเดอร์/แผนงานแล้วลบตัวซ้ำ)
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredDuplicates.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-12 text-center text-slate-400">
                        ไม่พบรายชื่อที่ซ้ำกัน
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'exact' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">ชื่อในระบบ</th>
                    <th className="px-4 py-3">ชื่ออังกฤษในชีท</th>
                    <th className="px-4 py-3">ชื่อไทยในชีท</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExact.slice(0, 300).map((item, idx) => (
                    <tr key={`${item.sheet.nameEn}-${idx}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-400">{idx + 1}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {item.matchedDb.map((d) => d.name).join(' | ')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.sheet.nameEn || '-'}</td>
                      <td className="px-4 py-3 text-slate-600">{item.sheet.nameTh || '-'}</td>
                    </tr>
                  ))}
                  {filteredExact.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-12 text-center text-slate-400">
                        {sheetRows.length === 0
                          ? 'กรุณาอัปโหลดไฟล์ CSV ชีทด้านบนเพื่อเริ่มเทียบ'
                          : 'ไม่พบรายการที่ค้นหา'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'missing' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">ชื่ออังกฤษในชีท</th>
                    <th className="px-4 py-3">ชื่อไทยในชีท</th>
                    <th className="px-4 py-3">รูปแบบ</th>
                    <th className="px-4 py-3">เขต</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMissing.slice(0, 300).map((item, idx) => (
                    <tr key={`${item.rowNo}-${item.nameEn}-${idx}`} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-400">{item.rowNo || idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-indigo-700">{item.nameEn || '-'}</td>
                      <td className="px-4 py-3 font-medium text-emerald-700">{item.nameTh || '-'}</td>
                      <td className="px-4 py-3 text-slate-500">{item.entityType || '-'}</td>
                      <td className="px-4 py-3 text-slate-500">{item.district || '-'}</td>
                    </tr>
                  ))}
                  {filteredMissing.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center text-slate-400">
                        {sheetRows.length === 0
                          ? 'กรุณาอัปโหลดไฟล์ CSV ชีทด้านบนเพื่อเริ่มเทียบ'
                          : 'ไม่พบรายการที่ค้นหา'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Phone Preview Modal (New Record Dropdown Mockup) */}
      {showPhonePreview && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl grid grid-cols-1 md:grid-cols-2 gap-6 items-center relative">
            <button
              onClick={() => setShowPhonePreview(false)}
              className="absolute top-4 right-4 p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600"
            >
              <X size={18} />
            </button>

            {/* Left controls */}
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Smartphone className="text-indigo-600" /> จำลองหน้าจอ New Record
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  ลองพิมพ์ค้นหาหรือสลับรูปแบบชื่อด้านล่าง เพื่อดูภาพจริงก่อนตัดสินใจแก้ฐานข้อมูล
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500 uppercase">รูปแบบชื่อที่จะแสดงในแอป</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setPreviewLang('en')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                      previewLang === 'en'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    ชื่ออังกฤษ (EN)
                  </button>
                  <button
                    onClick={() => setPreviewLang('th')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                      previewLang === 'th'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    ชื่อไทย (TH)
                  </button>
                  <button
                    onClick={() => setPreviewLang('both')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                      previewLang === 'both'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    แสดงทั้ง EN + TH
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                <div className="font-bold text-slate-800">คำอธิบายป้ายสีใน Dropdown:</div>
                <div>• <span className="text-amber-700 font-bold">แมพตรงชีท</span> = บริษัทเดิมที่ปรับชื่อให้ตรงชีทแล้ว</div>
                <div>• <span className="text-emerald-700 font-bold">ใหม่จากชีท</span> = บริษัทจากชีทที่พร้อมนำเข้าเพิ่ม</div>
                <div>• ไม่มีป้าย = บริษัทเดิมอื่นๆ ที่มีอยู่แล้วในระบบ</div>
              </div>
            </div>

            {/* Right iPhone Mockup */}
            <div className="mx-auto w-[340px] bg-[#0F0F11] text-white rounded-[36px] border-[6px] border-slate-800 shadow-2xl p-4 space-y-3">
              <div className="text-center text-sm font-bold tracking-wide pb-1">New Record</div>

              <div className="bg-[#1C1C1E] rounded-2xl p-3.5 space-y-2.5 border border-white/10">
                <div className="text-xs font-bold text-white/90">ข้อมูลการติดต่อ</div>
                <div className="text-[11px] text-white/60">บริษัท *</div>

                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-[#141416] border border-white/40 rounded-xl px-3 py-2 text-xs text-white/90 truncate">
                    {selectedPreviewCompany || 'ค้นหา/เลือกบริษัท'}
                  </div>
                  <div className="w-9 h-9 rounded-xl border border-white/20 flex items-center justify-center text-white/80 text-lg">
                    +
                  </div>
                </div>

                {/* Open Dropdown */}
                <div className="bg-[#18181B] rounded-2xl border border-white/25 overflow-hidden shadow-xl">
                  <div className="p-2.5 border-b border-white/10 flex items-center gap-2">
                    <Search size={14} className="text-white/60 shrink-0" />
                    <input
                      type="text"
                      value={previewQuery}
                      onChange={(e) => setPreviewQuery(e.target.value)}
                      placeholder="พิมพ์ชื่อบริษัทเพื่อค้นหา..."
                      className="w-full bg-transparent text-xs text-white placeholder:text-white/40 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
                    {previewCompanies.map((item) => (
                      <button
                        key={item.key}
                        onClick={() => setSelectedPreviewCompany(item.displayName)}
                        className="w-full text-left px-3 py-2.5 hover:bg-white/5 flex items-start justify-between gap-2 transition-colors"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <Users size={14} className="text-amber-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white break-words">
                              {item.displayName}
                            </div>
                            {item.oldName && (
                              <div className="text-[10px] text-white/45 truncate">
                                เดิม: {item.oldName}
                              </div>
                            )}
                          </div>
                        </div>
                        {item.source === 'mapped' && (
                          <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                            แมพตรงชีท
                          </span>
                        )}
                        {item.source === 'sheet' && (
                          <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                            ใหม่จากชีท
                          </span>
                        )}
                      </button>
                    ))}
                    {previewCompanies.length === 0 && (
                      <div className="px-3 py-6 text-center text-xs text-white/40">
                        ไม่พบบริษัทที่ค้นหา
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
