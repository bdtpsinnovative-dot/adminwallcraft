'use client';

import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

const EbookViewer = dynamic(() => import('@/components/EbookViewer'), {
  ssr: false,
  loading: () => (
    <div style={{ color: '#aaa', textAlign: 'center', padding: 80, letterSpacing: 4, textTransform: 'uppercase', fontSize: 13 }}>
      Loading...
    </div>
  ),
});

export default function CatalogSlugPage() {
  const params = useParams();
  const slug   = params?.slug as string;
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;

    fetch('/api/catalogs', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const item = Array.isArray(data?.items)
          ? data.items.find((x: { slug?: string; lastModified?: string }) => x.slug === slug)
          : null;
        const ts = item?.lastModified ? String(Date.parse(item.lastModified) || item.lastModified) : '1';
        setVersion(ts);
      })
      .catch(() => {
        if (!cancelled) setVersion('1');
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (!slug || version === null) {
    return (
      <div style={{ color: '#aaa', textAlign: 'center', padding: 80, letterSpacing: 4, textTransform: 'uppercase', fontSize: 13 }}>
        Loading...
      </div>
    );
  }

  // ✅ แนบ &v=<lastModified> เพื่อให้ CDN & Browser แคชได้เต็ม 1 ปี (immutable) และอัปเดตทันทีเมื่อ Replace
  const pdfUrl = `/api/pdf-proxy?slug=${encodeURIComponent(slug)}&v=${encodeURIComponent(version)}`;

  return <EbookViewer pdfUrl={pdfUrl} />;
}
